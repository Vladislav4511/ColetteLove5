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

// Карта Столкновения: 0 = песок, 1 = стена, 2 = куст
const MAP_COLS = 38;
const MAP_ROWS = 28;

function createShowdownMap() {
  const grid = Array.from({ length: MAP_ROWS }, () => Array(MAP_COLS).fill(0));

  // Рамка из стен
  for (let r = 0; r < MAP_ROWS; r++) {
    grid[r][0] = 1;
    grid[r][MAP_COLS - 1] = 1;
  }
  for (let c = 0; c < MAP_COLS; c++) {
    grid[0][c] = 1;
    grid[MAP_ROWS - 1][c] = 1;
  }

  // Стены без кустов (центр и симметричные блоки)
  const pureWalls = [
    [12, 17], [12, 18], [12, 19], [12, 20],
    [15, 17], [15, 18], [15, 19], [15, 20],
    [6, 9], [6, 10], [21, 27], [21, 28],
    [6, 27], [6, 28], [21, 9], [21, 10]
  ];
  for (const [r, c] of pureWalls) {
    if (grid[r] && grid[r][c] !== undefined) grid[r][c] = 1;
  }

  // Стены с кустами рядом
  const walledBushClusters = [
    { wr: 4, wc: 6, bush: [[3, 6], [4, 5], [5, 6]] },
    { wr: 4, wc: 31, bush: [[3, 31], [4, 32], [5, 31]] },
    { wr: 23, wc: 6, bush: [[22, 6], [23, 5], [24, 6]] },
    { wr: 23, wc: 31, bush: [[22, 31], [23, 32], [24, 31]] },
    { wr: 10, wc: 13, bush: [[9, 13], [10, 12], [11, 13]] },
    { wr: 17, wc: 24, bush: [[16, 24], [17, 25], [18, 24]] }
  ];

  for (const cluster of walledBushClusters) {
    grid[cluster.wr][cluster.wc] = 1;
    for (const [br, bc] of cluster.bush) {
      if (grid[br][bc] === 0) grid[br][bc] = 2;
    }
  }

  // Дополнительные кустовые поляны
  const bushPatches = [
    [8, 18], [8, 19], [9, 18], [9, 19],
    [18, 18], [18, 19], [19, 18], [19, 19],
    [13, 6], [14, 6], [13, 31], [14, 31],
    [3, 18], [3, 19], [24, 18], [24, 19]
  ];
  for (const [r, c] of bushPatches) {
    if (grid[r][c] === 0) grid[r][c] = 2;
  }

  return grid;
}

const mapGrid = createShowdownMap();
const players = new Map();
let nextId = 1;

function getSpawn(id) {
  // Игрок 1 слева, игрок 2 справа (и далее по кругу)
  const spawns = [
    { x: 5 * 64 + 32, y: 14 * 64 + 32 },
    { x: 32 * 64 + 32, y: 14 * 64 + 32 },
    { x: 19 * 64 + 32, y: 4 * 64 + 32 },
    { x: 19 * 64 + 32, y: 23 * 64 + 32 }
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

    if (msg.type === 'join' && typeof msg.name === 'string') {
      p.name = msg.name.trim().slice(0, 16) || `Игрок ${id}`;
      broadcastState();
    } else if (msg.type === 'move') {
      if (typeof msg.x === 'number' && typeof msg.y === 'number') {
        p.x = Math.max(64, Math.min((MAP_COLS - 1) * 64, msg.x));
        p.y = Math.max(64, Math.min((MAP_ROWS - 1) * 64, msg.y));
      }
      p.facingLeft = Boolean(msg.facingLeft);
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
