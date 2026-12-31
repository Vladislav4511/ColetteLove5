'use strict';
const $ = id => document.getElementById(id);

// Хранилище (если браузер запретит его, игра всё равно работает)
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

/* ---------- Звуки: одновременно играет только один ---------- */
// музыка боя (своя у каждого режима) и меню идут по кругу, остальные — один раз
const sounds = {};
for (const name of ['load', 'menu', 'battle', 'battle_gems', 'won', 'lost', 'win_trophy', 'lose_trophy']) {
  const a = new Audio((name === 'menu' ? 'menu_mecha' : name) + '.mp3'); // тест: новая музыка меню
  a.loop = name === 'menu' || name === 'battle' || name === 'battle_gems';
  a.volume = 0.6;
  a.preload = 'auto';
  sounds[name] = a;
}
// тиканье отсчёта и звук покупки играют поверх музыки
const tick = new Audio('tick.mp3'), buySound = new Audio('buy.mp3');
tick.loop = true;
tick.preload = buySound.preload = 'auto';
let ticking = null; // чья команда сейчас отсчитывает (null — никто)
function setTick(team) {
  if (team === ticking) return;
  ticking = team;
  tick.pause();
  tick.currentTime = 0;
  if (team !== null && !document.hidden) tick.play().catch(() => {});
}
function playBuy() {
  buySound.currentTime = 0;
  buySound.play().catch(() => {});
}
let track = null; // что сейчас должно звучать (null — тишина)
function resumeSound() {
  const a = sounds[track];
  if (a && a.paused && !a.ended && !document.hidden) a.play().catch(() => {});
}
function setSound(name) {
  if (name !== track) {
    for (const a of Object.values(sounds)) a.pause();
    track = name;
    if (sounds[name]) sounds[name].currentTime = 0;
  }
  resumeSound();
}
// Браузеры разрешают звук только после касания. iPhone — отдельно для каждого файла
let unlocked = false;
function onTouch() {
  if (!unlocked) {
    unlocked = true;
    for (const [name, a] of Object.entries(sounds)) {
      if (name === track) continue;
      a.muted = true;
      a.play().then(() => {
        if (track !== name) { a.pause(); a.currentTime = 0; }
        a.muted = false;
      }).catch(() => { a.muted = false; });
    }
    for (const a of [tick, buySound]) {
      a.muted = true;
      a.play().then(() => {
        if (a !== tick || ticking === null) { a.pause(); a.currentTime = 0; }
        a.muted = false;
      }).catch(() => { a.muted = false; });
    }
  }
  resumeSound();
}
addEventListener('pointerdown', onTouch);
addEventListener('keydown', onTouch);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { tick.pause(); if (sounds[track]) sounds[track].pause(); }
  else { resumeSound(); if (ticking !== null) tick.play().catch(() => {}); }
});

// щелчок кнопок играет поверх музыки; кнопка «Играть» — без него
const click = new Audio('button.mp3');
click.preload = 'auto';
addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn || btn.id === 'start' || btn.id === 'play' || btn.id === 'offerBuy') return; // у покупки свой звук
  click.currentTime = 0;
  click.play().catch(() => {});
}, true);

/* ---------- Шелли ---------- */
const sprites = {};
function loadSprite(kind, size) {
  return new Promise(done => {
    const img = new Image();
    img.onload = () => { sprites[kind] = { img, size }; done(); };
    img.onerror = () => { // файла нет — показываем заглушку
      const c = document.createElement('canvas');
      c.width = c.height = 200;
      const g = c.getContext('2d');
      g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(100, 100, 92, 0, 7); g.fill();
      g.fillStyle = '#0d3b26'; g.textAlign = 'center'; g.font = 'bold 28px sans-serif';
      g.fillText(kind + '.png', 100, 110);
      sprites[kind] = { img: c, size };
      done();
    };
    img.src = kind + '.png';
  });
}
const spritesReady = Promise.all([loadSprite('shelly', 100), loadSprite('squeak', 92), loadSprite('colette', 100), loadSprite('miko', 96), loadSprite('robot', 104)]);

/* ---------- Экраны и трофеи ---------- */
const { T, R, inBush, isBush, blocked } = CL5;
let MAP = CL5.MAP, W = CL5.W, H = CL5.H; // меняются вместе с режимом
function useMap(mode) { CL5.use(mode); MAP = CL5.MAP; W = CL5.W; H = CL5.H; }
const SCREENS = ['loading', 'nick', 'menu', 'modes', 'road', 'shop', 'boxes', 'unlock', 'fighters', 'match', 'intro', 'game', 'result'];
function show(id) {
  SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id));
  if (id === 'loading' || id === 'intro') setSound(null);
  else if (id === 'game') setSound(teamMode ? 'battle_gems' : 'battle');
  else if (id !== 'result') setSound('menu'); // звук итогов включает endBattle
  if (id !== 'game') setTick(null);
}
let nickname = store.get('cl5_nick') || '';
let trophies = Math.max(0, Math.min(CL5.MAX_TROPHIES, parseInt(store.get('cl5_trophies'), 10) || 0));
function addTrophies(n) {
  trophies = Math.max(0, Math.min(CL5.MAX_TROPHIES, trophies + n));
  store.set('cl5_trophies', trophies);
}
function openMenu() {
  renderBoxButton();
  renderModeButton();
  $('nickText').textContent = nickname;
  const goal = (CL5.ROAD.find(r => r.at > trophies) || { at: CL5.MAX_TROPHIES }).at;
  $('trophyText').textContent = trophies + '/' + goal;
  // жёлтый фон, пока есть несобранный подарок
  $('openRoad').classList.toggle('gift-ready', CL5.ROAD.some(r => trophies >= r.at && !(r.fighter ? hasRoad(r.fighter) : r.gems ? r.at in gemGot : claimed.includes(r.at))));
  showCoins();
  picture($('heroSlot'), FIGHTERS[selected]);
  show('menu');
}
function openNick() {
  $('nickInput').value = nickname;
  show('nick');
}
let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3000);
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
  openMenu();
};

// Загрузка начинается по кнопке «Начать» (без касания браузер не включит звук)
// и длится, пока играет загрузочный звук
let loaded = false;
spritesReady.then(() => { loaded = true; });
const LOAD_MS = 4150;
$('start').onclick = () => {
  $('start').classList.add('hidden');
  $('percent').classList.remove('hidden');
  $('fill').parentElement.classList.remove('hidden');
  setSound('load');
  const started = performance.now();
  (function progress(now) {
    let p = Math.min(1, Math.max(0, (now - started) / LOAD_MS));
    if (!loaded) p = Math.min(p, 0.9);
    $('fill').style.width = p * 100 + '%';
    $('percent').textContent = Math.floor(p * 100) + '%';
    if (p < 1) requestAnimationFrame(progress);
    else nickname ? openMenu() : openNick();
  })(started);
};

/* ---------- Режимы ---------- */
const MODES = { showdown: 'Столкновение', gems: 'Захват кристаллов' };
// открытый один раз режим не закрывается, даже если трофеи потом упали
let gemsOpen = store.get('cl5_gemsopen') === '1';
let mode = store.get('cl5_mode') === 'gems' ? 'gems' : 'showdown';
function checkUnlock() {
  if (!gemsOpen && trophies >= CL5.GEMS.unlock) { gemsOpen = true; store.set('cl5_gemsopen', '1'); }
  if (!gemsOpen) mode = 'showdown';
}
function renderModeButton() {
  checkUnlock();
  $('modeName').textContent = mode === 'gems' ? 'Кристаллы' : MODES[mode];
}
function openModes() {
  checkUnlock();
  for (const b of document.querySelectorAll('.mode')) {
    const locked = b.dataset.mode === 'gems' && !gemsOpen;
    b.classList.toggle('locked', locked);
    b.classList.toggle('on', b.dataset.mode === mode);
    b.querySelector('small').textContent = locked ? '🔒 ' + CL5.GEMS.unlock + ' ТРОФЕЕВ' : b.dataset.mode === mode ? '✔ ВЫБРАН' : '';
  }
  show('modes');
}
for (const b of document.querySelectorAll('.mode')) b.onclick = () => {
  if (b.dataset.mode === 'gems' && !gemsOpen) return toast('Открывается на ' + CL5.GEMS.unlock + ' трофеях');
  mode = b.dataset.mode;
  store.set('cl5_mode', mode);
  openMenu();
};
$('openModes').onclick = openModes;
$('modesBack').onclick = openMenu;

