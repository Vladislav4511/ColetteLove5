const express = require('express');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const MAP_COLS = 50;
const MAP_ROWS = 36;

function createShowdownMap() {
  const grid = Array.from({ length: MAP_ROWS }, () => Array(MAP_COLS).fill(0));

  for (let r = 0; r < MAP_ROWS; r++) {
    grid[r][0] = 1;
    grid[r][MAP_COLS - 1] = 1;
  }
  for (let c = 0; c < MAP_COLS; c++) {
    grid[0][c] = 1;
    grid[MAP_ROWS - 1][c] = 1;
  }

  const fillRect = (r1, c1, r2, c2, val) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (grid[r] && grid[r][c] !== undefined) grid[r][c] = val;
      }
    }
  };

  // Стены без кустов
  fillRect(16, 23, 19, 26, 1);
  fillRect(8, 12, 9, 15, 1);
  fillRect(26, 34, 27, 37, 1);
  fillRect(8, 35, 11, 36, 1);
  fillRect(24, 13, 27, 14, 1);

  // Стены с кустами рядом
  fillRect(5, 7, 6, 8, 1);
  fillRect(4, 6, 7, 6, 2);
  fillRect(5, 9, 6, 9, 2);

  fillRect(29, 41, 30, 42, 1);
  fillRect(28, 43, 31, 43, 2);
  fillRect(29, 40, 30, 40, 2);

  fillRect(12, 6, 13, 7, 1);
  fillRect(11, 6, 14, 6, 2);

  fillRect(22, 42, 23, 43, 1);
  fillRect(21, 43, 24, 43, 2);

  // Слитные кустовые массивы
  fillRect(11, 21, 13, 28, 2);
  fillRect(22, 21, 24, 28, 2);
  fillRect(4, 23, 6, 26, 2);
  fillRect(29, 23, 31, 26, 2);
  fillRect(16, 11, 19, 14, 2);
  fillRect(16, 35, 19, 38, 2);

  return grid;
}

const mapGrid = createShowdownMap();
const players = new Map();
let nextId = 1;

function getSpawn(id) {
  const spawns = [
    { x: 6 * 64 + 32, y: 18 * 64 + 32 },
    { x: 43 * 64 + 32, y: 18 * 64 + 32 },
    { x: 25 * 64 + 32, y: 6 * 64 + 32 },
    { x: 25 * 64 + 32, y: 29 * 64 + 32 }
  ];
  return spawns[(id - 1) % spawns.length];
}

function broadcastState() {
  const payload = JSON.stringify({
    type: 'state',
    players: Array.from(players.values())
  });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

wss.on('connection', (ws) => {
  const id = nextId++;
  const spawn = getSpawn(id);

  players.set(id, {
    id,
    name: `Игрок ${id}`,
    brawler: 'shelly',
    x: spawn.x,
    y: spawn.y,
    facingLeft: false
  });

  ws.send(JSON.stringify({
    type: 'init',
    id,
    map: mapGrid,
    cols: MAP_COLS,
    rows: MAP_ROWS,
    spawn
  }));

  broadcastState();

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    const p = players.get(id);
    if (!p) return;

    if (msg.type === 'join') {
      if (typeof msg.name === 'string') {
        p.name = msg.name.trim().slice(0, 16) || `Игрок ${id}`;
      }
      if (msg.brawler === 'shelly') p.brawler = 'shelly';
      broadcastState();
    } else if (msg.type === 'move') {
      if (typeof msg.x === 'number' && typeof msg.y === 'number') {
        p.x = Math.max(64, Math.min((MAP_COLS - 1) * 64, msg.x));
        p.y = Math.max(64, Math.min((MAP_ROWS - 1) * 64, msg.y));
      }
      p.facingLeft = Boolean(msg.facingLeft);
      if (msg.brawler === 'shelly') p.brawler = 'shelly';
      broadcastState();
    }
  });

  ws.on('close', () => {
    players.delete(id);
    broadcastState();
  });
});

server.listen(PORT, () => {
  console.log(`Сервер ColetteLove5 запущен на порту ${PORT}`);
});
