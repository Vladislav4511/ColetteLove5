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
    shelly: { hp: 15, damage: 2, cooldown: 0.8, speed: 700, range: T * 5, hit: 30, spread: [-0.26, -0.13, 0, 0.13, 0.26] },
    squeak: { hp: 20, damage: 3, cooldown: 1.2, speed: 900, range: T * 5, hit: 36, spread: [0] } // сгусток слизи
  };
  const pellets = (x, y, a, kind) => {
    const k = KINDS[kind];
    return k.spread.map(s => ({ x, y, vx: Math.cos(a + s), vy: Math.sin(a + s), left: k.range, speed: k.speed, hit: k.hit, kind }));
  };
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
    MAP, W, H, T, R, solid, stopsShot, isBush, inBush, blocked, KINDS, pellets, fly, hits,
    SPEED: 170,
    CALM: 3, HEAL: 0.8, // после 3 с без боя: +1 HP каждые 0,8 с
    REVEAL: T * 2.5,
    PLAYERS: 10,
    MAX_TROPHIES: 50,
    // дорога наград: за сколько трофеев что дают
    ROAD: [{ at: 10, coins: 100 }, { at: 20, coins: 120 }, { at: 30, fighter: 'squeak' }, { at: 40, coins: 150 }, { at: 50, coins: 150 }],
    PLACE_TROPHIES: { 1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 0, 7: -2, 8: -4, 9: -6, 10: -8 },
    // 10 мест появления (клетки)
    SPAWNS: [[9, 8], [50, 31], [50, 8], [9, 31], [29, 2], [30, 37], [7, 20], [52, 19], [26, 11], [33, 28]]
  };
  if (typeof module === 'object') module.exports = api;
  else root.CL5 = api;
})(this);