/* ---------- Бойцы ---------- */
const FIGHTERS = {
  shelly: {
    name: 'ШЕЛЛИ', image: 'shelly.png', icon: 'icon_shelly.png', rarity: 'Обычная', tier: 'common', locked: false,
    text: 'Шелли — идеальный рейнджер. Она ответственная, выносливая и непревзойдённо обращается с ружьём, и ей непонятно, как Кольт перетянул всё внимание на себя...'
  },
  squeak: {
    name: 'СКВИК', image: 'squeak.png', icon: 'icon_squeak.png', rarity: 'Обычная', tier: 'common', get locked() { return !hasSqueak; },
    text: 'Сквик — инопланетное существо, созданное из слюней. Он обожает веселиться и играть!'
  },
  robot: {
    name: 'РОБОТ', image: 'robot.png', icon: 'icon_robot.png', rarity: 'Обычная', tier: 'common', get locked() { return !hasRobot; },
    text: 'Робот — совершенно точно самый настоящий межгалактический охотник за головами, а не автомат со жвачкой, который пытается круто выглядеть.'
  },
  miko: {
    name: 'МИКО', image: 'miko.png', icon: 'icon_miko.png', rarity: 'Необычная', tier: 'uncommon', box: true, get locked() { return !hasMiko; },
    text: 'Мико работает звукооператором, но его легко принять за знаменитость, учитывая, сколько он хвастается. У него крутой нрав, а вот чувства юмора нет, так что лучше не шути с ним!'
  },
  colette: {
    name: 'КОЛЕТТ', image: 'colette.png', icon: 'icon_colette.png', rarity: 'Сверхъестественная', tier: 'super', get locked() { return !hasColette; },
    box: true,
    text: 'У Колетт есть плакаты и фигурки всех бойцов Brawl Stars. Можно ли назвать её одержимой фанаткой? Да. Но окончательно ли она сошла с ума? Тоже да.'
  }
};
function showRarity(el, f) {
  el.textContent = f.rarity + ' редкость';
  el.className = 'rarity ' + f.tier;
}
// Награды и монеты хранятся на телефоне
let coins = parseInt(store.get('cl5_coins'), 10) || 0;
let claimed = [];
try { claimed = JSON.parse(store.get('cl5_claimed')) || []; } catch {}
if (!Array.isArray(claimed)) claimed = [];
// кто уже забрал Сквика на старой отметке 30, тот его не теряет
if (store.get('cl5_squeak') === null) store.set('cl5_squeak', claimed.includes(30) ? '1' : '0');
let hasSqueak = store.get('cl5_squeak') === '1';
let hasColette = store.get('cl5_colette') === '1';
let hasMiko = store.get('cl5_miko') === '1';
let hasRobot = store.get('cl5_robot') === '1';
const hasRoad = id => id === 'robot' ? hasRobot : hasSqueak;
const saved = store.get('cl5_fighter');
let selected = (saved === 'squeak' && hasSqueak) || (saved === 'colette' && hasColette) || (saved === 'miko' && hasMiko) || (saved === 'robot' && hasRobot) ? saved : 'shelly';
// кристаллы: сколько всего и сколько выпало в каждом забранном подарке
// один раз обнуляем кристаллы всем: у подарков на дороге новые места
if (store.get('cl5_gemreset') !== '1') {
  store.set('cl5_gems', 0);
  store.set('cl5_gemgot', '{}');
  store.set('cl5_gemreset', '1');
}
let gems = parseInt(store.get('cl5_gems'), 10) || 0;
let gemGot = {};
try { gemGot = JSON.parse(store.get('cl5_gemgot')) || {}; } catch {}
// 1 кристалл, 2 кристалла, 5 кристаллов — по правилам русского языка
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const gemWord = n => plural(n, ' кристалл', ' кристалла', ' кристаллов');
const coinWord = n => plural(n, ' монета', ' монеты', ' монет');
function showCoins() {
  for (const el of document.querySelectorAll('.coinText')) el.textContent = coins;
  for (const el of document.querySelectorAll('.gemText')) el.textContent = gems;
}
function openRoad() {
  showCoins();
  $('roadCount').textContent = 'Трофеи: ' + trophies;
  // жёлтая полоса доходит до твоих трофеев: подарки стоят через равные промежутки
  const n = CL5.ROAD.findIndex(r => r.at > trophies);
  let steps = CL5.ROAD.length - 0.5;
  if (n === 0) steps = 0.5 * trophies / CL5.ROAD[0].at;
  else if (n > 0) steps = n - 0.5 + (trophies - CL5.ROAD[n - 1].at) / (CL5.ROAD[n].at - CL5.ROAD[n - 1].at);
  $('roadFill').style.width = steps / CL5.ROAD.length * 100 + '%';
  $('gifts').replaceChildren(...CL5.ROAD.map(r => {
    const isGot = () => r.fighter ? hasRoad(r.fighter) : r.gems ? r.at in gemGot : claimed.includes(r.at);
    const got = isGot(), ready = !got && trophies >= r.at;
    const btn = document.createElement('button');
    btn.className = 'gift ' + (got ? 'claimed' : ready ? 'ready' : 'locked') + (r.gems ? ' crystal' : '');
    btn.dataset.at = r.at;
    const prize = r.gems ? (got ? gemGot[r.at] + gemWord(gemGot[r.at]) : r.gems + gemWord(r.gems)) : r.coins ? r.coins + ' монет' : r.fighter === 'robot' ? 'Робот' : 'Сквик';
    const add = (tag, cls, text) => { const el = document.createElement(tag); el.className = cls; el.textContent = text; btn.append(el); };
    add('span', 'box', '');
    add('b', '', r.at);
    add('small', '', got ? '✔ ' + prize : ready ? 'Забрать: ' + prize : prize);
    btn.onclick = () => {
      if (isGot()) return;
      if (trophies < r.at) return toast('Нужно ' + r.at + ' трофеев');
      if (r.gems) {
        gemGot[r.at] = r.gems;
        gems += r.gems;
        store.set('cl5_gemgot', JSON.stringify(gemGot));
        store.set('cl5_gems', gems);
        return showReward('gems', r.gems, openRoad);
      }
      if (r.fighter === 'robot') { hasRobot = true; store.set('cl5_robot', '1'); }
      else if (r.fighter) { hasSqueak = true; store.set('cl5_squeak', '1'); }
      claimed.push(r.at);
      coins += r.coins || 0;
      store.set('cl5_claimed', JSON.stringify(claimed));
      store.set('cl5_coins', coins);
      if (r.fighter) return showUnlock(r.fighter);
      showReward('coins', r.coins, openRoad);
    };
    return btn;
  }));
  show('road');
  // прокручиваем к первому подарку, который ещё не забран
  const next = $('gifts').querySelector('.gift:not(.claimed)') || $('gifts').lastChild;
  const track = document.querySelector('.track');
  track.scrollLeft = next.offsetLeft - (track.clientWidth - next.offsetWidth) / 2;
}
// монеты и кристаллы появляются так же, как новый боец
function showReward(kind, n, back) {
  $('unlock').classList.add('reward');
  $('unlockTitle').textContent = 'НАГРАДА';
  const one = Object.assign(document.createElement('span'), { className: 'heap one' });
  one.append(kind === 'gems' ? gemIcon() : coinIcon());
  $('unlockPic').replaceChildren(one);
  $('unlockName').textContent = '+' + num(n) + (kind === 'gems' ? gemWord(n) : coinWord(n)).toUpperCase();
  $('unlockText').textContent = 'Теперь у тебя ' + (kind === 'gems' ? num(gems) + gemWord(gems) : num(coins) + coinWord(coins)) + '.';
  $('unlockRarity').className = 'hidden';
  $('unlockCount').textContent = '';
  unlockBack = back;
  replay();
}
// перезапускаем анимацию, даже если экран уже был открыт
function replay() {
  show('unlock');
  for (const a of $('unlock').getAnimations({ subtree: true })) a.currentTime = 0;
}
function showUnlock(id) {
  noteFighters(); // запоминаем очерёдность сразу
  $('unlock').classList.remove('reward');
  $('unlockTitle').textContent = 'НОВЫЙ БОЕЦ';
  const f = FIGHTERS[id], all = Object.values(FIGHTERS);
  picture($('unlockPic'), f);
  $('unlockName').textContent = f.name;
  showRarity($('unlockRarity'), f);
  $('unlockText').textContent = f.text;
  $('unlockCount').textContent = 'Бойцы: ' + all.filter(x => !x.locked).length + '/' + all.length;
  replay();
}
let unlockBack = openRoad; // куда вернуться после экрана «Новый боец»
$('unlockOk').onclick = () => { const back = unlockBack; unlockBack = openRoad; back(); };
$('openRoad').onclick = openRoad;
$('roadBack').onclick = openMenu;
let opened = null;

