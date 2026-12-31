// Подбор игроков и бой «Столкновение». Всё важное (урон, смерти, места) считает сервер.
const G = require('./shared.js');
const { T, PLAYERS } = G;

const LOBBY_MS = +process.env.LOBBY_MS || 15000;
const INTRO_MS = 5000; // 2 с загрузка + 3 с показ участников
const BOT_NAMES = ['Саша', 'Дима', 'Катя', 'Максим', 'Аня', 'Егор', 'Лиза', 'Артём', 'Соня', 'Миша', 'Кирилл', 'Юля'];
const rooms = new Set();
let nextId = 1;

const cell = v => Math.floor(v / T);
const mid = c => c * T + T / 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);

// кем играют боты
const botKind = () => ['shelly', 'shelly', 'squeak', 'robot', 'miko', 'colette'][Math.random() * 6 | 0];

function fighter(name, client, kind = 'shelly') {
  const hp = G.KINDS[kind].hp;
  return { id: nextId++, name, client, kind, bot: !client, x: 0, y: 0, face: 1, moving: false,
    hp, max: hp, power: 0, alive: true, cool: 0, calm: 0, heal: 0, budget: 100, think: 0, path: [], goal: null };
}

class Room {
  constructor() {
    this.mode = 'showdown';
    this.size = PLAYERS;
    this.state = 'lobby';
    this.fighters = [];
    this.bullets = [];
    this.jars = [];
    this.endsAt = Date.now() + LOBBY_MS;
    this.time = 0;
    this.history = []; // где кто стоял за последнюю секунду
    rooms.add(this);
  }
  ally() { return false; } // в «Столкновении» каждый сам за себя
  humans() { return this.fighters.filter(f => f.client); }
  alive() { return this.fighters.filter(f => f.alive); }
  broadcast(msg) { for (const f of this.humans()) if (f.client.fighter === f) f.client.send(msg); }
  lobbyInfo() {
    this.broadcast({ t: 'lobby', n: this.fighters.length, max: this.size, left: Math.max(0, Math.ceil((this.endsAt - Date.now()) / 1000)) });
  }

  // все набраны: расставляем и показываем участников
  intro() {
    this.state = 'intro';
    this.endsAt = Date.now() + INTRO_MS;
    const names = shuffle(BOT_NAMES);
    while (this.fighters.length < PLAYERS) this.fighters.push(fighter('Бот ' + names.pop(), null, botKind()));
    shuffle(G.SPAWNS).forEach(([x, y], i) => {
      const f = this.fighters[i];
      f.x = mid(x); f.y = mid(y);
      f.cool = f.bot ? 2 + Math.random() : 0; // боты не стреляют сразу
    });
    const list = this.fighters.map(f => ({ id: f.id, name: f.name, kind: f.kind }));
    for (const f of this.humans()) f.client.send({ t: 'intro', id: f.id, fighters: list });
  }
  start() {
    this.state = 'play';
    for (const f of this.humans()) f.client.send({ t: 'start', x: f.x, y: f.y });
  }

  // позиция бойца в прошлом: такой её видел стрелявший
  posAt(f, time) {
    for (let i = this.history.length - 1; i >= 0; i--)
      if (this.history[i].time <= time) return this.history[i].pos.get(f.id) || f;
    return f;
  }

