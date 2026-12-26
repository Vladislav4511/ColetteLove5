'use strict';
const $ = id => document.getElementById(id);

// Хранилище (если браузер запретит его, игра всё равно работает)
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

/* ---------- Музыка: один плеер на меню и на карту ---------- */
const music = new Audio('menu.mp3');
music.loop = true;
music.volume = 0.6;
function playMusic() {
  if (music.paused) music.play().catch(() => {});
}
// Браузеры разрешают звук только после касания — пробуем при каждом
addEventListener('pointerdown', playMusic);
addEventListener('keydown', playMusic);
document.addEventListener('visibilitychange', () => document.hidden ? music.pause() : playMusic());

/* ---------- Шелли ---------- */
let shelly = new Image();
const shellyReady = new Promise(done => {
  shelly.onload = done;
  shelly.onerror = () => { // файла нет — показываем заглушку
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    const g = c.getContext('2d');
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(100, 100, 92, 0, 7); g.fill();
    g.fillStyle = '#0d3b26'; g.textAlign = 'center'; g.font = 'bold 28px sans-serif';
    g.fillText('shelly.png', 100, 110);
    shelly = c;
    done();
  };
  shelly.src = 'shelly.png';
});

/* ---------- Экраны ---------- */
function show(id) {
  ['loading', 'nick', 'menu', 'fighters', 'game'].forEach(s => $(s).classList.toggle('hidden', s !== id));
}
let nickname = store.get('cl5_nick') || '';

function openMenu() {
  $('nickText').textContent = nickname;
  show('menu');
}
function openNick() {
  $('nickInput').value = nickname;
  show('nick');
}
$('nickForm').onsubmit = e => {
  e.preventDefault();
  const v = $('nickInput').value.trim();
  if (!v) {
    const i = $('nickInput');
    i.classList.remove('bad'); void i.offsetWidth; i.classList.add('bad');
    return;
  }
  nickname = v;
  store.set('cl5_nick', v);
  playMusic();
  openMenu();
};

// Загрузка: полоска идёт минимум 2.5 секунды и ждёт картинку
let loaded = false;
shellyReady.then(() => {
  loaded = true;
  const el = shelly.cloneNode();
  if (el.tagName === 'CANVAS') el.getContext('2d').drawImage(shelly, 0, 0);
  $('heroSlot').replaceChildren(el);
});
const started = performance.now();
(function progress(now) {
  let p = Math.min(1, Math.max(0, (now - started) / 2500));
  if (!loaded) p = Math.min(p, 0.9);
  $('fill').style.width = p * 100 + '%';
  $('percent').textContent = Math.floor(p * 100) + '%';
  if (p < 1) requestAnimationFrame(progress);
  else setTimeout(() => nickname ? openMenu() : openNick(), 250);
})(started);

/* ---------- Карта ----------
   # каменная стена, B ящик, w вода, g куст, . трава
   Задаём четверть карты прямоугольниками [что, x, y, ширина, высота],
   остальные три четверти отражаются зеркально. */
const QW = 30, QH = 20; // вся карта 60 × 40 клеток
const SHAPES = [
  ['g',4,3,6,3], ['g',4,6,3,2], ['#',13,3,5,1], ['#',13,4,1,3], ['B',21,2,2,3], ['g',23,2,4,2],
  ['w',2,11,3,4], ['B',8,10,3,1], ['g',11,9,5,4], ['#',18,8,1,5], ['#',19,8,3,1],
  ['w',23,7,5,3], ['g',20,13,6,3], ['B',26,13,2,2], ['#',7,16,5,1], ['g',2,17,5,2],
  ['B',15,15,2,2], ['g',13,17,4,3], ['w',19,18,4,2], ['g',25,17,3,3], ['#',28,4,2,1]
];
const quarter = Array.from({ length: QH }, (_, y) =>
  Array.from({ length: QW }, (_, x) => x === 0 || y === 0 ? '#' : '.'));
for (const [c, x, y, w, h] of SHAPES)
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) quarter[j][i] = c;
const half = quarter.map(r => r.join('') + [...r].reverse().join(''));
const MAP = [...half, ...[...half].reverse()];
const W = MAP[0].length, H = MAP.length, T = 64;
const solid = (x, y) => '#Bw'.includes(MAP[y]?.[x] ?? '#');

const canvas = $('canvas'), ctx = canvas.getContext('2d');
let vw = 0, vh = 0, zoom = 1;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  vw = innerWidth; vh = innerHeight;
  canvas.width = vw * dpr; canvas.height = vh * dpr;
  zoom = Math.max(vh / (T * 10), vw / (T * 21));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);

