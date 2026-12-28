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
  const half = quarter.map(r => r.join('') + [...r].reverse().join(''));
  const MAP = [...half, ...[...half].reverse()];
  const W = MAP[0].length, H = MAP.length, T = 64, R = 19;

  const tile = (x, y) => MAP[y]?.[x] ?? '#';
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
    squeak: { hp: 20, damage: 3, cooldown: 3, speed: 900, range: T * 5, hit: 36, spread: [0] }, // сгусток слизи
    // сердечко: урон растёт с расстоянием — вблизи 1, на краю дальности 4
    colette: { hp: 15, damage: 1, far: 4, cooldown: 1, speed: 750, range: T * 5, hit: 34, spread: [0] },
    // Мико не стреляет, а прыгает: jump — сколько секунд летит, splash — кого задевает при приземлении
    miko: { hp: 17, damage: 2, cooldown: 1.2, range: T * 3, jump: 0.5, splash: 64, spread: [] }
  };
  const pellets = (x, y, a, kind) => {
    const k = KINDS[kind];
    return k.spread.map(s => ({ x, y, vx: Math.cos(a + s), vy: Math.sin(a + s), left: k.range, speed: k.speed, hit: k.hit, kind }));
  };
  // урон пули в момент попадания (для сердечка зависит от пролетённого пути)
  const damage = p => {
    const k = KINDS[p.kind];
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
    let dist = Math.min(p.speed * dt, p.left);
    while (dist > 0) {
      const s = Math.min(10, dist);
      p.x += p.vx * s; p.y += p.vy * s; p.left -= s; dist -= s;
      if (stopsShot(Math.floor(p.x / T), Math.floor(p.y / T)) || onStep(p)) return false;
    }
    return p.left > 0;
  }

  const api = {
    MAP, W, H, T, R, solid, stopsShot, isBush, inBush, blocked, KINDS, pellets, fly, hits, damage, jumpTarget,
    SPEED: 170,
    CALM: 4, HEAL: 0.8, // после 4 с без боя: +1 HP каждые 0,8 с
    REVEAL: T * 2.5,
    PLAYERS: 10,
    MAX_TROPHIES: 500,
    // дорога наград: за сколько трофеев что дают
    // монеты: 10–100 по одному, потом каждые 20, а с 300 — каждые 50
    // кристаллы: только на отметках из списка, 1–3 штуки по заранее заданному порядку
    ROAD: [[10, 100], [20, 120], [30, 0], [40, 150], [50, 150], [60, 175], [70, 175], [80, 80], [90, 80], [100, 300],
      [120, 150], [140, 150], [160, 150], [180, 150], [200, 300], [220, 150], [240, 150], [260, 150], [280, 150],
      [300, 300], [350, 150], [400, 300], [450, 150], [500, 1000]]
      .filter(([at]) => ![40, 60, 80, 100, 140, 200, 240, 260, 280, 340, 400, 460].includes(at))
      .map(([at, coins]) => at === 30 ? { at, fighter: 'squeak' } : { at, coins })
      .concat([40, 60, 80, 100, 140, 200, 240, 260, 280, 340, 400, 460]
        .map((at, i) => ({ at, gems: [1, 2, 3, 2, 1, 3][i % 6] })))
      .sort((a, b) => a.at - b.at),
    // магазин: акции заканчиваются 1 января 2027 в 07:30 по Омску (01:30 UTC)
    SHOP: [
      { id: 'colette', fighter: 'colette', price: 120, until: Date.UTC(2027, 0, 1, 1, 30) },
      { id: 'coins140', coins: 140, price: 7, until: Date.UTC(2027, 0, 1, 1, 30) },
      // 29 декабря 2026 в 09:00 по Омску (03:00 UTC)
      { id: 'box1', box: true, price: 10, until: Date.UTC(2026, 11, 29, 3, 0) }
    ],
    // ящик: стоит 5 билетов, внутри что-то одно; билет дают за 1–3 место
    BOX: { price: 5, winPlace: 3, colette: 0.02, miko: 0.1, gemsShare: 0.35, coins: [5, 200], gems: [1, 4] },
    PLACE_TROPHIES: { 1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 0, 7: -2, 8: -4, 9: -6, 10: -8 },
    // 10 мест появления (клетки)
    SPAWNS: [[9, 8], [50, 31], [50, 8], [9, 31], [29, 2], [30, 37], [7, 20], [52, 19], [26, 11], [33, 28]]
  };
  if (typeof module === 'object') module.exports = api;
  else root.CL5 = api;
})(this);