  shoot(f, a, seen, to) {
    if (!f.alive || f.jump || f.cool > (f.bot ? 0 : 0.6) || !Number.isFinite(a)) return;
    f.calm = f.heal = 0; // атаковал — лечение сбивается
    // игроку складываем перезарядку: из-за рывков сети выстрелы не должны пропадать
    f.cool = f.bot ? G.KINDS[f.kind].cooldown + 0.5 + Math.random() * 0.9 : f.cool + G.KINDS[f.kind].cooldown;
    if (Math.abs(Math.cos(a)) > 0.15) f.face = Math.sign(Math.cos(a));
    // задержка сети: проверяем попадание там, где враг был на экране стрелка
    const lag = !f.bot && Number.isFinite(seen) ? Math.max(0, Math.min(0.5, this.time - seen + 0.07)) : 0;
    const k = G.KINDS[f.kind];
    if (k.jump) { // прыжок: место приземления от игрока проверяем
      const ok = to && Number.isFinite(to.x) && Number.isFinite(to.y) && dist(f, to) <= k.range + 60 && !G.blocked(to.x, to.y);
      const end = ok ? to : G.jumpTarget(f.x, f.y, a, k.range);
      f.jump = { x0: f.x, y0: f.y, x1: end.x, y1: end.y, t: 0, lag };
      this.broadcast({ t: 'jump', id: f.id, x0: Math.round(f.x), y0: Math.round(f.y), x1: Math.round(end.x), y1: Math.round(end.y) });
      return;
    }
    const shot = { owner: f, lag, hit: new Set() }; // один выстрел бьёт каждого не больше раза
    for (const p of G.pellets(f.x, f.y, a, f.kind)) this.bullets.push(Object.assign(p, { shot: k.burst ? { ...shot, hit: new Set() } : shot })); // шарики бьют по отдельности
    this.broadcast({ t: 'shot', id: f.id, x: Math.round(f.x), y: Math.round(f.y), a });
  }

  hurt(v, d, owner) {
    v.hp -= d;
    v.calm = v.heal = 0; // получил урон — тоже
    this.broadcast({ t: 'hit', id: v.id, d });
    if (v.hp <= 0) this.kill(v, owner);
  }
  // приземление: урон всем рядом, кто сам не в воздухе
  land(f) {
    const { x1, y1, lag } = f.jump, k = G.KINDS[f.kind];
    f.jump = null;
    f.x = x1; f.y = y1;
    for (const v of this.alive()) {
      if (v === f || v.jump || this.ally(v, f)) continue;
      if (dist(lag ? this.posAt(v, this.time - lag) : v, f) <= k.splash) this.hurt(v, k.damage + f.power, f);
    }
  }

  kill(victim, killer) {
    if (!victim.alive) return;
    victim.alive = false;
    const place = this.alive().length + 1;
    this.jars.push({ id: nextId++, x: victim.x, y: victim.y });
    this.broadcast({ t: 'die', id: victim.id, by: killer ? killer.id : null, x: Math.round(victim.x), y: Math.round(victim.y) });
    this.broadcast({ t: 'feed', killer: killer ? killer.name : null, victim: victim.name, k: killer ? killer.id : null, v: victim.id });
    if (victim.client && victim.client.fighter === victim) this.finishFor(victim, place);
  }
  finishFor(f, place) {
    f.client.send({ t: 'end', win: place === 1, place, delta: G.PLACE_TROPHIES[place] });
    f.client.fighter = f.client.room = null;
  }
  checkEnd() {
    const alive = this.alive();
    if (alive.length === 1 && alive[0].client) this.finishFor(alive[0], 1);
    if (alive.length <= 1 || !alive.some(f => f.client)) rooms.delete(this);
  }

  // игрок вышел или пропала связь
  leave(f) {
    if (this.state === 'lobby') {
      this.fighters = this.fighters.filter(o => o !== f);
      if (!this.fighters.length) rooms.delete(this);
      else this.lobbyInfo();
    } else if (this.state === 'intro') { // вышел до начала боя — его заменяет бот
      f.client = null; f.bot = true;
      if (!this.humans().length) rooms.delete(this);
    } else if (f.alive) {
      G.use(this.mode);
      f.client = null; f.bot = true;
      this.kill(f, null);
      this.checkEnd();
    }
  }