const SIZE = 100; // высота Шелли на карте
const R = 19; // радиус столкновения
const player = { x: W * T / 2, y: H * T / 2, face: 1, walk: 0, moving: false };

function blocked(x, y) {
  for (let ty = Math.floor((y - R) / T); ty <= Math.floor((y + R) / T); ty++)
    for (let tx = Math.floor((x - R) / T); tx <= Math.floor((x + R) / T); tx++) {
      if (!solid(tx, ty)) continue;
      const nx = Math.max(tx * T, Math.min(x, tx * T + T));
      const ny = Math.max(ty * T, Math.min(y, ty * T + T));
      if ((x - nx) ** 2 + (y - ny) ** 2 < R * R) return true;
    }
  return false;
}

/* ---------- Бойцы ---------- */
const FIGHTERS = {
  shelly: {
    name: 'ШЕЛЛИ', image: 'shelly.png', locked: false,
    text: 'Шелли — идеальный рейнджер. Она ответственная, выносливая и непревзойдённо обращается с ружьём, и ей непонятно, как Кольт перетянул всё внимание на себя...'
  },
  squeak: {
    name: 'СКВИК', image: 'squeak.png', locked: true,
    text: 'Сквик — инопланетное существо, созданное из слюней. Он обожает веселиться и играть!'
  }
};
let selected = 'shelly'; // пока доступна только Шелли
let opened = null;

function picture(box, f) {
  const img = new Image();
  img.alt = f.name;
  img.onerror = () => { // картинки нет — знак вопроса
    const q = document.createElement('i');
    q.className = 'unknown';
    q.textContent = '?';
    box.replaceChildren(q);
  };
  img.src = f.image;
  box.replaceChildren(img);
}
function refreshCards() {
  for (const card of document.querySelectorAll('.card')) {
    const id = card.dataset.id;
    card.querySelector('small').textContent = FIGHTERS[id].locked ? '🔒 ЗАКРЫТ' : id === selected ? '✔ ВЫБРАН' : '';
  }
}
for (const card of document.querySelectorAll('.card')) {
  const id = card.dataset.id, f = FIGHTERS[id];
  picture(card.querySelector('.pic'), f);
  card.onclick = () => {
    opened = id;
    $('mName').textContent = f.name;
    $('mText').textContent = f.text;
    $('mPic').classList.toggle('locked', f.locked);
    picture($('mPic'), f);
    $('choose').disabled = f.locked;
    $('choose').textContent = f.locked ? '🔒 Закрыт' : 'Выбрать';
    $('modal').classList.remove('hidden');
  };
}
const closeModal = () => $('modal').classList.add('hidden');
$('close').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
$('choose').onclick = () => {
  if (FIGHTERS[opened].locked) return;
  selected = opened;
  closeModal();
  openMenu();
};
$('openFighters').onclick = () => { refreshCards(); closeModal(); show('fighters'); };
$('fightersBack').onclick = openMenu;

/* ---------- Мультиплеер ---------- */
const others = new Map(); // id → другой игрок
let ws = null, myId = null, inGame = false, connecting = false, sendTimer = 0, retry = 0;

function connect(rejoin) {
  clearTimeout(retry);
  connecting = !rejoin;
  $('online').textContent = 'Подключение…';
  const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify({ t: 'join', name: nickname }));
  sock.onmessage = e => {
    if (ws !== sock) return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'welcome') {
      myId = m.id; connecting = false;
      if (!rejoin) { player.x = m.x * T + T / 2; player.y = m.y * T + T / 2; }
      rejoin = true;
    } else if (m.t === 'state') {
      const seen = new Set();
      for (const q of m.players) {
        if (q.id === myId) continue;
        seen.add(q.id);
        let p = others.get(q.id);
        if (!p) others.set(q.id, p = { x: q.x, y: q.y, walk: 0 });
        Object.assign(p, { tx: q.x, ty: q.y, face: q.face, moving: q.moving, name: q.name });
      }
      for (const id of others.keys()) if (!seen.has(id)) others.delete(id);
      $('online').textContent = 'Игроков: ' + m.players.length;
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    connecting = false; myId = null; others.clear();
    $('online').textContent = 'Нет связи, переподключаюсь…';
    if (inGame) retry = setTimeout(() => connect(rejoin), 2000);
  };
}
function disconnect() {
  clearTimeout(retry);
  const sock = ws; ws = null; myId = null; others.clear();
  if (sock) sock.close();
}
function sync(dt) {
  // чужие игроки плавно догоняют присланную позицию
  const k = Math.min(1, dt * 14);
  for (const p of others.values()) {
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    if (p.moving) p.walk += dt * 13;
  }
  sendTimer += dt;
  if (sendTimer >= 0.05 && myId !== null && ws.readyState === 1) {
    sendTimer = 0;
    ws.send(JSON.stringify({ t: 'move', x: Math.round(player.x), y: Math.round(player.y), face: player.face, moving: player.moving }));
  }
}

