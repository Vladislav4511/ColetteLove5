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
  const menuMusic = document.getElementById('menuMusic');

  let playerName = 'Игрок';
  try {
    const saved = localStorage.getItem('coletteLove5_nick');
    if (saved) playerName = saved;
  } catch (_) {}

  let hasSavedNick = false;
  try {
    hasSavedNick = Boolean(localStorage.getItem('coletteLove5_nick'));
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
      showScreen(gameScreen);
      resizeCanvas();
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    });
  }

  if (exitToMenuBtn) {
    exitToMenuBtn.addEventListener('click', openMenu);
  }

  // === КАРТА ===
  const TILE = 64;
  const MAP_COLS = 22;
  const MAP_ROWS = 16;
  const map = [];

  for (let r = 0; r < MAP_ROWS; r++) {
    const row = [];
    for (let c = 0; c < MAP_COLS; c++) {
      if (r === 0 || r === MAP_ROWS - 1 || c === 0 || c === MAP_COLS - 1) {
        row.push(1);
      } else if (
        (r === 4 && c >= 4 && c <= 6) ||
        (r === 4 && c >= 15 && c <= 17) ||
        (r === 11 && c >= 4 && c <= 6) ||
        (r === 11 && c >= 15 && c <= 17) ||
        (c === 11 && r >= 5 && r <= 7) ||
        (r === 6 && c >= 9 && c <= 13)
      ) {
        row.push(1);
      } else {
        row.push(0);
      }
    }
    map.push(row);
  }

  // Гарантированно свободный центр
  const player = {
    x: 10 * TILE + TILE / 2,
    y: 10 * TILE + TILE / 2,
    radius: 18,
    speed: 280,
    facingLeft: false
  };

  // === ДЖОЙСТИК (единый обработчик без залипаний) ===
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

  // Клавиатура
  const keys = {};
  window.addEventListener('keydown', (e) => { keys[e.code] = true; });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function isTileBlocked(x, y) {
    const c = Math.floor(x / TILE);
    const r = Math.floor(y / TILE);
    if (r < 0 || r >= MAP_ROWS || c < 0 || c >= MAP_COLS) return true;
    return map[r][c] === 1;
  }

  function canMoveTo(x, y, rad) {
    return (
      !isTileBlocked(x - rad, y - rad) &&
      !isTileBlocked(x + rad, y - rad) &&
      !isTileBlocked(x - rad, y + rad) &&
      !isTileBlocked(x + rad, y + rad)
    );
  }

  let lastTime = performance.now();

  function update(dt) {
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

    if (Math.abs(moveX) > 0.08) player.facingLeft = moveX < 0;

    const nextX = player.x + moveX * player.speed * dt;
    const nextY = player.y + moveY * player.speed * dt;

    if (canMoveTo(nextX, player.y, player.radius)) player.x = nextX;
    if (canMoveTo(player.x, nextY, player.radius)) player.y = nextY;
  }

  function draw() {
    if (!inGame) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const camX = player.x - canvas.width / 2;
    const camY = player.y - canvas.height / 2;

    ctx.save();
    ctx.translate(-camX, -camY);

    for (let r = 0; r < MAP_ROWS; r++) {
      for (let c = 0; c < MAP_COLS; c++) {
        const tx = c * TILE;
        const ty = r * TILE;
        if (map[r][c] === 0) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#14442e' : '#113b28';
          ctx.fillRect(tx, ty, TILE, TILE);
        } else {
          ctx.fillStyle = '#071d13';
          ctx.fillRect(tx, ty, TILE, TILE);
          ctx.fillStyle = '#246b49';
          ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 12);
        }
      }
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 22, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.facingLeft) ctx.scale(-1, 1);

    if (shellyImg.complete && shellyImg.naturalWidth > 0) {
      ctx.drawImage(shellyImg, -32, -40, 64, 68);
    } else {
      ctx.fillStyle = '#9b59b6';
      ctx.beginPath();
      ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillText(playerName, player.x + 1, player.y - 45);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(playerName, player.x, player.y - 46);

    ctx.restore();
  }

  function gameLoop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
});