  tick(dt) {
    this.time += dt;
    this.history.push({ time: this.time, pos: new Map(this.alive().map(f => [f.id, { x: f.x, y: f.y }])) });
    while (this.history[0].time < this.time - 1) this.history.shift();
    for (const f of this.alive()) {
      f.cool = Math.max(0, f.cool - dt);
      f.budget = Math.min(260, f.budget + G.SPEED * 1.25 * dt);
      if (!f.alive) continue;
      if (f.jump) {
        const j = f.jump;
        j.t += dt;
        const q = Math.min(1, j.t / G.KINDS[f.kind].jump);
        f.x = j.x0 + (j.x1 - j.x0) * q; f.y = j.y0 + (j.y1 - j.y0) * q; f.moving = false;
        if (q >= 1) this.land(f);
      } else if (f.bot) this.think(f, dt);
      f.calm += dt;
      if (f.calm >= G.CALM && f.hp < f.max) {
        f.heal += dt;
        if (f.heal >= G.HEAL - 1e-6) { f.heal -= G.HEAL; f.hp++; }
      } else f.heal = 0;
    }
    this.bullets = this.bullets.filter(b => G.fly(b, dt, p => {
      const v = this.fighters.find(f => {
        if (!f.alive || f.jump || f === b.shot.owner || this.ally(f, b.shot.owner)) return false; // в полёте пули проходят насквозь
        const at = b.shot.lag ? this.posAt(f, this.time - b.shot.lag) : f;
        return G.hits(p, at.x, at.y);
      });
      if (!v) return false;
      if (!b.shot.hit.has(v)) {
        b.shot.hit.add(v);
        this.hurt(v, G.damage(p) + b.shot.owner.power, b.shot.owner); // банки усиливают каждое попадание
      }
      return true;
    }));
    this.pickup();
    this.update(dt);
    this.checkEnd();
    const p = this.alive().map(f => [f.id, Math.round(f.x), Math.round(f.y), f.face, f.moving ? 1 : 0, f.hp, f.max, f.power,
      f.gems || 0, f.shield > 0 ? 1 : 0]);
    this.broadcast({ t: 'state', s: Math.round(this.time * 1000) / 1000, p,
      j: this.jars.map(j => [j.id, Math.round(j.x), Math.round(j.y)]), ...this.extra() });
  }
  // банка усиления: +1 к здоровью и урону
  pickup() {
    for (const f of this.alive()) {
      if (f.jump) continue;
      const i = this.jars.findIndex(j => dist(j, f) < 42);
      if (i >= 0) { this.jars.splice(i, 1); f.power++; f.max++; f.hp++; }
    }
  }
  update() {}
  extra() { return {}; }

  /* ---------- Боты ---------- */
  sees(a, b) {
    const d = dist(a, b);
    return d < T * 8 && (!G.inBush(b) || d < G.REVEAL);
  }
  clearShot(a, b) {
    const d = dist(a, b);
    for (let s = 0; s < d; s += 20)
      if (G.stopsShot(cell(a.x + (b.x - a.x) * s / d), cell(a.y + (b.y - a.y) * s / d))) return false;
    return true;
  }
  botFire(f, enemy) {
    const k = G.KINDS[f.kind];
    if (enemy && f.cool <= 0 && k.jump && dist(f, enemy) < k.range + 30) { // Мико прыгает и через стены
      const a = Math.atan2(enemy.y - f.y, enemy.x - f.x) + (Math.random() - 0.5) * 0.25;
      this.shoot(f, a, undefined, G.jumpTarget(f.x, f.y, a, Math.min(dist(f, enemy), k.range)));
    } else if (enemy && f.cool <= 0 && !k.jump && dist(f, enemy) < k.range * 0.85 && this.clearShot(f, enemy))
      this.shoot(f, Math.atan2(enemy.y - f.y, enemy.x - f.x) + (Math.random() - 0.5) * 0.4);
  }
  think(f, dt) {
    const enemies = this.alive().filter(o => o !== f);
    const near = list => list.slice().sort((a, b) => dist(a, f) - dist(b, f))[0];
    const enemy = near(enemies.filter(o => this.sees(f, o)));
    this.botFire(f, enemy);

    f.think -= dt;
    if (f.think <= 0) {
      f.think = 0.4 + Math.random() * 0.2;
      const jar = near(this.jars.filter(j => dist(j, f) < T * 8));
      let goal = null;
      if (enemy && dist(f, enemy) > G.KINDS[f.kind].range * 0.6) goal = enemy;
      else if (!enemy && jar) goal = jar;
      else if (!enemy && this.time > 25) goal = near(enemies); // поздно в бою боты идут искать всех
      else if (enemy) goal = { x: f.x + (Math.random() - 0.5) * T * 4, y: f.y + (Math.random() - 0.5) * T * 4 };
      if (goal) f.goal = null;
      else {
        if (!f.goal || dist(f, f.goal) < T) f.goal = { x: mid(2 + Math.random() * (G.W - 4) | 0), y: mid(2 + Math.random() * (G.H - 4) | 0) };
        goal = f.goal;
      }
      f.path = findPath(f, goal);
      if (!f.path.length) f.goal = null;
    }
    this.walk(f, dt);
  }
  walk(f, dt) {
    const next = f.path[0];
    f.moving = !!next;
    if (!next) return;
    const dx = next.x - f.x, dy = next.y - f.y, d = Math.hypot(dx, dy), step = 135 * dt;
    if (d <= step) { f.x = next.x; f.y = next.y; f.path.shift(); return; }
    const x = f.x + dx / d * step, y = f.y + dy / d * step;
    if (!G.blocked(x, f.y)) f.x = x;
    if (!G.blocked(f.x, y)) f.y = y;
    if (Math.abs(dx) > 8) f.face = Math.sign(dx);
  }
}

