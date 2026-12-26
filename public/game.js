window.addEventListener('DOMContentLoaded', () => {
  const loadingScreen = document.getElementById('loadingScreen');
  const loaderBar = document.getElementById('loaderBar');
  const loadingText = document.getElementById('loadingText');

  const nickScreen = document.getElementById('nickScreen');
  const nickInput = document.getElementById('nickInput');
  const saveNickBtn = document.getElementById('saveNickBtn');

  const menuScreen = document.getElementById('menuScreen');
  const playerNameDisplay = document.getElementById('playerNameDisplay');
  const soundToggleBtn = document.getElementById('soundToggleBtn');
  const menuShellyImg = document.getElementById('menuShellyImg');
  const playBtn = document.getElementById('playBtn');

  const gameScreen = document.getElementById('gameScreen');
  const exitToMenuBtn = document.getElementById('exitToMenuBtn');
  const gameNickDisplay = document.getElementById('gameNickDisplay');
  const playersCountDisplay = document.getElementById('playersCountDisplay');
  const menuMusic = document.getElementById('menuMusic');

  let playerName = 'Игрок';
  let hasSavedNick = false;
  try {
    const saved = localStorage.getItem('coletteLove5_nick');
    if (saved) {
      playerName = saved;
      hasSavedNick = true;
    }
  } catch (_) {}

  let musicMuted = false;
  let musicMissing = false;
  let inGame = false;
  let loadingFinished = false;

  // === ТЕКСТУРА ШЕЛЛИ ===
  const shellyCandidates = ['./shelly.png', 'shelly.png', './Shelly.png', './shelly.webp', './shelly.jpg'];
  let shellyIdx = 0;
  const shellyImg = new Image();

  function tryLoadShelly() {
    if (shellyIdx >= shellyCandidates.length) return;
    const src = shellyCandidates[shellyIdx++];
    shellyImg.src = src;
    if (menuShellyImg) menuShellyImg.src = src;
  }
  shellyImg.onerror = tryLoadShelly;
  if (menuShellyImg) menuShellyImg.onerror = tryLoadShelly;
  tryLoadShelly();

  // === МУЗЫКА ===
  const musicCandidates = ['./menu.mp3', 'menu.mp3', './Menu.mp3'];
  let musicIdx = 0;

  function setMusicSource(idx) {
    if (!menuMusic || idx >= musicCandidates.length) {
      musicMissing = true;
      if (soundToggleBtn) soundToggleBtn.textContent = '🔇!';
      return;
    }
    menuMusic.src = musicCandidates[idx];
    menuMusic.load();
  }

  if (menuMusic) {
    menuMusic.addEventListener('error', () => {
      musicIdx += 1;
      setMusicSource(musicIdx);
    });
    menuMusic.addEventListener('canplay', () => {
      musicMissing = false;
      if (!musicMuted && soundToggleBtn) soundToggleBtn.textContent = '🔊';
    });
  }

  function tryPlayMusic() {
    if (musicMuted || musicMissing || !menuMusic) return;
    menuMusic.volume = 0.6;
    const p = menuMusic.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  document.addEventListener('pointerdown', tryPlayMusic, { passive: true });
  document.addEventListener('touchstart', tryPlayMusic, { passive: true });

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (musicMissing) {
        musicIdx = 0;
        musicMissing = false;
        setMusicSource(0);
        tryPlayMusic();
        return;
      }
      musicMuted = !musicMuted;
      if (menuMusic) menuMusic.muted = musicMuted;
      soundToggleBtn.textContent = musicMuted ? '🔇' : '🔊';
      if (!musicMuted) tryPlayMusic();
    });
  }

  function showScreen(screen) {
    [loadingScreen, nickScreen, menuScreen, gameScreen].forEach((s) => {
      if (s) s.classList.remove('active');
    });
    if (screen) screen.classList.add('active');
  }

  // === ЗАГРУЗКА ===
  function finishLoading() {
    if (loadingFinished) return;
    loadingFinished = true;
    clearInterval(loadInterval);
    if (loaderBar) loaderBar.style.width = '100%';
    if (loadingText) loadingText.textContent = 'Готово! 100%';
    setTimeout(() => {
      if (hasSavedNick) openMenu();
      else showScreen(nickScreen);
    }, 200);
  }

  let loadProgress = 0;
  const loadInterval = setInterval(() => {
    loadProgress += 25;
    const pct = Math.min(loadProgress, 100);
    if (loaderBar) loaderBar.style.width = pct + '%';
    if (loadingText) loadingText.textContent = `Загрузка... ${pct}%`;
    if (pct >= 100) finishLoading();
  }, 100);
  setTimeout(finishLoading, 1800);

  // === НИК ===
  if (saveNickBtn) {
    saveNickBtn.addEventListener('click', () => {
      const val = (nickInput ? nickInput.value : '').trim();
      if (!val) {
        if (nickInput) nickInput.focus();
        return;
      }
      playerName = val;
      hasSavedNick = true;
      try { localStorage.setItem('coletteLove5_nick', playerName); } catch (_) {}
      tryPlayMusic();
      openMenu();
    });
  }

  function openMenu() {
    inGame = false;
    if (playerNameDisplay) playerNameDisplay.textContent = playerName;
    if (gameNickDisplay) gameNickDisplay.textContent = playerName;
    showScreen(menuScreen);
    tryPlayMusic();
  }

  // === КАРТА И МУЛЬТИПЛЕЕР ===
  const TILE = 64;
  let MAP_COLS = 38;
  let MAP_ROWS = 28;
  let mapGrid = Array.from({ length: MAP_ROWS }, () => Array(MAP_COLS).fill(0));

  let myId = null;
  let remotePlayers = [];
  let socket = null;
  let lastNetSend = 0;

  const player = {
    x: 5 * TILE + TILE / 2,
    y: 14 * TILE + TILE / 2,
    radius: 18,
    speed: 280,
    facingLeft: false
  };

  function connectMultiplayer() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'join', name: playerName }));
      }
      return;
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${proto}//${location.host}`);

    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'join', name: playerName }));
      socket.send(JSON.stringify({
        type: 'move',
        x: player.x,
        y: player.y,
        facingLeft: player.facingLeft
      }));
    });

    socket.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }

      if (msg.type === 'init') {
        myId = msg.id;
        if (Array.isArray(msg.map)) {
          mapGrid = msg.map;
          MAP_ROWS = msg.rows || mapGrid.length;
          MAP_COLS = msg.cols || mapGrid[0].length;
        }
        if (msg.spawn) {
          player.x = msg.spawn.x;
          player.y = msg.spawn.y;
        }
      } else if (msg.type === 'state' && Array.isArray(msg.players)) {
        remotePlayers = msg.players;
        if (playersCountDisplay) {
          playersCountDisplay.textContent = `Игроков: ${remotePlayers.length}`;
        }
      }
    });
  }

  function sendMoveIfNeeded(now, force = false) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (!force && now - lastNetSend < 60) return;
    lastNetSend = now;
    socket.send(JSON.stringify({
      type: 'move',
      x: player.x,
      y: player.y,
      facingLeft: player.facingLeft
    }));
  }

  // === ИГРА ===
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  function resizeCanvas() {
    canvas.width = Math.max(1, window.innerWidth);
    canvas.height = Math.max(1, window.innerHeight);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  if (playBtn) {
    playBtn.addEventListener('click', () => {
      tryPlayMusic();
      inGame = true;
      if (gameNickDisplay) gameNickDisplay.textContent = playerName;
      showScreen(gameScreen);
      resizeCanvas();
      connectMultiplayer();
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    });
  }

  if (exitToMenuBtn) {
    exitToMenuBtn.addEventListener('click', openMenu);
  }

  // === ДЖОЙСТИК ===
  const joystickZone = document.getElementById('joystickZone');
  const joystickBase = document.getElementById('joystickBase');
  const joystickStick = document.getElementById('joystickStick');

  let joyActive = false;
  let joyVector = { x: 0, y: 0 };
  const MAX_JOY_DIST = 44;

  function applyStick(clientX, clientY) {
    if (!joystickBase || !joystickStick) return;
    const rect = joystickBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_JOY_DIST && dist > 0) {
      dx = (dx / dist) * MAX_JOY_DIST;
      dy = (dy / dist) * MAX_JOY_DIST;
    }

    joystickStick.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    joyVector.x = dx / MAX_JOY_DIST;
    joyVector.y = dy / MAX_JOY_DIST;
  }

  function resetStick() {
    joyActive = false;
    joyVector.x = 0;
    joyVector.y = 0;
    if (joystickStick) joystickStick.style.transform = 'translate3d(0px, 0px, 0)';
  }

  if (joystickZone) {
    joystickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      tryPlayMusic();
      joyActive = true;
      const t = e.touches[0];
      if (t) applyStick(t.clientX, t.clientY);
    }, { passive: false });

    joystickZone.addEventListener('touchmove', (e) => {
      if (!joyActive) return;
      e.preventDefault();
      const t = e.touches[0];
      if (t) applyStick(t.clientX, t.clientY);
    }, { passive: false });

    joystickZone.addEventListener('touchend', resetStick, { passive: false });
    joystickZone.addEventListener('touchcancel', resetStick, { passive: false });

    joystickZone.addEventListener('mousedown', (e) => {
      tryPlayMusic();
      joyActive = true;
      applyStick(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (joyActive) applyStick(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', resetStick);
  }

  const keys = {};
  window.addEventListener('keydown', (e) => { keys[e.code] = true; });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function getTileAt(x, y) {
    const c = Math.floor(x / TILE);
    const r = Math.floor(y / TILE);
    if (r < 0 || r >= MAP_ROWS || c < 0 || c >= MAP_COLS) return 1;
    return mapGrid[r][c];
  }

  function canMoveTo(x, y, rad) {
    return (
      getTileAt(x - rad, y - rad) !== 1 &&
      getTileAt(x + rad, y - rad) !== 1 &&
      getTileAt(x - rad, y + rad) !== 1 &&
      getTileAt(x + rad, y + rad) !== 1
    );
  }

  function isInBush(x, y) {
    return getTileAt(x, y) === 2;
  }

  function canSeeRemotePlayer(other) {
    const otherInBush = isInBush(other.x, other.y);
    if (!otherInBush) return true;

    const myInBush = isInBush(player.x, player.y);
    if (myInBush) {
      const myTileC = Math.floor(player.x / TILE);
      const myTileR = Math.floor(player.y / TILE);
      const otherTileC = Math.floor(other.x / TILE);
      const otherTileR = Math.floor(other.y / TILE);
      if (Math.abs(myTileC - otherTileC) <= 1 && Math.abs(myTileR - otherTileR) <= 1) {
        return true;
      }
    }

    return Math.hypot(other.x - player.x, other.y - player.y) < 115;
  }

  let lastTime = performance.now();

  function update(dt, now) {
    if (!inGame) return;

    let moveX = joyVector.x;
    let moveY = joyVector.y;

    if (keys['KeyW'] || keys['ArrowUp']) moveY -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveY += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;

    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    const prevX = player.x;
    const prevY = player.y;
    const prevFlip = player.facingLeft;

    if (Math.abs(moveX) > 0.08) player.facingLeft = moveX < 0;

    const nextX = player.x + moveX * player.speed * dt;
    const nextY = player.y + moveY * player.speed * dt;

    if (canMoveTo(nextX, player.y, player.radius)) player.x = nextX;
    if (canMoveTo(player.x, nextY, player.radius)) player.y = nextY;

    if (player.x !== prevX || player.y !== prevY || player.facingLeft !== prevFlip) {
      sendMoveIfNeeded(now, false);
    }
  }

  function drawBrawler(p, alpha = 1, isSelf = false) {
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 22, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.facingLeft) ctx.scale(-1, 1);

    if (shellyImg.complete && shellyImg.naturalWidth > 0) {
      ctx.drawImage(shellyImg, -32, -40, 64, 68);
    } else {
      ctx.fillStyle = isSelf ? '#9b59b6' : '#e74c3c';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillText(p.name, p.x + 1, p.y - 45);
    ctx.fillStyle = isSelf ? '#ffffff' : '#ffcccc';
    ctx.fillText(p.name, p.x, p.y - 46);

    ctx.restore();
  }

  function draw() {
    if (!inGame) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const camX = player.x - canvas.width / 2;
    const camY = player.y - canvas.height / 2;

    ctx.save();
    ctx.translate(-camX, -camY);

    // Оранжевая карта Столкновения + стены
    for (let r = 0; r < MAP_ROWS; r++) {
      for (let c = 0; c < MAP_COLS; c++) {
        const tx = c * TILE;
        const ty = r * TILE;
        const tile = mapGrid[r][c];

        if (tile === 1) {
          ctx.fillStyle = '#5c2d12';
          ctx.fillRect(tx, ty, TILE, TILE);
          ctx.fillStyle = '#a85a26';
          ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 12);
          ctx.fillStyle = '#c97438';
          ctx.fillRect(tx + 5, ty + 5, TILE - 10, 9);
        } else {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#e39647' : '#d68639';
          ctx.fillRect(tx, ty, TILE, TILE);
        }
      }
    }

    // Другие игроки (скрыты в кустах, пока не выйдут или не подойдёшь вплотную)
    for (const other of remotePlayers) {
      if (other.id === myId) continue;
      if (!canSeeRemotePlayer(other)) continue;
      const otherAlpha = isInBush(other.x, other.y) ? 0.55 : 1;
      drawBrawler(other, otherAlpha, false);
    }

    // Свой игрок
    const selfAlpha = isInBush(player.x, player.y) ? 0.55 : 1;
    drawBrawler(
      { id: myId, name: playerName, x: player.x, y: player.y, facingLeft: player.facingLeft },
      selfAlpha,
      true
    );

    // Кусты поверх игроков (создают эффект укрытия)
    for (let r = 0; r < MAP_ROWS; r++) {
      for (let c = 0; c < MAP_COLS; c++) {
        if (mapGrid[r][c] !== 2) continue;
        const tx = c * TILE;
        const ty = r * TILE;

        ctx.fillStyle = '#1e8449';
        ctx.beginPath();
        ctx.roundRect(tx + 3, ty + 6, TILE - 6, TILE - 9, 14);
        ctx.fill();

        ctx.fillStyle = '#2ecc71';
        ctx.beginPath();
        ctx.roundRect(tx + 6, ty + 4, TILE - 12, TILE - 16, 12);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function gameLoop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt, now);
    draw();
    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
});