function picture(box, f, small) {
  const img = new Image();
  img.alt = f.name;
  img.onerror = () => { // картинки нет — знак вопроса
    const q = document.createElement('i');
    q.className = 'unknown';
    q.textContent = '?';
    box.replaceChildren(q);
  };
  img.src = small ? f.icon : f.image;
  box.replaceChildren(img);
}
// в каком порядке получали бойцов: кто получен раньше, тот дальше от Шелли вправо
let order = [];
try { order = JSON.parse(store.get('cl5_order')) || []; } catch {}
if (!Array.isArray(order)) order = [];
function noteFighters() {
  for (const id of Object.keys(FIGHTERS)) if (id !== 'shelly' && !FIGHTERS[id].locked && !order.includes(id)) order.push(id);
  store.set('cl5_order', JSON.stringify(order));
}
function sortCards() {
  noteFighters();
  // Шелли, потом открытые (новый встаёт сразу за Шелли), потом закрытые
  const mine = order.filter(id => FIGHTERS[id] && !FIGHTERS[id].locked).reverse();
  const ids = ['shelly', ...mine, ...Object.keys(FIGHTERS).filter(id => id !== 'shelly' && !mine.includes(id))];
  for (const id of ids) document.querySelector('.cards').append(document.querySelector('.card[data-id="' + id + '"]'));
}
function refreshCards() {
  sortCards();
  for (const card of document.querySelectorAll('.card')) {
    const id = card.dataset.id;
    card.classList.toggle('locked', FIGHTERS[id].locked);
    // цветное окошко только у открытых: радужное или лаймовое, остальные серые
    card.classList.toggle('uncommon', FIGHTERS[id].tier === 'uncommon' && !FIGHTERS[id].locked);
    const bright = FIGHTERS[id].tier === 'super' && !FIGHTERS[id].locked;
    card.classList.toggle('super', bright);
    card.classList.toggle('common', !bright && !card.classList.contains('uncommon'));
    card.querySelector('small').textContent = FIGHTERS[id].locked ? (id === 'squeak' ? '🔒 100 ТРОФЕЕВ' : id === 'robot' ? '🔒 1000 ТРОФЕЕВ' : '🎁 МОЖНО ВЫБИТЬ ИЗ ЯЩИКА') : id === selected ? '✔ ВЫБРАН' : '';
  }
}
for (const card of document.querySelectorAll('.card')) {
  const id = card.dataset.id, f = FIGHTERS[id];
  picture(card.querySelector('.pic'), f, true); // в списке — иконка, в окне — сам боец
  card.onclick = () => {
    opened = id;
    $('mName').textContent = f.name;
    showRarity($('mRarity'), f);
    document.querySelector('#modal .window').className = 'window ' + (f.locked ? 'common' : f.tier);
    $('mText').textContent = f.text;
    $('mPic').classList.toggle('locked', f.locked);
    picture($('mPic'), f);
    $('choose').disabled = f.locked;
    $('choose').textContent = f.locked ? (f.box ? '🎁 Можно выбить из ящика' : '🔒 Закрыт') : 'Выбрать';
    $('modal').classList.remove('hidden');
  };
}
const closeModal = () => $('modal').classList.add('hidden');
$('close').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
$('choose').onclick = () => {
  if (FIGHTERS[opened].locked) return;
  selected = opened;
  store.set('cl5_fighter', selected);
  closeModal();
  openMenu();
};
/* ---------- Магазин ---------- */
let bought = [];
try { bought = JSON.parse(store.get('cl5_bought')) || []; } catch {}
if (!Array.isArray(bought)) bought = [];
const offerLive = o => (TEST || Date.now() >= (o.from || 0)) && Date.now() < o.until; // тест: будущие акции видны сразу
// боец, который у тебя уже есть (купил или выбил), из акций пропадает
const owned = id => id === 'colette' ? hasColette : id === 'miko' ? hasMiko : false;
const boxTitle = o => o.box > 1 ? o.box + plural(o.box, ' ЯЩИК', ' ЯЩИКА', ' ЯЩИКОВ') : 'ЯЩИК';
const num = n => n.toLocaleString('ru-RU');
const offerTitle = o => o.box ? boxTitle(o) : o.fighter ? FIGHTERS[o.fighter].name : o.gems ? o.gems + gemWord(o.gems).toUpperCase() : o.coins + ' МОНЕТ';
const coinIcon = () => Object.assign(document.createElement('i'), { className: 'coin' });
const gemIcon = () => Object.assign(document.createElement('i'), { className: 'gemIcon' });
// кучка монет или кристаллов
function heapOf(kind) {
  const heap = Object.assign(document.createElement('span'), { className: 'heap' });
  for (let i = 0; i < 3; i++) heap.append(kind === 'gems' ? gemIcon() : coinIcon());
  return heap;
}
function offerArt(o) {
  if (o.box) {
    const heap = Object.assign(document.createElement('span'), { className: 'heap' });
    heap.append(...boxIcons(o));
    return heap;
  }
  return heapOf(o.gems ? 'gems' : 'coins');
}
// цена на кнопке: кристаллы, монеты или даром
const priceParts = o => o.price ? [o.pay === 'coins' ? coinIcon() : gemIcon(), num(o.price)] : ['БЕСПЛАТНО'];
function timeLeft(ms) {
  const m = Math.ceil(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  return d ? d + ' д ' + h + ' ч' : h ? h + ' ч ' + m % 60 + ' мин' : m + ' мин';
}
let shopTimer = 0;
function renderShop() {
  showCoins();
  // купленная акция (и боец, который у тебя уже есть) пропадает из магазина
  const list = CL5.SHOP.filter(o => offerLive(o) && !bought.includes(o.id));
  $('noOffers').classList.toggle('hidden', list.length > 0);
  $('offers').replaceChildren(...list.map(o => {
    const card = document.createElement('div');
    card.className = 'offer ' + (o.fighter && FIGHTERS[o.fighter].tier === 'super' ? 'super' : 'gold');
    const add = (tag, cls, text) => { const el = document.createElement(tag); el.className = cls; el.textContent = text || ''; card.append(el); return el; };
    add('span', 'timer', '⏱ ' + timeLeft(o.until - Date.now()));
    add('b', '', offerTitle(o));
    if (o.fighter && o.coins) add('em', 'bonus', '+ ' + o.coins + ' монет');
    if (o.fighter) picture(add('span', 'pic'), FIGHTERS[o.fighter]);
    else card.append(offerArt(o));
    const btn = add('button', 'buy');
    btn.dataset.id = o.id;
    btn.append(...priceParts(o));
    btn.onclick = () => openOffer(o); // цена открывает окно акции, покупка — там
    return card;
  }));
}
const boxIcons = o => Array.from({ length: Math.min(o.box, 3) }, () => Object.assign(document.createElement('i'), { className: 'bigBox' + (o.box > 1 ? ' mini' : '') }));
function openOffer(o) {
  const f = o.fighter && FIGHTERS[o.fighter];
  $('offerWindow').className = 'window ' + (f && f.tier === 'super' ? 'super' : 'gold');
  if (f) picture($('offerPic'), f);
  else $('offerPic').replaceChildren(offerArt(o));
  $('offerName').textContent = offerTitle(o) + (f && o.coins ? ' + ' + o.coins + ' МОНЕТ' : '');
  $('offerRarity').classList.toggle('hidden', !f);
  if (f) { showRarity($('offerRarity'), f); }
  $('offerText').textContent = o.box ? (o.box > 1 ? 'Откроются сразу, по очереди.' : 'Откроется сразу.') +
    ' Внутри монеты или кристаллы, а если повезёт — Мико или Колетт.'
    : f ? f.text : o.gems ? o.gems + gemWord(o.gems) + ' сразу на твой счёт.' : o.coins + ' монет сразу попадут на твой счёт.';
  $('offerTime').textContent = '⏱ Акция пропадёт через ' + timeLeft(o.until - Date.now());
  $('offerBuy').replaceChildren(...(o.price ? ['Купить за ', ...priceParts(o)] : ['ЗАБРАТЬ БЕСПЛАТНО']));
  $('offerBuy').onclick = () => buy(o);
  $('offerModal').classList.remove('hidden');
}
const closeOffer = () => $('offerModal').classList.add('hidden');
$('offerClose').onclick = closeOffer;
$('offerModal').onclick = e => { if (e.target === $('offerModal')) closeOffer(); };
function buy(o) {
  if (!offerLive(o) || bought.includes(o.id)) { closeOffer(); return renderShop(); }
  const byCoins = o.pay === 'coins', have = byCoins ? coins : gems;
  if (have < o.price) return toast('Не хватает ' + (byCoins ? 'монет' : 'кристаллов') + ': ' + num(have) + ' из ' + num(o.price));
  closeOffer();
  playBuy();
  if (byCoins) coins -= o.price; else gems -= o.price;
  bought.push(o.id);
  if (o.coins) coins += o.coins; // монеты могут идти и отдельно, и в комплекте с бойцом
  if (o.gems) gems += o.gems;
  store.set('cl5_gems', gems);
  store.set('cl5_coins', coins);
  store.set('cl5_bought', JSON.stringify(bought));
  if (o.box) { // купленные ящики запоминаем, пока не открыты
    freeBoxes += o.box;
    store.set('cl5_freeboxes', freeBoxes);
    return showBox();
  }
  if (o.fighter) {
    if (o.fighter === 'colette') { hasColette = true; store.set('cl5_colette', '1'); }
    else { hasMiko = true; store.set('cl5_miko', '1'); }
    // сначала боец, потом монеты из комплекта
    unlockBack = o.coins ? () => showReward('coins', o.coins, openShop) : openShop;
    return showUnlock(o.fighter);
  }
  showReward(o.gems ? 'gems' : 'coins', o.gems || o.coins, openShop);
}
function openShop() {
  closeOffer();
  renderShop();
  show('shop');
  clearInterval(shopTimer);
  shopTimer = setInterval(() => {
    if ($('shop').classList.contains('hidden')) clearInterval(shopTimer);
    else renderShop();
  }, 30000);
}
$('openShop').onclick = openShop;

/* ---------- Ящики ---------- */
let tickets = parseInt(store.get('cl5_tickets'), 10) || 0;
const between = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
// что лежит в ящике: редко новый боец, иначе кристаллы или монеты
function rollBox() {
  const box = CL5.BOX;
  const r = Math.random();
  if (!hasColette && r < box.colette) return { fighter: 'colette' };
  if (!hasMiko && r >= box.colette && r < box.colette + box.miko) return { fighter: 'miko' };
  return Math.random() < box.gemsShare ? { gems: between(box.gems) } : { coins: between(box.coins) };
}
let freeBoxes = parseInt(store.get('cl5_freeboxes'), 10) || 0; // купленные в магазине
const canOpen = () => freeBoxes > 0 || tickets >= CL5.BOX.price;
// ящик в углу меню: билеты 0/5, при 5/5 можно открыть
function renderBoxButton() {
  $('boxCount').textContent = freeBoxes ? '×' + freeBoxes : Math.min(tickets, CL5.BOX.price) + '/' + CL5.BOX.price;
  $('openBoxes').classList.toggle('ready', canOpen());
}
function showBox() {
  show('boxes');
}
const afterBox = () => freeBoxes ? showBox() : openMenu();
$('openBoxes').onclick = () => canOpen() ? showBox() : toast('Билет дают за 1–3 место');
$('boxTap').onclick = () => {
  if (!canOpen()) return openMenu();
  const prize = rollBox();
  // сразу сохраняем, чтобы награда не пропала, если закрыть игру
  if (freeBoxes) { freeBoxes--; store.set('cl5_freeboxes', freeBoxes); }
  else { tickets -= CL5.BOX.price; store.set('cl5_tickets', tickets); }
  if (prize.coins) { coins += prize.coins; store.set('cl5_coins', coins); return showReward('coins', prize.coins, afterBox); }
  if (prize.gems) { gems += prize.gems; store.set('cl5_gems', gems); return showReward('gems', prize.gems, afterBox); }
  if (prize.fighter === 'colette') { hasColette = true; store.set('cl5_colette', '1'); }
  else { hasMiko = true; store.set('cl5_miko', '1'); }
  unlockBack = afterBox;
  showUnlock(prize.fighter);
};
$('shopBack').onclick = openMenu;
$('openFighters').onclick = () => { refreshCards(); closeModal(); show('fighters'); };
$('fightersBack').onclick = openMenu;

/* ---------- Бой ---------- */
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

const SIZE = 100; // высота для ника над бойцом
const player = { x: W * T / 2, y: H * T / 2, face: 1, walk: 0, moving: false, hp: 15, max: 15, power: 0, kind: 'shelly' };
const others = new Map(); // id → другой боец
let ws = null, myId = null, phase = 'menu'; // menu | lobby | play | over
let jars = [], bullets = [], names = new Map(), kinds = new Map(), aliveCount = 0;
let sendTimer = 0, cooldown = 0, frame = 0, last = 0, overTimer = 0;

const send = msg => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function findMatch() {
  phase = 'lobby';
  lobbyView(1, 15, mode === 'gems' ? CL5.GEMS.players : CL5.PLAYERS);
  show('match');
  const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws = sock;
  sock.onopen = () => send({ t: 'join', name: nickname, kind: selected, mode });
  sock.onmessage = e => {
    if (ws !== sock) return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'lobby') lobbyView(m.n, m.left, m.max);
    else if (m.t === 'intro') showIntro(m);
    else if (m.t === 'start') startBattle(m);
    else if (m.t === 'state') applyState(m);
    else if (m.t === 'shot') addShot(m);
    else if (m.t === 'jump') addJump(m);
    else if (m.t === 'pos') { player.x = m.x; player.y = m.y; }
    else if (m.t === 'hit') onHit(m);
    else if (m.t === 'die') onDie(m);
    else if (m.t === 'feed') addFeed(m);
    else if (m.t === 'respawn') onRespawn(m);
    else if (m.t === 'end') endBattle(m);
  };
  sock.onclose = () => {
    if (ws !== sock || phase === 'over') return;
    leaveBattle();
    toast('Связь с сервером потеряна');
  };
}
function lobbyView(n, left, max) {
  $('count').textContent = n + '/' + max;
  $('left').textContent = left > 0 ? 'Осталось ' + left + ' с' : 'Начинаем!';
}
function closeSocket() {
  const sock = ws; ws = null;
  if (sock) sock.close();
}
function leaveBattle() {
  phase = 'menu';
  closeSocket();
  cancelAnimationFrame(frame);
  clearTimeout(overTimer);
  clearTimeout(introTimer);
  releaseAll();
  openMenu();
}
// 2 секунды загрузки, затем 3 секунды показываем всех участников
let introTimer = 0;
function showIntro(m) {
  phase = 'intro';
  myId = m.id;
  names = new Map(m.fighters.map(f => [f.id, f.name]));
  kinds = new Map(m.fighters.map(f => [f.id, f.kind]));
  teamMode = m.mode === 'gems';
  useMap(teamMode ? 'gems' : 'showdown');
  teams = new Map(m.fighters.map(f => [f.id, f.team]));
  myTeam = teams.get(myId);
  $('introTitle').textContent = MODES[teamMode ? 'gems' : 'showdown'].toUpperCase();
  $('roster').classList.toggle('teams', teamMode);
  // в командном бою сверху твоя команда, снизу соперники
  const order = teamMode ? [...m.fighters].sort((a, b) => (a.team !== myTeam) - (b.team !== myTeam)) : m.fighters;
  $('roster').replaceChildren(...order.map((f, i) => {
    const li = document.createElement('li');
    if (teamMode) li.className = f.team === myTeam ? 'blue' : 'red';
    if (f.id === myId) li.classList.add('me');
    li.style.animationDelay = i * 0.05 + 's';
    const img = new Image();
    img.src = FIGHTERS[f.kind].icon;
    img.className = 'ico ' + f.kind;
    img.alt = FIGHTERS[f.kind].name;
    const b = document.createElement('b');
    b.textContent = f.name;
    li.append(img, b);
    return li;
  }));
  $('introLoad').classList.remove('hidden');
  $('introList').classList.add('hidden');
  show('intro');
  clearTimeout(introTimer);
  introTimer = setTimeout(() => {
    $('introLoad').classList.add('hidden');
    $('introList').classList.remove('hidden');
  }, 2000);
}
function showAlive() {
  $('alive').textContent = 'Осталось: ' + aliveCount;
}
function startBattle(m) {
  player.jump = null; rings = [];
  clearTimeout(introTimer);
  phase = 'play';
  aliveCount = names.size;
  showAlive();
  others.clear(); jars = []; bullets = []; fx = []; cooldown = 0;
  Object.assign(player, { x: m.x, y: m.y, face: 1, moving: false, hp: CL5.KINDS[kinds.get(myId)].hp, max: CL5.KINDS[kinds.get(myId)].hp, power: 0, dead: false, kind: kinds.get(myId) });
  $('feed').replaceChildren();
  $('banner').classList.add('hidden');
  keys.clear(); releaseAll();
  $('alive').classList.toggle('hidden', teamMode);
  $('gemHud').classList.toggle('hidden', !teamMode);
  $('gemCount').classList.add('hidden');
  $('respawn').classList.add('hidden');
  $('ourGems').textContent = $('theirGems').textContent = 0;
  respawnAt = beamAt = 0;
  player.gems = 0; player.shield = false;
  show('game');
  resize();
  last = performance.now();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(loop);
}
// эффекты: отлёт добитого и цифры урона
let fx = [], seenAt = 0; // seenAt — какой момент боя сейчас на экране
const clock = () => performance.now() / 1000;
function onHit(m) {
  const f = m.id === myId ? player : others.get(m.id);
  if (!f) return;
  f.hitAt = clock();
  fx.push({ type: 'dmg', x: f.x, y: f.y, text: '-' + m.d, t0: clock(), target: f });
}
const KNOCK = 0.25; // за это время добитый отлетает и пропадает
function onDie(m) {
  const mine = m.id === myId;
  const f = mine ? player : others.get(m.id);
  if (f && (mine || m.by === myId || !unseen(f))) {
    // откидываем в сторону от того, кто добил
    const k = m.by === myId ? player : others.get(m.by);
    const a = k ? Math.atan2(f.y - k.y, f.x - k.x) : (f.face < 0 ? 0 : Math.PI);
    fx.unshift({ type: 'die', x: f.x, y: f.y, dx: Math.cos(a), dy: Math.sin(a), kind: f.kind, face: f.face, t0: clock() });
  }
  if (mine) {
    player.dead = true;
    if (teamMode) { player.jump = null; respawnAt = clock() + CL5.GEMS.respawn; releaseAll(); }
  } else others.delete(m.id);
  aliveCount = others.size + (player.dead ? 0 : 1);
  showAlive();
}
function drawEffects() {
  const now = clock();
  fx = fx.filter(e => now - e.t0 < (e.type === 'die' ? KNOCK : 0.8));
  for (const e of fx) {
    const age = now - e.t0;
    if (e.type === 'dmg') {
      if (e.target !== player && unseen(e.target)) continue;
      ctx.globalAlpha = Math.min(1, (0.8 - age) * 4);
      ctx.font = '900 30px system-ui,sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = '#04150d';
      ctx.strokeText(e.text, e.x + 30, e.y - 50 - age * 60);
      ctx.fillStyle = e.target === player ? '#ff3b4a' : '#fff'; ctx.fillText(e.text, e.x + 30, e.y - 50 - age * 60);
    } else {
      const k = age / KNOCK, way = (1 - (1 - k) * (1 - k)) * 70;
      const { img, size } = sprites[e.kind];
      const scale = size / Math.max(img.width, img.height);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      ctx.save();
      ctx.translate(e.x + e.dx * way, e.y - 25 + e.dy * way);
      ctx.rotate((e.dx < 0 ? -1 : 1) * k * 0.6);
      if (e.face < 0) ctx.scale(-1, 1);
      ctx.drawImage(img, -img.width * scale / 2, -img.height * scale / 2, img.width * scale, img.height * scale);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
// команды и кристаллы
let teamMode = false, teams = new Map(), myTeam = 0, respawnAt = 0;
const ally = id => teamMode && teams.get(id) === myTeam;
const enemies = () => [...others].filter(([id]) => !ally(id)).map(([, p]) => p);
function onRespawn(m) {
  Object.assign(player, { x: m.x, y: m.y, dead: false, jump: null, moving: false });
  cooldown = 0;
  respawnAt = 0;
}
let beamAt = 0; // когда шахта начала светиться (0 — не светится)
function showGems(m) {
  if (!m.beam) beamAt = 0;
  else if (!beamAt) beamAt = clock();
  $('ourGems').textContent = m.score[myTeam];
  $('theirGems').textContent = m.score[1 - myTeam];
  const el = $('gemCount');
  el.classList.toggle('hidden', !m.count);
  setTick(m.count && phase === 'play' ? m.count[0] : null);
  if (!m.count) return;
  const ours = m.count[0] === myTeam;
  el.className = ours ? 'blue' : 'red';
  el.textContent = (ours ? 'Победа через ' : 'Поражение через ') + m.count[1];
}
function applyState(m) {
  seenAt = m.s;
  const seen = new Set();
  aliveCount = m.p.length;
  showAlive();
  for (const [id, x, y, face, moving, hp, max, power, gems, shield] of m.p) {
    if (id === myId) { Object.assign(player, { hp, max, power, gems, shield }); continue; }
    seen.add(id);
    let p = others.get(id);
    if (!p) others.set(id, p = { x, y, walk: 0, name: names.get(id), kind: kinds.get(id) });
    Object.assign(p, { tx: x, ty: y, face, moving: !!moving, hp, max, power, gems, shield, ally: ally(id) });
  }
  for (const id of others.keys()) if (!seen.has(id)) others.delete(id);
  jars = m.j;
  if (teamMode) showGems(m);
}
function spawnBullets(owner, x, y, a, kind) {
  for (const p of CL5.pellets(x, y, a, kind)) bullets.push(Object.assign(p, { owner }));
}
function addShot(m) {
  if (m.id === myId) return; // свой выстрел уже нарисован
  spawnBullets(m.id, m.x, m.y, m.a, kinds.get(m.id));
  const p = others.get(m.id);
  if (p && Math.abs(Math.cos(m.a)) > 0.15) p.face = Math.sign(Math.cos(m.a));
}
// прыжок Мико
let rings = []; // круги там, где он приземлился
function addJump(m) {
  if (m.id === myId) return; // свой прыжок уже идёт
  const p = others.get(m.id);
  if (!p) return;
  p.jump = { x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, t0: clock() };
  if (Math.abs(m.x1 - m.x0) > 5) p.face = Math.sign(m.x1 - m.x0);
}
const jumpPart = p => (clock() - p.jump.t0) / CL5.KINDS.miko.jump;
const lift = p => p.jump ? Math.sin(Math.PI * Math.min(1, jumpPart(p))) * 70 : 0;
function moveJump(p) {
  const q = Math.min(1, jumpPart(p)), j = p.jump;
  p.x = j.x0 + (j.x1 - j.x0) * q; p.y = j.y0 + (j.y1 - j.y0) * q;
  if (q < 1) return;
  p.tx = p.x; p.ty = p.y; p.jump = null;
  rings.push({ x: j.x1, y: j.y1, t0: clock() });
}
// в «Захвате кристаллов» ники союзников синие, противников — красные
function addFeed({ killer, victim, k, v }) {
  const li = document.createElement('li');
  const b = (text, id) => {
    const el = document.createElement('b');
    el.textContent = text;
    if (teamMode) el.className = ally(id) ? 'blue' : 'red';
    return el;
  };
  if (killer) li.append(b(killer, k), ' убил ', b(victim, v));
  else li.append(b(victim, v), ' вышел из боя');
  $('feed').append(li);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
  setTimeout(() => li.remove(), 6000);
}
function endBattle(m) {
  phase = 'over';
  $('respawn').classList.add('hidden');
  $('gemCount').classList.add('hidden');
  setTick(null);
  if (!teamMode) {
    if (!m.win) player.dead = true;
    else others.clear(); // победа — на карте никого не остаётся
  }
  bullets = [];
  addTrophies(m.delta); // сразу сохраняем, даже если игру закроют
  const gotTicket = teamMode ? m.result === 'win' : m.place <= CL5.BOX.winPlace;
  if (gotTicket) { tickets++; store.set('cl5_tickets', tickets); }
  releaseAll();
  // 1 место — победа, 2–5 — победный проигрыш, 6–10 — поражение
  const kind = teamMode ? m.result : m.place === 1 ? 'win' : m.place <= 5 ? 'good' : 'lose';
  const title = { win: 'Победа', good: 'Победный проигрыш', lose: 'Поражение' }[kind];
  $('banner').classList.add('hidden');
  overTimer = setTimeout(() => {
  $('banner').textContent = title;
  $('banner').className = kind;
  setSound(kind === 'lose' ? 'lost' : 'won'); // 2–5 место тоже радостный звук
  // надпись держится ровно столько, сколько звучит мелодия
  const jingle = sounds[track];
  const bannerMs = Math.round((jingle.duration || (track === 'won' ? 3.1 : 4.3)) * 1000);
  overTimer = setTimeout(() => {
    cancelAnimationFrame(frame);
    closeSocket();
    $('resultTitle').textContent = title.toUpperCase();
    $('result').classList.remove('win', 'good', 'lose');
    $('result').classList.add(kind);
    $('resultPlace').textContent = teamMode ? 'Кристаллы ' + m.score[0] + ' : ' + m.score[1] : m.place + ' место';
    $('resultDelta').textContent = (m.delta > 0 ? '+' : '') + m.delta;
    $('resultTicket').classList.toggle('hidden', !gotTicket);
    show('result');
    setSound(m.delta > 0 ? 'win_trophy' : 'lose_trophy');
  }, bannerMs);
  }, KNOCK * 1000 + 100); // пропал — и через 0,1 с итог
}
function sync(dt) {
  const k = Math.min(1, dt * 14);
  if (player.jump) moveJump(player);
  for (const p of others.values()) {
    if (p.jump) { moveJump(p); continue; }
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    if (p.moving) p.walk += dt * 10;
  }
  bullets = bullets.filter(b => CL5.fly(b, dt, q =>
    [[myId, player], ...others].some(([id, f]) => {
      if (id === b.owner || f.dead || f.jump || (teamMode && teams.get(id) === teams.get(b.owner)) || !CL5.hits(q, f.x, f.y)) return false;
      f.hitAt = clock();
      return true;
    })));
  sendTimer += dt;
  if (sendTimer >= 0.05 && phase === 'play' && !player.jump) {
    sendTimer = 0;
    send({ t: 'move', x: Math.round(player.x), y: Math.round(player.y), face: player.face, moving: player.moving });
  }
}

/* ---------- Управление: слева ходьба, справа стрельба ---------- */
const keys = new Set();
const move = { el: 'stick', id: null, ox: 0, oy: 0, x: 0, y: 0 };
const aim = { el: 'aim', id: null, ox: 0, oy: 0, x: 0, y: 0 };
const AIM = 0.45; // меньший сдвиг считается простым касанием

// автоатака: ближайший враг на расстоянии выстрела, даже в кустах; дальше — ближайший видимый
function target() {
  const k = CL5.KINDS[player.kind], reach = k.range + (k.splash || 0);
  let close = null, far = null, cd = reach, fd = T * 10; // fd — всё, что примерно на экране
  for (const p of enemies()) {
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d <= cd) { close = p; cd = d; }
    if (d < fd && !unseen(p)) { far = p; fd = d; }
  }
  return close || far;
}
function shoot(angle) {
  if (phase !== 'play' || cooldown > 0 || player.jump || player.dead) return;
  if (CL5.KINDS[player.kind].jump) return leap(angle);
  if (angle === undefined) {
    const t = target();
    angle = t ? Math.atan2(t.y - player.y, t.x - player.x) : player.face < 0 ? Math.PI : 0;
  }
  cooldown = CL5.KINDS[player.kind].cooldown;
  if (Math.abs(Math.cos(angle)) > 0.15) player.face = Math.sign(Math.cos(angle));
  send({ t: 'move', x: Math.round(player.x), y: Math.round(player.y), face: player.face, moving: player.moving });
  spawnBullets(myId, player.x, player.y, angle, player.kind);
  send({ t: 'shoot', a: angle, s: seenAt });
}
// куда прыгнет Мико: на врага, если он по этому направлению и достаём, иначе на всю дальность
function jumpSpot(angle) {
  const k = CL5.KINDS.miko;
  let dist = k.range, best = Infinity;
  if (angle === undefined) {
    const t = target();
    angle = t ? Math.atan2(t.y - player.y, t.x - player.x) : player.face < 0 ? Math.PI : 0;
    if (t) dist = Math.min(k.range, Math.hypot(t.x - player.x, t.y - player.y));
  } else for (const p of enemies()) {
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    const off = Math.atan2(p.y - player.y, p.x - player.x) - angle;
    if (d < best && d <= k.range + k.splash && !unseen(p) && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.35) {
      best = d; dist = Math.min(k.range, d);
    }
  }
  return { angle, ...CL5.jumpTarget(player.x, player.y, angle, dist) };
}
function leap(angle) {
  const to = jumpSpot(angle);
  cooldown = CL5.KINDS.miko.cooldown;
  if (Math.abs(Math.cos(to.angle)) > 0.15) player.face = Math.sign(Math.cos(to.angle));
  send({ t: 'move', x: Math.round(player.x), y: Math.round(player.y), face: player.face, moving: false });
  player.jump = { x0: player.x, y0: player.y, x1: to.x, y1: to.y, t0: clock() };
  send({ t: 'shoot', a: to.angle, s: seenAt, tx: to.x, ty: to.y });
}
// где точка экрана находится на карте
function camera() {
  const sw = vw / zoom, sh = vh / zoom;
  const cam = (p, screen, world) => world < screen ? (world - screen) / 2 : Math.max(0, Math.min(p - screen / 2, world - screen));
  return { x: cam(player.x, sw, W * T), y: cam(player.y, sh, H * T), w: sw, h: sh };
}

addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.code === 'Space') shoot();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); releaseAll(); });
function drag(s, e) {
  let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
  const d = Math.hypot(dx, dy), max = 50;
  if (d > max) { dx *= max / d; dy *= max / d; }
  s.x = dx / max; s.y = dy / max;
  $(s.el).firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
}
function release(s) {
  s.id = null; s.x = s.y = 0; s.dragged = false;
  if (s === move) $(s.el).classList.add('hidden'); // джойстик атаки остаётся на экране
  else $(s.el).classList.remove('active');
  $(s.el).firstElementChild.style.transform = '';
}
function releaseAll() { release(move); release(aim); }
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') {
    const c = camera();
    shoot(Math.atan2(c.y + e.clientY / zoom - player.y, c.x + e.clientX / zoom - player.x));
    return;
  }
  const s = e.clientX < vw / 2 ? move : aim;
  if (s.id !== null) return;
  s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  const el = $(s.el);
  if (s === move) {
    el.style.left = s.ox + 'px'; el.style.top = s.oy + 'px';
    el.classList.remove('hidden');
  } else {
    el.classList.add('active');
  }
});
canvas.addEventListener('pointermove', e => {
  for (const s of [move, aim]) if (e.pointerId === s.id) {
    drag(s, e);
    if (Math.hypot(s.x, s.y) > AIM) s.dragged = true;
  }
});
canvas.addEventListener('pointerup', e => {
  if (e.pointerId === move.id) release(move);
  if (e.pointerId === aim.id) {
    // потянул и отпустил — выстрел в ту сторону; вернул в центр — отмена;
    // просто коснулся — по ближайшему врагу
    if (Math.hypot(aim.x, aim.y) > AIM) shoot(Math.atan2(aim.y, aim.x));
    else if (!aim.dragged) shoot();
    release(aim);
  }
});
canvas.addEventListener('pointercancel', e => {
  for (const s of [move, aim]) if (e.pointerId === s.id) release(s);
});