/* ---------- Захват кристаллов: 3 на 3 ---------- */
class GemRoom extends Room {
  constructor() {
    super();
    this.mode = 'gems';
    this.size = G.GEMS.players;
    this.spawnAt = 4;      // когда шахта выдаст следующий кристалл
    this.count = null;     // отсчёт до победы: { team, left }
    this.over = false;
  }
  ally(a, b) { return a.team === b.team; }
  mine() { return { x: G.W * T / 2, y: G.H * T / 2 }; }
  score(team) { return this.fighters.reduce((s, f) => s + (f.team === team && f.alive ? f.gems : 0), 0); }

  intro() {
    G.use(this.mode);
    this.state = 'intro';
    this.endsAt = Date.now() + INTRO_MS;
    const names = shuffle(BOT_NAMES);
    while (this.fighters.length < this.size) this.fighters.push(fighter('Бот ' + names.pop(), null, botKind()));
    this.fighters.forEach((f, i) => {
      f.team = i % 2;
      f.spot = G.GEMS.spawns[f.team][i / 2 | 0];
      f.gems = 0;
      this.place(f);
      f.cool = f.bot ? 1 + Math.random() : 0;
    });
    const list = this.fighters.map(f => ({ id: f.id, name: f.name, kind: f.kind, team: f.team }));
    for (const f of this.humans()) f.client.send({ t: 'intro', mode: this.mode, id: f.id, fighters: list });
  }
  place(f) {
    f.x = mid(f.spot[0]); f.y = mid(f.spot[1]);
    f.alive = true; f.hp = f.max; f.jump = null; f.path = []; f.goal = null;
    f.calm = f.heal = 0; f.shield = G.GEMS.shield; f.budget = 100;
  }
  shoot(f, a, seen, to) {
    if (f.alive && !f.jump && f.cool <= (f.bot ? 0 : 0.6)) f.shield = 0; // выстрелил — щит пропал
    super.shoot(f, a, seen, to);
  }
  hurt(v, d, owner) {
    if (v.shield > 0) return this.broadcast({ t: 'hit', id: v.id, d: 0 }); // щит: видно «-0»
    super.hurt(v, d, owner);
  }

