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
let musicOn = store.get('cl5_music') !== 'off';
function playMusic() {
  if (musicOn && music.paused) music.play().catch(() => {});
}
// Браузеры разрешают звук только после касания — пробуем при каждом
addEventListener('pointerdown', playMusic);
addEventListener('keydown', playMusic);
document.addEventListener('visibilitychange', () => document.hidden ? music.pause() : playMusic());
$('sound').classList.toggle('off', !musicOn);
$('sound').onclick = () => {
  musicOn = !musicOn;
  store.set('cl5_music', musicOn ? 'on' : 'off');
  $('sound').classList.toggle('off', !musicOn);
  musicOn ? playMusic() : music.pause();
};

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
  ['loading', 'nick', 'menu', 'game'].forEach(s => $(s).classList.toggle('hidden', s !== id));
}
let nickname = store.get('cl5_nick') || '';

function openMenu() {
  $('nickChip').textContent = '👤 ' + nickname;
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
$('nickChip').onclick = openNick;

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
   Рисуем четверть карты, остальное отражается зеркально. */
const QUARTER = [
  '###############',
  '#..............',
  '#..............',
  '#..BB....ggg...',
  '#..B.....ggg...',
  '#..............',
  '#......###.....',
  '#gg....#.......',
  '#gg....#....BB.',
  '#gg............',
  '#..........ww..',
  '#...BBB....ww..',
  '#.........gggg.',
  '#..##.....gggg.',
  '#..............'
];
const MAP = [...QUARTER, ...[...QUARTER].reverse()].map(r => r + [...r].reverse().join(''));
const W = MAP[0].length, H = MAP.length, T = 64;
const solid = (x, y) => '#Bw'.includes(MAP[y]?.[x] ?? '#');

const canvas = $('canvas'), ctx = canvas.getContext('2d');
let vw = 0, vh = 0, zoom = 1;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  vw = innerWidth; vh = innerHeight;
  canvas.width = vw * dpr; canvas.height = vh * dpr;
  zoom = Math.max(Math.min(vw, vh) / (T * 8), Math.max(vw, vh) / (T * 15));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);

const SIZE = 138; // высота Шелли на карте
const R = 22; // радиус столкновения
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
function drawBush(x, y, time, alpha) {
  ctx.globalAlpha = alpha;
  const s = Math.sin(time * 1.6 + x + y) * 2;
  dot(x + 16, y + 38, 24, '#1f7a3a'); dot(x + 48, y + 38, 24, '#1f7a3a');
  dot(x + 32 + s, y + 20, 27, '#2fa04c'); dot(x + 14 + s, y + 24, 15, '#46bd5e');
  dot(x + 48 + s, y + 30, 13, '#46bd5e');
  ctx.globalAlpha = 1;
}
function drawPlayer() {
  const { x, y } = player;
  const bob = player.moving ? Math.abs(Math.sin(player.walk)) * 7 : 0;
  ctx.fillStyle = '#0005'; ctx.beginPath(); ctx.ellipse(x, y + 18, 27, 11, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7dffb0'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(x, y + 18, 32, 14, 0, 0, 7); ctx.stroke();
  const k = SIZE / Math.max(shelly.width, shelly.height);
  const w = shelly.width * k, h = shelly.height * k;
  ctx.save();
  ctx.translate(x, y + 24 - bob);
  ctx.scale(player.face, 1);
  if (player.moving) ctx.rotate(Math.sin(player.walk) * 0.06);
  ctx.drawImage(shelly, -w / 2, -h, w, h);
  ctx.restore();
}
// Ник рисуется после кустов, чтобы они его не закрывали
function drawName() {
  const { x, y } = player, h = SIZE;
  const bob = player.moving ? Math.abs(Math.sin(player.walk)) * 7 : 0;
  ctx.font = '900 18px system-ui,sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#04150d';
  ctx.strokeText(nickname, x, y + 16 - h - bob);
  ctx.fillStyle = '#fff'; ctx.fillText(nickname, x, y + 16 - h - bob);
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
  // Ряды рисуются сверху вниз: то, что ниже Шелли, перекрывает её
  const row = Math.floor(player.y / T);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      drawTile(MAP[y][x], x * T, y * T, time);
      if (MAP[y][x] === 'g') {
        const near = Math.hypot(player.x - (x + .5) * T, player.y - (y + .5) * T) < T * 1.2;
        drawBush(x * T, y * T, time, near ? 0.5 : 1);
      }
    }
    if (y === row) drawPlayer();
  }
  drawName();
  ctx.restore();
}

/* ---------- Игровой цикл ---------- */
let frame = 0, last = 0;
function loop(now) {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;
  update(dt);
  draw(now / 1000);
  frame = requestAnimationFrame(loop);
}
// Android умеет сам повернуть экран; на iPhone появится просьба повернуть
async function goLandscape() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try {
    await document.documentElement.requestFullscreen();
    await screen.orientation.lock('landscape');
  } catch {}
}
addEventListener('orientationchange', () => { keys.clear(); release(); });

$('play').onclick = () => {
  goLandscape();
  show('game');
  resize();
  keys.clear();
  playMusic();
  last = performance.now();
  frame = requestAnimationFrame(loop);
};
$('back').onclick = () => {
  cancelAnimationFrame(frame);
  release();
  openMenu();
};