function update(dt) {
  cooldown = Math.max(0, cooldown - dt);
  $('aim').classList.toggle('reload', cooldown > 0);
  $('respawn').classList.toggle('hidden', !(teamMode && player.dead && respawnAt && phase === 'play'));
  if (respawnAt) $('respawn').textContent = 'Возрождение через ' + Math.max(1, Math.ceil(respawnAt - clock()));
  if (phase !== 'play' || player.jump || player.dead) { player.moving = false; return; }
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  let dx = move.x + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  let dy = move.y + k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  player.moving = len > 0.12;
  if (!player.moving) return;
  const step = CL5.SPEED * dt;
  if (!blocked(player.x + dx * step, player.y)) player.x += dx * step;
  if (!blocked(player.x, player.y + dy * step)) player.y += dy * step;
  if (Math.abs(dx) > 0.15) player.face = Math.sign(dx);
  player.walk += dt * 10;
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
const THEMES = {
  grass: { floor: ['#276f46', '#2b784c'], edge: '#082719', bush: ['#145c2c', '#268c43', '#35a852', '#58c466'] },
  mine: { floor: ['#7d818a', '#868a93'], edge: '#22242a', bush: ['#3f1866', '#6f2fa8', '#8d45c8', '#ad68e3'] }
};
const theme = () => teamMode ? THEMES.mine : THEMES.grass;
function drawTile(c, x, y, time) {
  if (teamMode && (c === '#' || c === 'B')) { // тёмно-серые блоки шахты
    box(x + 1, y, T - 2, T, 8, '#23252b'); box(x + 1, y - 14, T - 2, T - 2, 8, '#4a4e57');
    if (c === '#') { box(x + 9, y - 6, 24, 17, 5, '#5b606a'); box(x + 30, y + 17, 25, 17, 5, '#3b3e46'); }
    else {
      ctx.strokeStyle = '#2e3138'; ctx.lineWidth = 6;
      ctx.strokeRect(x + 11, y - 5, T - 22, T - 22);
      ctx.beginPath(); ctx.moveTo(x + 11, y - 5); ctx.lineTo(x + T - 11, y + T - 27); ctx.stroke();
    }
  } else if (c === '#') {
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
const rnd = (x, y, i) => { const v = Math.sin(x * 127.1 + y * 311.7 + i * 74.7) * 43758.5; return v - Math.floor(v); };

function drawBushRow(y, x0, x1, time) {
  const UP = 12; // высота зарослей
  const tiles = [];
  const [dark, main, leaf, light] = theme().bush;
  for (let x = x0; x <= x1; x++) if (isBush(x, y)) tiles.push(x);
  // тёмное основание видно только у нижнего края
  for (const x of tiles) if (!isBush(x, y + 1)) {
    ctx.fillStyle = dark; ctx.fillRect(x * T, (y + 1) * T - UP - 1, T, UP);
    for (let i = 0; i < 4; i++) dot(x * T + 8 + i * 16, (y + 1) * T - 4, 9, dark);
  }
  // сплошная крона и неровные листья по краям
  for (const x of tiles) {
    const px = x * T, py = y * T - UP, color = main;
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
      ctx.fillStyle = i % 3 ? leaf : light;
      ctx.beginPath(); ctx.ellipse(lx, ly, 11, 6, rnd(x, y, i + 21) * 3, 0, 7); ctx.fill();
    }
}

// Враг в кустах не виден, пока ты далеко от него
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= CL5.REVEAL;
const unseen = p => !p.ally && !p.jump && inBush(p) && !near(p, player) && ![...others.values()].some(o => o.ally && near(p, o));

function drawPlayer(p, mine) {
  const hiding = !p.jump && inBush(p);
  if (!mine && unseen(p)) return;
  const { x, y } = p;
  ctx.globalAlpha = hiding ? 0.65 : 1;
  const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 5 : 0;
  ctx.strokeStyle = mine ? '#7dffb0' : p.ally ? '#4fb4ff' : '#ff5c5c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(x, y + 15, 29, 12, 0, 0, 7); ctx.stroke();
  const { img, size } = sprites[p.kind];
  const k = size / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  ctx.save();
  ctx.translate(x, y + 19 - bob - lift(p));
  ctx.scale(p.face, 1);
  if (p.moving) ctx.rotate(Math.sin(p.walk) * 0.06);
  if (p.hitAt && clock() - p.hitAt < 0.18) ctx.globalAlpha = 0.35;
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
  ctx.globalAlpha = 1;
  if (p.shield) { // щит после возрождения
    ctx.strokeStyle = '#bfe8ff'; ctx.fillStyle = '#7fd0ff33'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y - 24, 48, 0, 7); ctx.fill(); ctx.stroke();
  }
}
// Ник и здоровье рисуются после кустов, чтобы их не закрывало
function drawInfo(p, name, mine) {
  if (!mine && unseen(p)) return;
  const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 5 : 0;
  const y = p.y + 4 - SIZE - bob - lift(p);
  ctx.font = '900 16px system-ui,sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#04150d';
  ctx.strokeText(name, p.x, y - 8);
  ctx.fillStyle = mine ? '#fff' : p.ally ? '#a8dcff' : '#ffb3b3'; ctx.fillText(name, p.x, y - 8);
  box(p.x - 34, y - 2, 68, 16, 5, '#04150d');
  box(p.x - 32, y, Math.max(0, 64 * p.hp / p.max), 12, 4, mine ? '#35c46a' : p.ally ? '#2f8fe8' : '#e8484f');
  ctx.font = '900 12px system-ui,sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(p.hp, p.x, y + 10);
  if (p.power) {
    box(p.x + 36, y - 3, 22, 18, 6, '#ff5c93');
    ctx.fillStyle = '#fff'; ctx.fillText(p.power, p.x + 47, y + 10);
  }
  if (p.gems) {
    drawGem(p.x + 48, y + 4, 13);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#04150d'; ctx.lineWidth = 3; ctx.font = '900 14px system-ui,sans-serif';
    ctx.strokeText(p.gems, p.x + 48, y + 9); ctx.fillText(p.gems, p.x + 48, y + 9);
  }
  if (mine) box(p.x - 32, y + 17, 64 * (1 - cooldown / CL5.KINDS[player.kind].cooldown), 5, 2, '#ffd23f'); // перезарядка
}
// Слизь: вытянутый сгусток, летит как луч
function drawSlime(b, time) {
  ctx.save();
  ctx.translate(b.x, b.y - 18);
  ctx.rotate(Math.atan2(b.vy, b.vx));
  const w = Math.sin(time * 30) * 2;
  box(-44, -10 - w / 2, 56, 20 + w, 10, '#3d6b00');
  box(-41, -7 - w / 2, 50, 14 + w, 7, '#b6f23a');
  box(-20, -3, 24, 6, 3, '#f6ffd8');
  dot(-52, w * 2, 5, '#b6f23a'); dot(-63, -w * 2, 3, '#b6f23a');
  ctx.restore();
}
// Банка усиления
function drawJar(x, y, time) {
  const b = Math.sin(time * 4 + x) * 3;
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(x, y + 16, 22, 9, 0, 0, 7); ctx.stroke();
  box(x - 15, y - 17 + b, 30, 32, 9, '#04150d');
  box(x - 12, y - 14 + b, 24, 26, 7, '#d9f6ff');
  box(x - 12, y - 4 + b, 24, 16, 6, '#ff5c93');
  box(x - 11, y - 23 + b, 22, 9, 3, '#04150d');
  box(x - 9, y - 21 + b, 18, 5, 2, '#ffd23f');
  box(x - 7, y - 10 + b, 4, 16, 2, '#ffffffaa');
}
// Голубой кристалл и шахта, из которой они появляются
function drawGem(x, y, r) {
  const path = pts => { ctx.beginPath(); pts.forEach(([a, b], i) => ctx[i ? 'lineTo' : 'moveTo'](x + a * r, y + b * r)); ctx.closePath(); };
  path([[-0.55, -1], [0.55, -1], [1, -0.35], [0, 1.15], [-1, -0.35]]);
  ctx.fillStyle = '#27b4ff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#04150d'; ctx.stroke();
  path([[-0.55, -0.9], [0.55, -0.9], [0.4, -0.35], [-0.4, -0.35]]);
  ctx.fillStyle = '#b9ecff'; ctx.fill();
  path([[-0.4, -0.35], [0.4, -0.35], [0, 1]]);
  ctx.fillStyle = '#62d0ff'; ctx.fill();
}
function drawMine(time) {
  const x = W * T / 2, y = H * T / 2;
  const hex = r => { ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.cos(i * Math.PI / 3) * r, y + Math.sin(i * Math.PI / 3) * r * 0.7); ctx.closePath(); };
  hex(86); ctx.fillStyle = '#5b6b80'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#04150d'; ctx.stroke();
  hex(62); ctx.fillStyle = '#10233f'; ctx.fill(); ctx.stroke();
  hex(34 + Math.sin(time * 3) * 6); ctx.fillStyle = '#27b4ff88'; ctx.fill();
}
// фиолетовый луч из шахты перед тем, как она выдаст кристалл
function drawBeam(time) {
  if (!beamAt) return;
  const x = W * T / 2, y = H * T / 2;
  const grow = Math.min(1, (clock() - beamAt) / 0.3), pulse = 1 + Math.sin(time * 14) * 0.08;
  const top = y - T * 7 * grow;
  const column = (half, color) => {
    const g = ctx.createLinearGradient(0, top, 0, y);
    g.addColorStop(0, color + '00'); g.addColorStop(1, color + 'cc');
    ctx.fillStyle = g;
    ctx.fillRect(x - half * pulse, top, half * 2 * pulse, y - top);
    ctx.beginPath(); ctx.ellipse(x, y, half * pulse, half * pulse * 0.45, 0, 0, Math.PI); ctx.fill();
  };
  column(46, '#8a2be2');
  column(28, '#b84dff');
  column(10, '#f3d9ff');
}
// Конус прицела: каждый луч идёт, пока не упрётся в стену или ящик
function drawAim(a) {
  if (CL5.KINDS[player.kind].jump) { // дуга прыжка и круг приземления
    const to = jumpSpot(a);
    ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(player.x, player.y);
    ctx.quadraticCurveTo((player.x + to.x) / 2, (player.y + to.y) / 2 - 80, to.x, to.y); ctx.stroke();
    ctx.fillStyle = '#ffffff4d'; ctx.beginPath(); ctx.arc(to.x, to.y, CL5.KINDS.miko.splash, 0, 7); ctx.fill();
    return;
  }
  const range = CL5.KINDS[player.kind].range;
  const wide = player.kind === 'shelly' ? 0.28 : 0.08;
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  for (let i = 0; i <= 24; i++) {
    const dx = Math.cos(a - wide + wide * i / 12), dy = Math.sin(a - wide + wide * i / 12);
    let d = 0;
    while (d < range && !CL5.stopsShot(Math.floor((player.x + dx * (d + 4)) / T), Math.floor((player.y + dy * (d + 4)) / T))) d += 4;
    ctx.lineTo(player.x + dx * d, player.y + dy * d);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffffff4d'; ctx.fill();
  ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2; ctx.stroke();
}
function drawHeart(x, y) {
  ctx.beginPath();
  ctx.moveTo(x, y + 12);
  ctx.bezierCurveTo(x - 22, y - 3, x - 11, y - 20, x, y - 7);
  ctx.bezierCurveTo(x + 11, y - 20, x + 22, y - 3, x, y + 12);
  ctx.fillStyle = '#ff4f9a'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
}
function draw(time) {
  const { x: cx, y: cy, w: sw, h: sh } = camera();
  ctx.fillStyle = theme().edge; ctx.fillRect(0, 0, vw, vh);
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  const x0 = Math.max(0, Math.floor(cx / T) - 1), x1 = Math.min(W - 1, Math.ceil((cx + sw) / T));
  const y0 = Math.max(0, Math.floor(cy / T) - 1), y1 = Math.min(H - 1, Math.ceil((cy + sh) / T) + 1);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      ctx.fillStyle = theme().floor[(x + y) % 2 ? 0 : 1];
      ctx.fillRect(x * T, y * T, T + 1, T + 1);
    }
  if (teamMode) drawMine(time);
  const everyone = [...others.values()];
  if (!player.dead) everyone.push(player);
  everyone.sort((a, b) => a.y - b.y);
  // Ряды рисуются сверху вниз: то, что ниже бойца, перекрывает его
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) drawTile(MAP[y][x], x * T, y * T, time);
    drawBushRow(y, x0, x1, time);
    for (const [, x, jy] of jars) if (Math.floor(jy / T) === y) {
      if (teamMode) drawGem(x, jy + Math.sin(time * 4 + x) * 3, 17);
      else drawJar(x, jy, time);
    }
    for (const p of everyone)
      if (Math.floor(p.y / T) === y && !inBush(p) && !p.jump) drawPlayer(p, p === player);
  }
  for (const p of everyone) if (inBush(p) || p.jump) drawPlayer(p, p === player); // летящий — поверх всего
  rings = rings.filter(r => clock() - r.t0 < 0.3);
  for (const r of rings) {
    const q = (clock() - r.t0) / 0.3;
    ctx.globalAlpha = 1 - q; ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(r.x, r.y, 20 + CL5.KINDS.miko.splash * q, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (Math.hypot(aim.x, aim.y) > AIM && !player.dead) drawAim(Math.atan2(aim.y, aim.x));
  for (const b of bullets) {
    if (b.kind === 'shelly') { dot(b.x, b.y - 18, 7, '#7a3b00'); dot(b.x, b.y - 18, 5, '#ffd23f'); }
    else if (b.wait > 0) continue;
    else if (b.kind === 'robot') { dot(b.x, b.y - 18, 8, '#1b1140'); dot(b.x, b.y - 18, b.n === 2 ? 7 : 5.5, ['#37c96b', '#2f8cff', '#ff4d5e'][b.n]); }
    else if (b.kind === 'colette') drawHeart(b.x, b.y - 18);
    else drawSlime(b, time);
  }
  if (teamMode) drawBeam(time);
  for (const p of others.values()) drawInfo(p, p.name, false);
  if (!player.dead) drawInfo(player, nickname, true);
  drawEffects();
  ctx.restore();
}

/* ---------- Игровой цикл ---------- */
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
addEventListener('orientationchange', () => { keys.clear(); releaseAll(); });

$('play').onclick = () => { findMatch(); };
$('cancel').onclick = leaveBattle;
$('toMenu').onclick = () => { phase = 'menu'; openMenu(); };

/* ---------- Ползунок в бойцах (тест) ---------- */
const cardList = document.querySelector('.cards'), slider = $('slider'), thumb = slider.firstElementChild;
function syncSlider() {
  const all = cardList.scrollHeight, seen = cardList.clientHeight;
  if (!seen) return;
  const h = Math.max(36, slider.clientHeight * Math.min(1, seen / all));
  thumb.style.height = h + 'px';
  thumb.style.top = (slider.clientHeight - h) * (all > seen ? cardList.scrollTop / (all - seen) : 0) + 'px';
}
function dragSlider(e) {
  const r = slider.getBoundingClientRect(), h = thumb.offsetHeight;
  const q = Math.max(0, Math.min(1, (e.clientY - r.top - h / 2) / (r.height - h)));
  cardList.scrollTop = q * (cardList.scrollHeight - cardList.clientHeight);
}
slider.addEventListener('pointerdown', e => { slider.setPointerCapture(e.pointerId); dragSlider(e); });
slider.addEventListener('pointermove', e => { if (slider.hasPointerCapture(e.pointerId)) dragSlider(e); });
cardList.addEventListener('scroll', syncSlider);
new ResizeObserver(syncSlider).observe(cardList);
