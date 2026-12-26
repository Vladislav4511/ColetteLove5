// Маленький сервер без библиотек. Позже сюда можно добавить мультиплеер.
const http = require('http');
const fs = require('fs');
const path = require('path');

const FILES = {
  'index.html': 'text/html; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
  'game.js': 'text/javascript; charset=utf-8',
  'shelly.png': 'image/png',
  'menu.mp3': 'audio/mpeg'
};

http.createServer((req, res) => {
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
}).listen(process.env.PORT || 3000, () => console.log('ColetteLove5 запущен'));