/* ---------- Управление ---------- */
const keys = new Set();
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
addEventListener('keydown', e => keys.add(e.code));
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); release(); });
canvas.addEventListener('pointerdown', e => {
  if (joy.id !== null) return;
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  const s = $('stick');
  s.style.left = joy.ox + 'px'; s.style.top = joy.oy + 'px';
  s.classList.remove('hidden');
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
  const d = Math.hypot(dx, dy), max = 50;
  if (d > max) { dx *= max / d; dy *= max / d; }
  joy.x = dx / max; joy.y = dy / max;
  $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
});
function release() {
  joy.id = null; joy.x = joy.y = 0;
  $('stick').classList.add('hidden');
  $('stick').firstElementChild.style.transform = '';
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

function update(dt) {
  if (connecting) return; // ждём свой спавн
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  let dx = joy.x + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  let dy = joy.y + k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  player.moving = len > 0.12;
  if (!player.moving) return;
  const step = 250 * dt;
  if (!blocked(player.x + dx * step, player.y)) player.x += dx * step;
  if (!blocked(player.x, player.y + dy * step)) player.y += dy * step;
  if (Math.abs(dx) > 0.15) player.face = Math.sign(dx);
  player.walk += dt * 13;
}

/* ---------- Рисование ---------- */
function box(x, y, w, h, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  ctx.fill();
}
function dot(x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}
function drawTile(c, x, y, time) {
  if (c === '#') {
    box(x, y, T, T, 8, '#44556a'); box(x, y - 14, T, T, 10, '#8b9bb0');
    box(x + 8, y - 7, 26, 18, 5, '#a9b7c9'); box(x + 30, y + 19, 26, 18, 5, '#76879d');
  } else if (c === 'B') {
    box(x + 2, y, T - 4, T, 8, '#6e3f1d'); box(x + 2, y - 14, T - 4, T - 2, 8, '#c9823f');
    ctx.strokeStyle = '#8f5528'; ctx.lineWidth = 6;
    ctx.strokeRect(x + 10, y - 6, T - 20, T - 20);
    ctx.beginPath(); ctx.moveTo(x + 10, y - 6); ctx.lineTo(x + T - 10, y + T - 26); ctx.stroke();
  } else if (c === 'w') {
    box(x, y, T, T, 0, '#2496c9');
    const s = Math.sin(time * 2 + x / 40) * 7;
    box(x + 10 + s, y + 18, 24, 5, 3, '#8fe0f5'); box(x + 30 - s, y + 43, 22, 5, 3, '#8fe0f5');
  }
}
/* Кусты: соседние клетки сливаются в одни заросли */
const isBush = (x, y) => MAP[y]?.[x] === 'g';
const inBush = p => isBush(Math.floor(p.x / T), Math.floor(p.y / T));
const rnd = (x, y, i) => { const v = Math.sin(x * 127.1 + y * 311.7 + i * 74.7) * 43758.5; return v - Math.floor(v); };

function drawBushRow(y, x0, x1, time) {
  const UP = 12; // высота зарослей
  const tiles = [];
  for (let x = x0; x <= x1; x++) if (isBush(x, y)) tiles.push(x);
  // тёмное основание видно только у нижнего края
  for (const x of tiles) if (!isBush(x, y + 1)) {
    ctx.fillStyle = '#145c2c'; ctx.fillRect(x * T, (y + 1) * T - UP - 1, T, UP);
    for (let i = 0; i < 4; i++) dot(x * T + 8 + i * 16, (y + 1) * T - 4, 9, '#145c2c');
  }
  // сплошная крона и неровные листья по краям
  for (const x of tiles) {
    const px = x * T, py = y * T - UP, color = '#268c43';
    ctx.fillStyle = color; ctx.fillRect(px - .5, py, T + 1, T + .5);
    for (let i = 0; i < 4; i++) {
      const o = 8 + i * 16, r = 10 + rnd(x, y, i) * 4;
      if (!isBush(x, y - 1)) dot(px + o, py + 3, r, color);
      if (!isBush(x, y + 1)) dot(px + o, py + T - 4, r, color);
      if (!isBush(x - 1, y)) dot(px + 3, py + o, r, color);
      if (!isBush(x + 1, y)) dot(px + T - 3, py + o, r, color);
    }
  }
  // листья внутри, чуть качаются на ветру
  for (const x of tiles)
    for (let i = 0; i < 7; i++) {
      const lx = x * T + rnd(x, y, i + 4) * T + Math.sin(time * 1.5 + x + y + i) * 1.5;
      const ly = y * T - UP + rnd(x, y, i + 13) * T;
      ctx.fillStyle = i % 3 ? '#35a852' : '#58c466';
      ctx.beginPath(); ctx.ellipse(lx, ly, 11, 6, rnd(x, y, i + 21) * 3, 0, 7); ctx.fill();
    }
}

// Враг в кустах не виден, пока ты далеко от него
const REVEAL = T * 2.5;
const unseen = p => inBush(p) && Math.hypot(p.x - player.x, p.y - player.y) > REVEAL;

function drawPlayer(p, mine) {
  const hiding = inBush(p);
  if (!mine && unseen(p)) return;
  const { x, y } = p;
  ctx.globalAlpha = hiding ? 0.65 : 1;
  const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 5 : 0;
  ctx.strokeStyle = mine ? '#7dffb0' : '#ff5c5c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(x, y + 15, 29, 12, 0, 0, 7); ctx.stroke();
  const k = SIZE / Math.max(shelly.width, shelly.height);
  const w = shelly.width * k, h = shelly.height * k;
  ctx.save();
  ctx.translate(x, y + 19 - bob);
  ctx.scale(p.face, 1);
  if (p.moving) ctx.rotate(Math.sin(p.walk) * 0.06);
  ctx.drawImage(shelly, -w / 2, -h, w, h);
  ctx.restore();
  ctx.globalAlpha = 1;
}
// Ник рисуется после кустов, чтобы они его не закрывали
function drawName(p, name, mine) {
  if (!mine && unseen(p)) return; // ник прячется вместе с игроком
  const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 5 : 0;
  const y = p.y + 12 - SIZE - bob;
  ctx.font = '900 18px system-ui,sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#04150d';
  ctx.strokeText(name, p.x, y);
  ctx.fillStyle = mine ? '#fff' : '#ffb3b3'; ctx.fillText(name, p.x, y);
}
function draw(time) {
  const sw = vw / zoom, sh = vh / zoom;
  const cam = (p, screen, world) => world < screen ? (world - screen) / 2 : Math.max(0, Math.min(p - screen / 2, world - screen));
  const cx = cam(player.x, sw, W * T), cy = cam(player.y, sh, H * T);
  ctx.fillStyle = '#082719'; ctx.fillRect(0, 0, vw, vh);
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  const x0 = Math.max(0, Math.floor(cx / T) - 1), x1 = Math.min(W - 1, Math.ceil((cx + sw) / T));
  const y0 = Math.max(0, Math.floor(cy / T) - 1), y1 = Math.min(H - 1, Math.ceil((cy + sh) / T) + 1);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#276f46' : '#2b784c';
      ctx.fillRect(x * T, y * T, T + 1, T + 1);
    }
  // Ряды рисуются сверху вниз: то, что ниже игрока, перекрывает его
  const everyone = [player, ...others.values()].sort((a, b) => a.y - b.y);
  
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) drawTile(MAP[y][x], x * T, y * T, time);
    drawBushRow(y, x0, x1, time);
    for (const p of everyone)
      if (Math.floor(p.y / T) === y && !inBush(p)) drawPlayer(p, p === player);
  }
  // кто в кустах: себя видно всегда, врага только вблизи (полупрозрачно)
  for (const p of everyone) if (inBush(p)) drawPlayer(p, p === player);
  for (const p of others.values()) drawName(p, p.name, false);
  drawName(player, nickname, true);
  ctx.restore();
}

/* ---------- Игровой цикл ---------- */
let frame = 0, last = 0;
function loop(now) {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;
  update(dt);
  sync(dt);
  draw(now / 1000);
  frame = requestAnimationFrame(loop);
}
// Полный экран при любом нажатии (iPhone в браузере этого не умеет)
async function goFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    await screen.orientation.lock('landscape');
  } catch {}
}
addEventListener('pointerup', goFullscreen, true);
addEventListener('click', goFullscreen, true);
addEventListener('orientationchange', () => { keys.clear(); release(); });

$('play').onclick = () => {
  show('game');
  resize();
  keys.clear();
  playMusic();
  inGame = true;
  connect(false);
  last = performance.now();
  frame = requestAnimationFrame(loop);
};
$('back').onclick = () => {
  inGame = false;
  disconnect();
  cancelAnimationFrame(frame);
  release();
  openMenu();
};
