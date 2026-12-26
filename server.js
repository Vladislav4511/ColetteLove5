// Сервер без библиотек: раздаёт файлы игры и держит мультиплеер (WebSocket).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILES = {
  'index.html': 'text/html; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
  'game.js': 'text/javascript; charset=utf-8',
  'shelly.png': 'image/png',
  'squeak.png': 'image/png',
  'menu.mp3': 'audio/mpeg'
};

const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].slice(1) || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) {
    res.writeHead(404); return res.end('Not found');
  }
  const file = path.join(__dirname, name);
  fs.stat(file, (err, stat) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const head = { 'Content-Type': FILES[name], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    let start = 0, end = stat.size - 1, code = 200;
    // iPhone проигрывает музыку только если сервер умеет отдавать её кусками
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
      else start = Math.max(0, stat.size - +m[2]);
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
      code = 206;
      head['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    head['Content-Length'] = Math.max(0, end - start + 1);
    res.writeHead(code, head);
    if (req.method === 'HEAD' || !stat.size) return res.end();
    fs.createReadStream(file, { start, end }).pipe(res);
  });
});

/* ---------- Мультиплеер ---------- */
// Места появления (клетки карты 60×40)
const SPAWNS = [[9, 7], [50, 32], [50, 7], [9, 32], [30, 5], [30, 34], [8, 20], [51, 20], [30, 20], [20, 20], [39, 20], [20, 8], [39, 31], [39, 8], [20, 31]];
const MAX_PLAYERS = 30;
const clients = new Set();
let nextId = 1;

function frame(opcode, data) {
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x80 | opcode, len])
    : len < 65536 ? Buffer.from([0x80 | opcode, 126, len >> 8, len & 255]) : null;
  return head && Buffer.concat([head, data]);
}
function send(c, obj) {
  const f = frame(1, Buffer.from(JSON.stringify(obj)));
  if (f && !c.socket.destroyed && c.socket.writableLength < 65536) c.socket.write(f);
}
function freeSpawn() {
  // самое дальнее от остальных игроков место
  let best = SPAWNS[0], bestDist = -1;
  for (const [x, y] of SPAWNS) {
    let d = Infinity;
    for (const c of clients) if (c.player) d = Math.min(d, Math.hypot(c.player.x - (x * 64 + 32), c.player.y - (y * 64 + 32)));
    if (d > bestDist) { bestDist = d; best = [x, y]; }
  }
  return best;
}
function onMessage(c, text) {
  let m;
  try { m = JSON.parse(text); } catch { return; }
  if (!m) return;
  if (m.t === 'join' && !c.player) {
    if ([...clients].filter(o => o.player).length >= MAX_PLAYERS) return c.socket.destroy();
    const [x, y] = freeSpawn();
    const name = String(m.name || '').trim().slice(0, 14) || 'Боец';
    c.player = { id: nextId++, name, x: x * 64 + 32, y: y * 64 + 32, face: 1, moving: false };
    send(c, { t: 'welcome', id: c.player.id, x, y });
  } else if (m.t === 'move' && c.player && Number.isFinite(m.x) && Number.isFinite(m.y)) {
    Object.assign(c.player, {
      x: Math.max(0, Math.min(m.x, 3840)), y: Math.max(0, Math.min(m.y, 2560)),
      face: m.face < 0 ? -1 : 1, moving: !!m.moving
    });
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || clients.size >= MAX_PLAYERS * 2) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const c = { socket, player: null, seen: Date.now() };
  clients.add(c);
  let buf = Buffer.alloc(0);
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 15;
      let len = buf[1] & 127, at = 2;
      if (!(buf[0] & 128) || !(buf[1] & 128) || len === 127) return socket.destroy();
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
      if (len > 1024) return socket.destroy();
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4);
      const data = Buffer.from(buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(at + 4 + len);
      c.seen = Date.now();
      if (opcode === 8) return socket.end(frame(8, Buffer.alloc(0)));
      if (opcode === 9) socket.write(frame(10, data));
      if (opcode === 1) onMessage(c, data.toString());
    }
  });
  const drop = () => { clients.delete(c); socket.destroy(); };
  socket.on('close', drop);
  socket.on('end', drop);
  socket.on('error', drop);
});

// 20 раз в секунду рассылаем всем, кто где стоит
setInterval(() => {
  const players = [...clients].filter(c => c.player).map(c => c.player);
  for (const c of clients) if (c.player) send(c, { t: 'state', players });
}, 50);
// проверяем связь и убираем пропавших
setInterval(() => {
  for (const c of clients) {
    if (Date.now() - c.seen > 30000) { clients.delete(c); c.socket.destroy(); }
    else c.socket.write(frame(9, Buffer.alloc(0)));
  }
}, 10000);

server.listen(process.env.PORT || 3000, () => console.log('ColetteLove5 запущен'));
