// Общее для игры и сервера: карта, правила боя и трофеи
(function (root) {
  'use strict';
  /* # стена, B ящик, w вода, g куст, . трава
     Четверть карты задаётся прямоугольниками [что, x, y, ширина, высота] и отражается зеркально */
  const QW = 30, QH = 20;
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
  const mirror = q => {
    const half = q.map(r => r.join('') + [...r].reverse().join(''));
    return [...half, ...[...half].reverse()];
  };
  // карта «Захвата кристаллов»: команды снизу и сверху, шахта в середине
  const gemQuarter = Array.from({ length: 17 }, (_, y) =>
    Array.from({ length: 14 }, (_, x) => x === 0 || y === 0 ? '#' : '.'));
  for (const [c, x, y, w, h] of [['g',1,1,3,2], ['#',4,4,3,1], ['g',7,5,3,3], ['B',11,6,2,2],
    ['#',5,9,3,1], ['g',9,10,3,2], ['g',1,12,3,5], ['#',6,13,1,3], ['B',10,14,1,2]])
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) gemQuarter[j][i] = c;
  const MAPS = { showdown: mirror(quarter), gems: mirror(gemQuarter) };
  let map = MAPS.showdown; // карта боя, который сейчас считается или рисуется
  const T = 64, R = 19;

  const tile = (x, y) => map[y]?.[x] ?? '#';
  const solid = (x, y) => '#Bw'.includes(tile(x, y));          // мешает ходить
  const stopsShot = (x, y) => '#B'.includes(tile(x, y));       // мешает стрелять (над водой пули летят)
  const isBush = (x, y) => tile(x, y) === 'g';
  const inBush = p => isBush(Math.floor(p.x / T), Math.floor(p.y / T));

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

  // Бойцы: здоровье, урон, перезарядка и вид выстрела
  const KINDS = {
    shelly: { hp: 15, damage: 2, cooldown: 1, speed: 700, range: T * 5, hit: 30, spread: [-0.26, -0.13, 0, 0.13, 0.26] },
    squeak: { hp: 20, damage: 3, cooldown: 2.3, speed: 900, range: T * 5, hit: 36, spread: [0] }, // сгусток слизи
    // сердечко: урон растёт с расстоянием — вблизи 1, на краю дальности 4
    colette: { hp: 15, damage: 1, far: 4, cooldown: 1, speed: 750, range: T * 5, hit: 34, spread: [0] },
    // Робот: очередь из трёх шариков, третий бьёт сильнее; gap — пауза между ними
    robot: { hp: 12, damage: 1, last: 2, burst: 3, gap: 0.11, cooldown: 1, speed: 750, range: T * 5, hit: 30, spread: [0] },
    // Мико не стреляет, а прыгает: jump — сколько секунд летит, splash — кого задевает при приземлении
    miko: { hp: 17, damage: 2, cooldown: 1.2, range: T * 3, jump: 0.5, splash: 64, spread: [] }
  };
  const pellets = (x, y, a, kind) => {
    const k = KINDS[kind];
    if (k.burst) return Array.from({ length: k.burst }, (_, i) => ({ x, y, vx: Math.cos(a), vy: Math.sin(a), left: k.range,
      speed: k.speed, hit: k.hit, kind, n: i, wait: i * k.gap, dmg: i === k.burst - 1 ? k.last : k.damage }));
    return k.spread.map(s => ({ x, y, vx: Math.cos(a + s), vy: Math.sin(a + s), left: k.range, speed: k.speed, hit: k.hit, kind }));
  };
  // урон пули в момент попадания (для сердечка зависит от пролетённого пути)
  const damage = p => {
    const k = KINDS[p.kind];
    if (p.dmg) return p.dmg;
    return k.far ? k.damage + Math.round((k.far - k.damage) * Math.max(0, Math.min(1, 1 - p.left / k.range))) : k.damage;
  };
  // куда приземлится прыжок: самое дальнее свободное место по направлению, не дальше dist
  function jumpTarget(x, y, a, dist) {
    for (let d = dist; d > 0; d -= 8) {
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d;
      if (!blocked(tx, ty)) return { x: tx, y: ty };
    }
    return { x, y };
  }
  // задела ли пуля бойца: тело выше, чем шире, поэтому зона вытянута вверх
  const hits = (p, x, y) => Math.hypot(p.x - x, (p.y - (y - 8)) * 0.7) < p.hit;
  // двигает пулю; false — пуля кончилась. onStep может вернуть true (попала в бойца)
  function fly(p, dt, onStep) {
    if (p.wait > 0) { p.wait -= dt; return true; } // шарик очереди ещё не вылетел
    let dist = Math.min(p.speed * dt, p.left);
    while (dist > 0) {
      const s = Math.min(10, dist);
      p.x += p.vx * s; p.y += p.vy * s; p.left -= s; dist -= s;
      if (stopsShot(Math.floor(p.x / T), Math.floor(p.y / T)) || onStep(p)) return false;
    }
    return p.left > 0;
  }

  // 00:00 по Омску (UTC+6); месяц — обычный, с 1
  const omsk = (y, m, d, h = 0, min = 0) => Date.UTC(y, m - 1, d, h - 6, min);

  const api = {
    get MAP() { return map; }, get W() { return map[0].length; }, get H() { return map.length; },
    use(mode) { map = MAPS[mode] || MAPS.showdown; },
    T, R, solid, stopsShot, isBush, inBush, blocked, KINDS, pellets, fly, hits, damage, jumpTarget,
    SPEED: 170,
    CALM: 4, HEAL: 0.8, // после 4 с без боя: +1 HP каждые 0,8 с
    REVEAL: T * 2.5,
    PLAYERS: 10,
    // Захват кристаллов: 3 на 3, открывается на 50 трофеях
    GEMS: {
      players: 6, unlock: 50, goal: 10, countdown: 15, every: 7, beam: 2, respawn: 3, shield: 3,
      win: 8, lose: -6,
      spawns: [[[10, 31], [13, 31], [17, 31]], [[10, 2], [13, 2], [17, 2]]] // снизу и сверху
    },
    MAX_TROPHIES: 2000,
    // дорога наград: за сколько трофеев что дают
    // монеты: 10–100 по одному, потом каждые 20, а с 300 — каждые 50
    // кристаллы: только на отметках из списка, 1–3 штуки по заранее заданному порядку
    ROAD: [[10, 100], [20, 120], [30, 80], [40, 150], [50, 150], [60, 175], [70, 175], [80, 80], [90, 80], [100, 300],
      [120, 150], [140, 150], [160, 150], [180, 150], [200, 300], [220, 150], [240, 150], [260, 150], [280, 150],
      [300, 300], [360, 150], [380, 150], [420, 150], [440, 150], [480, 150], [500, 1000], // с 340 — каждые 20
      [550, 150], [650, 150], [700, 150], [750, 150], [800, 150], [950, 150]]
      .filter(([at]) => ![40, 60, 80, 100, 140, 200, 240, 260, 280, 340, 400, 460].includes(at))
      .map(([at, coins]) => ({ at, coins }))
      .concat([40, 60, 80, 100, 140, 200, 240, 260, 280, 340, 400, 460]
        .map((at, i) => ({ at, gems: [1, 2, 3, 2, 1, 3][i % 6] }))
        // на отметке 100 вместо кристаллов — Сквик
        .map(r => r.at === 100 ? { at: 100, fighter: 'squeak' } : r))
      // после 500 кристаллы только здесь, всего 10
      .concat([[600, 2], [850, 4], [900, 1]].map(([at, gems]) => ({ at, gems })))
      .concat({ at: 1000, fighter: 'robot' }) // тест: Робот вместо 10 кристаллов
      // тест: 1000–2000 каждые 100 по 150 монет, кристаллы на 1200 и 1800
      .concat(Array.from({ length: 10 }, (_, i) => 1100 + i * 100)
        .map(at => at === 1200 || at === 1800 ? { at, gems: 3 } : { at, coins: 150 }))
      .sort((a, b) => a.at - b.at),
    // магазин: все акции начинаются и заканчиваются в 00:00 по Омску
    SHOP: [
      // тест: сюда добавляются новые акции, они видны сразу
      { id: 't1', box: 1, price: 0, from: omsk(2027, 1, 20, 15), until: omsk(2027, 1, 24) },
      { id: 't2', fighter: 'miko', price: 50, from: omsk(2027, 1, 20, 15), until: omsk(2027, 1, 22) },
      { id: 't3', coins: 100, price: 0, from: omsk(2027, 1, 20, 16), until: omsk(2027, 1, 24) },
      { id: 't4', gems: 5, price: 10000, pay: 'coins', from: omsk(2027, 1, 22), until: omsk(2027, 1, 30) },
      { id: 't5', box: 10, price: 100, from: omsk(2027, 1, 20, 15), until: omsk(2027, 1, 25) },
      { id: 't6', fighter: 'colette', price: 150, from: omsk(2027, 1, 23), until: omsk(2027, 1, 24) },
      { id: 't7', box: 3, price: 30, from: omsk(2027, 1, 27), until: omsk(2027, 2, 1) },
      { id: 't8', gems: 15, price: 0, from: omsk(2027, 1, 28), until: omsk(2027, 1, 28, 15) },
      { id: 't9', fighter: 'miko', coins: 50, price: 0, from: omsk(2027, 1, 29), until: omsk(2027, 1, 29, 0, 5) }
    ],
    // ящик: стоит 5 билетов, внутри что-то одно; билет дают за 1–3 место
    BOX: { price: 5, winPlace: 3, colette: 0.05, miko: 0.3, gemsShare: 0.35, coins: [5, 200], gems: [1, 4] },
    PLACE_TROPHIES: { 1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 0, 7: -2, 8: -4, 9: -6, 10: -8 },
    // 10 мест появления (клетки)
    SPAWNS: [[9, 8], [50, 31], [50, 8], [9, 31], [29, 2], [30, 37], [7, 20], [52, 19], [26, 11], [33, 28]]
  };
  if (typeof module === 'object') module.exports = api;
  else root.CL5 = api;
})(this);