  // убитый рассыпает все кристаллы и через несколько секунд возвращается
  kill(victim, killer) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.jump = null;
    for (let i = 0; i < victim.gems; i++) this.drop(victim, 70);
    victim.gems = 0;
    victim.wait = G.GEMS.respawn;
    this.broadcast({ t: 'die', id: victim.id, by: killer ? killer.id : null, x: Math.round(victim.x), y: Math.round(victim.y) });
    this.broadcast({ t: 'feed', killer: killer ? killer.name : null, victim: victim.name, k: killer ? killer.id : null, v: victim.id });
  }
  drop(from, spread) {
    let x = from.x, y = from.y;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * spread;
      const nx = from.x + Math.cos(a) * d, ny = from.y + Math.sin(a) * d;
      if (!G.blocked(nx, ny)) { x = nx; y = ny; break; }
    }
    this.jars.push({ id: nextId++, x, y }); // на карте кристаллы лежат там же, где в «Столкновении» банки
  }

  pickup() { // вместо банок на карте лежат кристаллы
    for (const f of this.alive()) {
      if (f.jump) continue;
      for (let i = this.jars.length - 1; i >= 0; i--)
        if (dist(this.jars[i], f) < 42) { this.jars.splice(i, 1); f.gems++; }
    }
  }
  tick(dt) {
    if (this.over) return;
    super.tick(dt);
  }
  update(dt) {
    for (const f of this.fighters) {
      if (f.alive) {
        f.shield = Math.max(0, f.shield - dt);
      } else if ((f.wait -= dt) <= 0) {
        this.place(f);
        if (f.client) f.client.send({ t: 'respawn', x: f.x, y: f.y });
      }
    }
    this.spawnAt -= dt;
    if (this.spawnAt <= 0) { this.spawnAt += G.GEMS.every; this.drop(this.mine(), 90); }
    // отсчёт идёт у команды, у которой не меньше 10 и больше, чем у соперника
    const a = this.score(0), b = this.score(1);
    const lead = a >= G.GEMS.goal && a > b ? 0 : b >= G.GEMS.goal && b > a ? 1 : null;
    if (lead === null) this.count = null;
    else if (!this.count || this.count.team !== lead) this.count = { team: lead, left: G.GEMS.countdown };
    else this.count.left -= dt;
  }
  extra() {
    return { beam: this.spawnAt <= G.GEMS.beam ? 1 : 0, // перед кристаллом шахта светится
      score: [this.score(0), this.score(1)], count: this.count && [this.count.team, Math.max(0, Math.ceil(this.count.left))] };
  }
  checkEnd() {
    if (!this.humans().length) return void rooms.delete(this);
    const a = this.score(0), b = this.score(1);
    // бой идёт, пока одна из команд не продержит отсчёт до конца
    if (!this.count || this.count.left > 0) return;
    const winner = this.count.team;
    this.over = true;
    for (const f of this.humans()) {
      const result = f.team === winner ? 'win' : 'lose';
      f.client.send({ t: 'end', result, delta: { win: G.GEMS.win, lose: G.GEMS.lose }[result],
        score: [f.team ? b : a, f.team ? a : b] });
      f.client.fighter = f.client.room = null;
    }
    rooms.delete(this);
  }
  leave(f) {
    if (this.state !== 'play') return super.leave(f);
    f.client = null; f.bot = true; // вышел — за него доигрывает бот
    if (!this.humans().length) rooms.delete(this);
  }

  think(f, dt) {
    const enemies = this.alive().filter(o => o.team !== f.team);
    const near = list => list.slice().sort((a, b) => dist(a, f) - dist(b, f))[0];
    const enemy = near(enemies.filter(o => this.sees(f, o)));
    this.botFire(f, enemy);
    f.think -= dt;
    if (f.think <= 0) {
      f.think = 0.35 + Math.random() * 0.2;
      const range = G.KINDS[f.kind].range;
      const home = { x: mid(f.spot[0]), y: mid(f.spot[1] + (f.team ? 3 : -3)) };
      const gem = near(this.jars);
      const winning = this.count && this.count.team === f.team;
      const losing = this.count && this.count.team !== f.team;
      let goal;
      if ((winning && f.gems) || f.gems >= 6 || (f.hp < f.max * 0.35 && enemy)) goal = home; // беречь кристаллы
      else if (losing) goal = near(enemies.filter(o => o.gems)) || enemy || this.mine();
      else if (gem && (!enemy || dist(f, gem) < dist(f, enemy))) goal = gem;
      else if (enemy) goal = dist(f, enemy) > range * 0.6 ? enemy
        : { x: f.x + (Math.random() - 0.5) * T * 4, y: f.y + (Math.random() - 0.5) * T * 4 };
      else {
        const m = this.mine();
        if (!f.goal || dist(f, f.goal) < T) f.goal = { x: m.x + (Math.random() - 0.5) * T * 6, y: m.y + (Math.random() - 0.5) * T * 4 };
        goal = f.goal;
      }
      f.path = findPath(f, goal);
      if (!f.path.length) f.goal = null;
    }
    this.walk(f, dt);
  }
}

// поиск пути по клеткам (в ширину)
function findPath(from, to) {
  const W = G.W, H = G.H;
  const start = cell(from.y) * W + cell(from.x), end = cell(to.y) * W + cell(to.x);
  const prev = new Int32Array(W * H).fill(-1);
  const queue = [start];
  prev[start] = start;
  for (let i = 0; i < queue.length && prev[end] < 0; i++) {
    const c = queue[i], x = c % W, y = c / W | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const n = ny * W + nx;
      if (!G.solid(nx, ny) && prev[n] < 0) { prev[n] = c; queue.push(n); }
    }
  }
  const path = [];
  if (prev[end] >= 0) for (let c = end; c !== start; c = prev[c]) path.unshift({ x: mid(c % W), y: mid(c / W | 0) });
  return path;
}

/* ---------- Сообщения игроков ---------- */
function message(client, m) {
  if (m.t === 'join' && !client.room) {
    const mode = m.mode === 'gems' ? 'gems' : 'showdown';
    let room = [...rooms].find(r => r.state === 'lobby' && r.mode === mode && r.fighters.length < r.size);
    if (!room) room = mode === 'gems' ? new GemRoom() : new Room();
    client.room = room;
    client.fighter = fighter(String(m.name || '').trim().slice(0, 14) || 'Боец', client, ['squeak', 'robot', 'miko', 'colette'].includes(m.kind) ? m.kind : 'shelly');
    room.fighters.push(client.fighter);
    room.lobbyInfo();
    if (room.fighters.length >= room.size) room.intro();
    return;
  }
  const room = client.room, f = client.fighter;
  if (!room || !f || room.state !== 'play') return;
  G.use(room.mode);
  if (m.t === 'shoot') room.shoot(f, m.a, m.s, { x: m.tx, y: m.ty });
  if (m.t === 'move' && f.alive && !f.jump && Number.isFinite(m.x) && Number.isFinite(m.y)) {
    const d = Math.hypot(m.x - f.x, m.y - f.y);
    if (d > f.budget || G.blocked(m.x, m.y)) return client.send({ t: 'pos', x: f.x, y: f.y });
    f.budget -= d;
    f.x = m.x; f.y = m.y; f.face = m.face < 0 ? -1 : 1; f.moving = !!m.moving;
  }
}
function disconnect(client) {
  if (client.room && client.fighter) client.room.leave(client.fighter);
  client.room = client.fighter = null;
}

let last = Date.now(), lobbyClock = 0;
function step() {
  const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  lobbyClock += dt;
  const info = lobbyClock >= 0.5;
  if (info) lobbyClock = 0;
  for (const room of rooms) {
    G.use(room.mode);
    if (room.state === 'play') room.tick(dt);
    else if (now >= room.endsAt) room.state === 'lobby' ? room.intro() : room.start();
    else if (info && room.state === 'lobby') room.lobbyInfo();
  }
}

module.exports = { message, disconnect, step, Room, GemRoom, rooms, fighter };
