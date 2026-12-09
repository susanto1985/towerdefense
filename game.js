(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const board = canvas.parentElement;
  const cols = 16;
  const rows = 10;
  const maxStages = 50;
  const wavesPerStage = 10;
  const towerKinds = ["archer", "cannon", "frost", "sword"];
  const prices = { archer: 50, cannon: 80, frost: 65, sword: 70 };
  const heroPortraits = { archer: 0, cannon: 15, frost: 30, sword: 8 };
  const towerStats = {
    archer: { range: 2.8, rate: .7, damage: 12, color: "#77e3b4", projectile: "#ffe08a" },
    cannon: { range: 2.35, rate: 1.45, damage: 25, color: "#ff9d78", projectile: "#ffb08d", splash: 1.15 },
    frost: { range: 2.6, rate: 1, damage: 6, color: "#81d8ff", projectile: "#a9ebff", slow: .55 },
    sword: { range: 1.05, rate: .75, damage: 20, color: "#e7c56c", projectile: "#fff0a8" }
  };
  const portraits = Array.from({ length: 31 }, (_, index) => {
    const image = new Image();
    const filename = `wajah_${String(index + 1).padStart(2, "0")}.jpg`;
    image.onload = () => {
      drawCardPortraits();
      draw();
    };
    image.onerror = () => console.error(`Foto karakter tidak dapat dimuat: assets/faces/${filename}`);
    image.src = `assets/faces/${filename}`;
    return image;
  });
  const path = [
    [-1, 2], [3, 2], [3, 7], [6, 7], [6, 3], [10, 3], [10, 7], [13, 7], [13, 4], [16, 4]
  ];
  const modeNames = { 1: "Solo", 2: "Co-op lokal" };

  let dpr = 1;
  let cell = 40;
  let offsetX = 0;
  let offsetY = 0;
  let cameraZoom = 1;
  let cameraX = 0;
  let cameraY = 0;
  let cameraMode = null;
  let mapDrag = null;
  let gameMode = 1;
  let gold = 150;
  let lives = 20;
  let stage = 1;
  let wave = 0;
  let nextStagePending = false;
  let waveResolved = true;
  let nextWaveCountdown = null;
  let countdownDisplay = null;
  let active = false;
  let gameEnded = false;
  let selectedTower = "archer";
  let towers = [];
  let enemies = [];
  let shots = [];
  let explosions = [];
  let particles = [];
  let waveQueue = [];
  let spawnWait = 0;
  let lastTime = 0;
  let lastSpawned = 0;
  let p2Cell = { x: 7, y: 5 };
  let p2Tower = "archer";
  let mouseCell = null;
  let soundOn = true;
  let audioContext;
  let mobileFullscreenFallback = false;
  let nextEnemyPortrait = 0;
  let gameTime = 0;

  const goldEl = document.getElementById("gold");
  const livesEl = document.getElementById("lives");
  const waveEl = document.getElementById("wave");
  const stageEl = document.getElementById("stage");
  const statusEl = document.getElementById("statusText");
  const waveButton = document.getElementById("waveButton");
  const startOverlay = document.getElementById("startOverlay");
  const endOverlay = document.getElementById("endOverlay");
  const cursorEl = document.getElementById("playerTwoCursor");
  const app = document.querySelector(".app");
  const shopPanel = document.getElementById("shopPanel");
  const shopToggle = document.getElementById("shopToggle");
  const mapMenuToggle = document.getElementById("mapMenuToggle");
  const fullscreenToggle = document.getElementById("fullscreenToggle");
  const compactLandscape = window.matchMedia("(orientation: landscape) and (max-height: 600px)");
  const mapHeroSelect = document.getElementById("mapHeroSelect");
  const mapZoomLevel = document.getElementById("mapZoomLevel");
  const zoomOutButton = document.getElementById("zoomOut");
  const zoomInButton = document.getElementById("zoomIn");

  function resize() {
    const width = board.clientWidth;
    const height = board.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = Math.min(width / cols, height / rows);
    offsetX = (width - cell * cols) / 2;
    offsetY = (height - cell * rows) / 2;
    const mobileMapMode = app.classList.contains("mobile-map-mode");
    const nextCameraMode = mobileMapMode ? "mobile-map" : compactLandscape.matches ? "compact-landscape" : "default";
    if (cameraMode !== nextCameraMode) {
      cameraMode = nextCameraMode;
      cameraZoom = mobileMapMode
        ? Math.max(1, Math.min(3, width / (cell * cols)))
        : compactLandscape.matches ? 2 : 1;
      cameraX = width / 2 - cameraZoom * (offsetX + cell * cols / 2);
      cameraY = height / 2 - cameraZoom * (offsetY + cell * rows / 2);
    }
    constrainCamera();
    updateMapControls();
    positionP2Cursor();
  }

  function constrainCamera() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const mapWidth = cell * cols * cameraZoom;
    const mapHeight = cell * rows * cameraZoom;
    cameraX = mapWidth <= width
      ? (width - mapWidth) / 2 - offsetX * cameraZoom
      : Math.max(width - (offsetX + cell * cols) * cameraZoom, Math.min(-offsetX * cameraZoom, cameraX));
    cameraY = mapHeight <= height
      ? (height - mapHeight) / 2 - offsetY * cameraZoom
      : Math.max(height - (offsetY + cell * rows) * cameraZoom, Math.min(-offsetY * cameraZoom, cameraY));
    positionP2Cursor();
  }

  function minCameraZoom() {
    return app.classList.contains("mobile-map-mode")
      ? Math.max(1, Math.min(3, canvas.clientWidth / (cell * cols)))
      : 1;
  }

  function updateMapControls() {
    mapZoomLevel.textContent = `${Math.round(cameraZoom * 100)}%`;
    zoomOutButton.disabled = cameraZoom <= minCameraZoom() + 0.001;
    zoomInButton.disabled = cameraZoom >= 3;
  }

  function setCameraZoom(nextZoom) {
    const centerX = (canvas.clientWidth / 2 - cameraX) / cameraZoom;
    const centerY = (canvas.clientHeight / 2 - cameraY) / cameraZoom;
    cameraZoom = Math.max(minCameraZoom(), Math.min(3, nextZoom));
    cameraX = canvas.clientWidth / 2 - centerX * cameraZoom;
    cameraY = canvas.clientHeight / 2 - centerY * cameraZoom;
    constrainCamera();
    updateMapControls();
  }

  function resetCamera() {
    cameraZoom = app.classList.contains("mobile-map-mode")
      ? minCameraZoom()
      : compactLandscape.matches ? 2 : 1;
    cameraX = canvas.clientWidth / 2 - cameraZoom * (offsetX + cell * cols / 2);
    cameraY = canvas.clientHeight / 2 - cameraZoom * (offsetY + cell * rows / 2);
    constrainCamera();
    updateMapControls();
  }

  function worldToScreen(point) {
    return { x: cameraX + point.x * cameraZoom, y: cameraY + point.y * cameraZoom };
  }

  function screenToWorld(point) {
    return { x: (point.x - cameraX) / cameraZoom, y: (point.y - cameraY) / cameraZoom };
  }

  function pointToCell(px, py) {
    return { x: Math.floor((px - offsetX) / cell), y: Math.floor((py - offsetY) / cell) };
  }

  function cellCenter(x, y) {
    return { x: offsetX + (x + .5) * cell, y: offsetY + (y + .5) * cell };
  }

  function onPath(x, y) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      if (a[1] === b[1] && y === a[1] && x >= Math.min(a[0], b[0]) && x < Math.max(a[0], b[0])) return true;
      if (a[0] === b[0] && x === a[0] && y >= Math.min(a[1], b[1]) && y < Math.max(a[1], b[1])) return true;
    }
    return false;
  }

  function canBuild(x, y, kind) {
    const onRoad = onPath(x, y);
    const validTerrain = kind === "sword" ? onRoad : !onRoad;
    return x >= 0 && x < cols && y >= 0 && y < rows && validTerrain && !towers.some(t => t.x === x && t.y === y);
  }

  function buildTower(x, y, kind, owner) {
    if (!active || gameEnded) return;
    if (!canBuild(x, y, kind)) {
      if (x >= 0 && x < cols && y >= 0 && y < rows) {
        if (towers.some(tower => tower.x === x && tower.y === y)) {
          setStatus("Petak sudah ditempati penjaga lain.");
        } else if (kind === "sword") {
          setStatus("Hero Penjaga Pedang hanya bisa ditempatkan di jalan.");
        } else {
          setStatus("Pilih petak kosong di luar jalur untuk penjaga ini.");
        }
      }
      return;
    }
    const price = prices[kind];
    if (gold < price) {
      setStatus("Koin belum cukup untuk menara itu.");
      return;
    }
    gold -= price;
    const tower = { x, y, kind, owner, cooldown: .15, level: Math.max(1, progressionLevel()), portraitIndex: heroPortraits[kind] };
    towers.push(tower);
    updateStats();
    setStatus(`${towerName(kind)} dibangun${gameMode === 2 ? ` oleh Pemain ${owner}` : ""}!`);
    burst(towerPosition(tower), towerStats[kind].color, 9);
    beep(520, .045);
    if (owner === 2) {
      p2Cell.x = Math.min(cols - 1, x + 1);
      positionP2Cursor();
    }
  }

  function towerName(kind) {
    const name = document.querySelector(`.tower-card[data-tower="${kind}"] .tower-info b`);
    if (!name) throw new Error(`Nama untuk hero "${kind}" tidak ditemukan.`);
    return name.textContent.trim();
  }

  function towerPosition(tower) {
    const position = cellCenter(tower.x, tower.y);
    if (tower.kind !== "sword") return position;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      if (a[1] === b[1] && tower.y === a[1] && tower.x >= Math.min(a[0], b[0]) && tower.x < Math.max(a[0], b[0])) {
        return { x: position.x, y: position.y + cell * .3 };
      }
      if (a[0] === b[0] && tower.x === a[0] && tower.y >= Math.min(a[1], b[1]) && tower.y < Math.max(a[1], b[1])) {
        return { x: position.x + cell * .3, y: position.y };
      }
    }
    return position;
  }

  function updateStats() {
    goldEl.textContent = gold;
    livesEl.textContent = lives;
    waveEl.textContent = `${wave}/${wavesPerStage}`;
    stageEl.textContent = `STAGE ${stage}/${maxStages}`;
  }

  function progressionLevel() {
    return (stage - 1) * wavesPerStage + wave;
  }

  function setStatus(message) { statusEl.textContent = message; }

  function startGame(mode) {
    if (window.matchMedia("(max-width: 820px)").matches || compactLandscape.matches) enterMobileLandscape();
    gameMode = mode;
    gold = 150;
    lives = 20;
    stage = 1;
    wave = 0;
    nextStagePending = false;
    nextWaveCountdown = null;
    countdownDisplay = null;
    gameTime = 0;
    waveResolved = true;
    active = true;
    gameEnded = false;
    towers = [];
    enemies = [];
    shots = [];
    explosions = [];
    particles = [];
    waveQueue = [];
    lastSpawned = 0;
    nextEnemyPortrait = 0;
    startOverlay.classList.add("hidden");
    endOverlay.classList.add("hidden");
    cursorEl.classList.toggle("hidden", mode !== 2);
    document.getElementById("controlsHint").textContent = mode === 2
      ? "P1: klik/tap petak • P2: WASD, 1–4, Enter"
      : "Pilih penjaga, lalu tempatkan sesuai jalurnya";
    updateStats();
    setStatus(`${modeNames[mode]} • Bangun menara, lalu mulai gelombang pertama.`);
    waveButton.disabled = false;
    waveButton.textContent = "▶ MULAI GELOMBANG";
    positionP2Cursor();
  }

  function enterMobileLandscape() {
    mobileFullscreenFallback = false;
    app.classList.add("mobile-map-mode");
    resize();
    if (typeof app.requestFullscreen !== "function") {
      mobileFullscreenFallback = true;
      console.info("Layar penuh tidak didukung; menggunakan tampilan landscape visual.");
      return;
    }

    app.requestFullscreen().then(() => {
      if (!screen.orientation || typeof screen.orientation.lock !== "function") {
        useMobileLandscapeFallback("Penguncian orientasi tidak didukung.");
        return;
      }
      return screen.orientation.lock("landscape").catch(error => {
        useMobileLandscapeFallback("Orientasi landscape tidak dapat dikunci.", error);
      });
    }).catch(error => {
      useMobileLandscapeFallback("Mode layar penuh tidak dapat diaktifkan; menggunakan tampilan landscape visual.", error);
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (typeof document.exitFullscreen !== "function") {
        console.warn("Mode layar penuh tidak dapat ditutup di browser ini.");
        return;
      }
      document.exitFullscreen().catch(error => {
        console.warn("Mode layar penuh tidak dapat ditutup.", error);
      });
      return;
    }

    if (window.matchMedia("(max-width: 820px)").matches || compactLandscape.matches) {
      enterMobileLandscape();
      return;
    }
    if (typeof app.requestFullscreen !== "function") {
      console.warn("Mode layar penuh tidak didukung di browser ini.");
      return;
    }
    app.requestFullscreen().catch(error => {
      console.warn("Mode layar penuh tidak dapat diaktifkan.", error);
    });
  }

  function useMobileLandscapeFallback(message, error) {
    mobileFullscreenFallback = true;
    if (error) console.warn(message, error);
    else console.info(`${message} Menggunakan tampilan landscape visual.`);
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      document.exitFullscreen().catch(exitError => {
        console.warn("Mode layar penuh tidak dapat ditutup untuk mengaktifkan tampilan landscape.", exitError);
      });
    }
  }

  function startWave() {
    if (!active || gameEnded || waveQueue.length || enemies.length) return;
    if (nextStagePending) {
      stage++;
      wave = 0;
      nextStagePending = false;
    }
    if (stage === maxStages && wave >= wavesPerStage) return finishGame(true);
    nextWaveCountdown = null;
    countdownDisplay = null;
    wave++;
    waveResolved = false;
    const level = progressionLevel();
    for (const tower of towers) tower.level = Math.max(tower.level, level);
    const count = 5 + wave * 2 + Math.floor((stage - 1) / 5);
    const bossWave = wave === 5 || wave === wavesPerStage;
    const finalBoss = stage === maxStages && wave === wavesPerStage;
    waveQueue = Array.from({ length: count }, (_, i) => {
      const boss = bossWave && i === count - 1;
      const baseHp = 32 + level * 14;
      const maxHp = boss
        ? Math.round(baseHp * (finalBoss ? 24 : wave === wavesPerStage ? 10 : 6) + stage * 200)
        : baseHp + (i % 5 === 4 ? level * 10 : 0);
      return {
        hp: maxHp,
        speed: boss ? .5 + Math.min(level * .001, .2) : .62 + Math.min(level * .035, .28),
        reward: boss ? 100 + stage * 30 : 9 + Math.floor(level / 2),
        radius: boss ? (finalBoss ? .58 : .46) : i % 5 === 4 ? .33 : .26,
        color: boss ? (finalBoss ? "#ff4545" : "#b94f58") : i % 5 === 4 ? "#faad6b" : ["#f1a0bd", "#b8a0f4", "#f7d16e"][i % 3],
        portraitIndex: nextEnemyPortrait++ % portraits.length,
        slow: 0,
        progress: 0,
        maxHp,
        boss,
        bossName: finalBoss ? "BOS TERAKHIR" : wave === wavesPerStage ? "BOS BESAR" : "BOS"
      };
    });
    spawnWait = .1;
    lastSpawned = count;
    updateStats();
    waveButton.disabled = true;
    waveButton.textContent = `🌊 ST${stage} • G${wave}`;
    setStatus(bossWave
      ? `${finalBoss ? "BOS TERAKHIR" : "BOS"} muncul di Stage ${stage}, gelombang ${wave}!`
      : towers.length
        ? `Stage ${stage}, gelombang ${wave}! Semua penjaga naik ke level ${level}.`
        : `Stage ${stage}, gelombang ${wave} datang! Siapkan pertahanan.`);
  }

  function finishGame(won) {
    if (gameEnded) return;
    gameEnded = true;
    active = false;
    document.getElementById("endIcon").textContent = won ? "🏆" : "🌱";
    document.getElementById("endTitle").textContent = won ? "Hutan terselamatkan!" : "Coba strategi baru!";
    document.getElementById("endCopy").textContent = won
      ? `${modeNames[gameMode]}: kalian menaklukkan 50 stage dan mengalahkan Bos Terakhir!`
      : `Bertahan sampai Stage ${stage}, gelombang ${wave}. Bangun menara dekat jalur dan coba lagi.`;
    endOverlay.classList.remove("hidden");
  }

  function restart() {
    active = false;
    gameEnded = false;
    cursorEl.classList.add("hidden");
    endOverlay.classList.add("hidden");
    startOverlay.classList.remove("hidden");
    setMapMenuOpen(false);
    mobileFullscreenFallback = false;
    app.classList.remove("mobile-map-mode");
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      document.exitFullscreen().catch(error => {
        console.warn("Mode layar penuh tidak dapat ditutup.", error);
      });
    }
  }

  function spawnEnemy() {
    const enemy = waveQueue.shift();
    if (enemy) enemies.push(enemy);
  }

  function update(dt) {
    if (!active || gameEnded) return;
    gameTime += dt;
    if (nextWaveCountdown !== null) {
      nextWaveCountdown = Math.max(0, nextWaveCountdown - dt);
      const secondsRemaining = Math.ceil(nextWaveCountdown);
      if (secondsRemaining !== countdownDisplay) {
        countdownDisplay = secondsRemaining;
        const nextStage = stage + (nextStagePending ? 1 : 0);
        const nextWave = nextStagePending ? 1 : wave + 1;
        waveButton.textContent = `▶ ST${nextStage} • G${nextWave} (${secondsRemaining}s)`;
        setStatus(`Stage ${nextStage}, gelombang ${nextWave} mulai dalam ${secondsRemaining} detik.`);
      }
      if (nextWaveCountdown === 0) {
        nextWaveCountdown = null;
        startWave();
      }
    }
    if (waveQueue.length) {
      spawnWait -= dt;
      if (spawnWait <= 0) {
        spawnEnemy();
        spawnWait = Math.max(.8, 1.15 - wave * .04);
      }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      enemy.slow = Math.max(0, enemy.slow - dt);
      const currentSpeed = enemy.speed * (enemy.slow ? .48 : 1);
      enemy.progress += currentSpeed * dt;
      enemy.walkPhase = (enemy.walkPhase || 0) + currentSpeed * dt * 18;
      if (enemy.progress >= pathLength()) {
        enemies.splice(i, 1);
        lives--;
        updateStats();
        setStatus("Monster mencapai kristal! Perkuat pertahananmu.");
        beep(160, .11);
        if (lives <= 0) return finishGame(false);
      }
    }

    for (const tower of towers) {
      tower.slash = Math.max(0, (tower.slash || 0) - dt);
      tower.cooldown -= dt;
      if (tower.cooldown > 0) continue;
      const stats = towerStats[tower.kind];
      const pos = towerPosition(tower);
      const reach = stats.range * (1 + (tower.level - 1) * .04) * cell;
      let target = null;
      let bestProgress = -1;
      for (const enemy of enemies) {
        const ep = enemyPosition(enemy.progress);
        if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= reach && enemy.progress > bestProgress) {
          target = enemy;
          bestProgress = enemy.progress;
        }
      }
      if (target) {
        const targetPos = enemyPosition(target.progress);
        const damage = Math.round(stats.damage * (1 + (tower.level - 1) * .15));
        if (tower.kind === "sword") {
          tower.slash = .24;
          hitEnemy({ target, kind: tower.kind, damage }, targetPos);
        } else {
          shots.push({
            x: pos.x,
            y: pos.y,
            target,
            kind: tower.kind,
            angle: Math.atan2(targetPos.y - pos.y, targetPos.x - pos.x),
            speed: tower.kind === "cannon" ? 350 : tower.kind === "frost" ? 520 : 560,
            damage
          });
        }
        tower.cooldown = stats.rate;
      }
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      if (!enemies.includes(shot.target)) { shots.splice(i, 1); continue; }
      const target = enemyPosition(shot.target.progress);
      const dx = target.x - shot.x;
      const dy = target.y - shot.y;
      const dist = Math.hypot(dx, dy);
      const step = shot.speed * dt;
      shot.angle = Math.atan2(dy, dx);
      if (dist <= step + 7) {
        hitEnemy(shot, target);
        shots.splice(i, 1);
      } else {
        shot.x += dx / dist * step;
        shot.y += dy / dist * step;
      }
    }

    for (let i = explosions.length - 1; i >= 0; i--) {
      explosions[i].life -= dt;
      if (explosions[i].life <= 0) explosions.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (!waveQueue.length && !enemies.length && wave > 0 && !waveResolved) {
      waveResolved = true;
      if (stage === maxStages && wave === wavesPerStage) {
        finishGame(true);
      } else {
        const completedStage = stage;
        const completedWave = wave;
        if (wave === wavesPerStage) {
          nextStagePending = true;
        }
        const nextStage = stage + (nextStagePending ? 1 : 0);
        const nextWave = nextStagePending ? 1 : wave + 1;
        waveButton.disabled = false;
        nextWaveCountdown = 10;
        countdownDisplay = 10;
        waveButton.textContent = `▶ ST${nextStage} • G${nextWave} (10s)`;
        setStatus(completedWave === wavesPerStage
          ? `Stage ${completedStage} selesai! Stage ${nextStage}, gelombang 1 mulai dalam 10 detik.`
          : `Stage ${stage}, gelombang ${completedWave} selesai! Gelombang ${nextWave} mulai dalam 10 detik.`);
        gold += 20 + completedWave * 3;
        updateStats();
      }
    }
  }

  function hitEnemy(shot, pos) {
    const stats = towerStats[shot.kind];
    if (shot.kind === "cannon") {
      explosions.push({ x: pos.x, y: pos.y, radius: stats.splash * cell, duration: .32, life: .32 });
      burst(pos, "#ff9d55", 12);
      burst(pos, "#ffe2a0", 8);
    } else if (shot.kind === "frost") {
      burst(pos, "#a9ebff", 8);
      burst(pos, "#f2fdff", 4);
    } else if (shot.kind === "sword") {
      burst(pos, "#fff0a8", 8);
    } else {
      burst(pos, stats.projectile, 4);
    }
    beep(shot.kind === "cannon" ? 300 : shot.kind === "frost" ? 720 : shot.kind === "sword" ? 430 : 520, .025);
    if (stats.splash) {
      for (const enemy of enemies) {
        const ep = enemyPosition(enemy.progress);
        if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= stats.splash * cell) enemy.hp -= shot.damage;
      }
    } else {
      shot.target.hp -= shot.damage;
      if (stats.slow) shot.target.slow = 1.4;
    }
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].hp <= 0) {
        const dead = enemies.splice(i, 1)[0];
        gold += dead.reward;
        updateStats();
        burst(enemyPosition(dead.progress), dead.color, 8);
      }
    }
  }

  function pathLength() {
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) total += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    return total;
  }

  function enemyPosition(progress) {
    let remaining = progress;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (remaining <= length) {
        const t = remaining / length;
        const gx = a[0] + (b[0] - a[0]) * t;
        const gy = a[1] + (b[1] - a[1]) * t;
        return { x: offsetX + (gx + .5) * cell, y: offsetY + (gy + .5) * cell };
      }
      remaining -= length;
    }
    const end = path[path.length - 1];
    return { x: offsetX + (end[0] + .5) * cell, y: offsetY + (end[1] + .5) * cell };
  }

  function burst(pos, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 100;
      particles.push({ x: pos.x, y: pos.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .3, color, radius: 2 + Math.random() * 3 });
    }
  }

  function drawProjectile(shot) {
    ctx.save();
    ctx.translate(shot.x, shot.y);
    ctx.rotate(shot.angle);
    if (shot.kind === "archer") {
      ctx.lineCap = "round";
      ctx.strokeStyle = "#704523";
      ctx.lineWidth = Math.max(2, cell * .035);
      ctx.beginPath();
      ctx.moveTo(-cell * .24, 0);
      ctx.lineTo(cell * .2, 0);
      ctx.lineTo(cell * .08, -cell * .08);
      ctx.moveTo(cell * .2, 0);
      ctx.lineTo(cell * .08, cell * .08);
      ctx.moveTo(-cell * .2, 0);
      ctx.lineTo(-cell * .12, -cell * .06);
      ctx.moveTo(-cell * .2, 0);
      ctx.lineTo(-cell * .12, cell * .06);
      ctx.stroke();
    } else if (shot.kind === "cannon") {
      ctx.lineCap = "round";
      ctx.shadowColor = "#ff9d55";
      ctx.shadowBlur = 8;
      ctx.strokeStyle = "rgba(255,132,67,.75)";
      ctx.lineWidth = cell * .11;
      ctx.beginPath();
      ctx.moveTo(-cell * .28, 0);
      ctx.lineTo(-cell * .06, 0);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#493e39";
      ctx.strokeStyle = "#ffd08b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, cell * .1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff0bc";
      ctx.beginPath();
      ctx.arc(-cell * .025, -cell * .03, cell * .025, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineCap = "round";
      ctx.shadowColor = "#a9ebff";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "rgba(169,235,255,.7)";
      ctx.lineWidth = cell * .08;
      ctx.beginPath();
      ctx.moveTo(-cell * .25, 0);
      ctx.lineTo(-cell * .08, 0);
      ctx.stroke();
      ctx.fillStyle = "#8de5ff";
      ctx.strokeStyle = "#f2fdff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cell * .2, 0);
      ctx.lineTo(0, cell * .1);
      ctx.lineTo(-cell * .15, 0);
      ctx.lineTo(0, -cell * .1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawExplosion(explosion) {
    const progress = 1 - explosion.life / explosion.duration;
    const radius = explosion.radius * (.2 + progress * .8);
    ctx.save();
    ctx.globalAlpha = (1 - progress) * .8;
    ctx.strokeStyle = "#ffb36b";
    ctx.lineWidth = Math.max(2, cell * .07);
    ctx.beginPath();
    ctx.arc(explosion.x, explosion.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ffe6aa";
    ctx.lineWidth = Math.max(1, cell * .025);
    ctx.beginPath();
    ctx.arc(explosion.x, explosion.y, radius * .65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#294d48";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cameraX, cameraY);
    ctx.scale(cameraZoom, cameraZoom);
    drawGrid();
    drawPath();
    drawCrystal();

    for (const tower of towers) {
      if (tower.kind !== "sword") drawTower(tower);
    }
    for (const explosion of explosions) drawExplosion(explosion);
    for (const enemy of enemies) drawEnemy(enemy);
    for (const tower of towers) {
      if (tower.kind === "sword") drawTower(tower);
    }
    for (const shot of shots) drawProjectile(shot);
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / .65);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (mouseCell && active) drawPlacementPreview(mouseCell.x, mouseCell.y);
    if (gameMode === 2 && active) drawPlacementPreview(p2Cell.x, p2Cell.y, "#b18aff");
    ctx.restore();
  }

  function drawGrid() {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = offsetX + x * cell, py = offsetY + y * cell;
        ctx.fillStyle = (x + y) % 2 ? "rgba(133,190,126,.055)" : "rgba(133,190,126,.09)";
        ctx.fillRect(px, py, cell, cell);
        ctx.strokeStyle = "rgba(202,235,185,.09)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, cell, cell);
        if (((x * 7 + y * 3) % 19) === 0 && !onPath(x, y)) {
          ctx.fillStyle = "rgba(187,221,147,.3)";
          ctx.beginPath();
          ctx.arc(px + cell * .25, py + cell * .7, Math.max(1.2, cell * .045), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawPath() {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    path.forEach((point, i) => {
      const p = { x: offsetX + (point[0] + .5) * cell, y: offsetY + (point[1] + .5) * cell };
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = "rgba(30,48,42,.35)";
    ctx.lineWidth = cell * .79;
    ctx.stroke();
    ctx.strokeStyle = "#c5ac75";
    ctx.lineWidth = cell * .66;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,231,173,.38)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 9]);
    ctx.stroke();
    ctx.setLineDash([]);
    path.forEach((point, i) => {
      if (i === 0 || i === path.length - 1) return;
      const p = cellCenter(point[0], point[1]);
      ctx.fillStyle = "#dfc78f";
      ctx.font = `bold ${Math.max(9, cell * .27)}px Nunito, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("✦", p.x, p.y);
    });
  }

  function drawCrystal() {
    const p = cellCenter(15, 4);
    ctx.save();
    ctx.shadowColor = "#79efcf";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#86f0d0";
    ctx.strokeStyle = "#d4fff0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - cell * .3);
    ctx.lineTo(p.x + cell * .19, p.y - cell * .06);
    ctx.lineTo(p.x + cell * .1, p.y + cell * .27);
    ctx.lineTo(p.x - cell * .1, p.y + cell * .27);
    ctx.lineTo(p.x - cell * .19, p.y - cell * .06);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawTower(tower) {
    const p = towerPosition(tower);
    const stats = towerStats[tower.kind];
    ctx.fillStyle = "rgba(12,25,34,.32)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + cell * .36, cell * .22, cell * .075, 0, 0, Math.PI * 2);
    ctx.fill();

    const idle = Math.sin(gameTime * 2.4 + tower.portraitIndex) * cell * .012;
    drawPhotoPerson(p.x, p.y + cell * .32, cell * .7, cell * 1.2, tower.portraitIndex, idle, 0, stats.color);
    drawHeroWeapon(tower, p);

    ctx.fillStyle = tower.owner === 2 ? "#b18aff" : "#c7f5d6";
    ctx.beginPath();
    ctx.arc(p.x + cell * .36, p.y - cell * .52, cell * .07, 0, Math.PI * 2);
    ctx.fill();
    drawLevelBadge(tower, p);
  }

  function drawLevelBadge(tower, p) {
    const width = cell * .48;
    const height = Math.max(11, cell * .18);
    const top = p.y + cell * .46;
    ctx.save();
    ctx.fillStyle = "rgba(20,33,45,.88)";
    ctx.fillRect(p.x - width / 2, top, width, height);
    ctx.strokeStyle = tower.owner === 2 ? "#b18aff" : "#c7f5d6";
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x - width / 2, top, width, height);
    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.max(7, cell * .12)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`Lv${tower.level}`, p.x, top + height / 2);
    ctx.restore();
  }

  function drawHeroWeapon(tower, p) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (tower.kind === "archer") {
      ctx.strokeStyle = "#a85d35";
      ctx.lineWidth = Math.max(2, cell * .055);
      ctx.beginPath();
      ctx.arc(p.x + cell * .31, p.y - cell * .1, cell * .18, -1.15, 1.15);
      ctx.stroke();
      ctx.strokeStyle = "#f3e5c1";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .18, p.y - cell * .27);
      ctx.lineTo(p.x + cell * .18, p.y + cell * .07);
      ctx.stroke();
      ctx.strokeStyle = "#f8d48c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .14, p.y - cell * .1);
      ctx.lineTo(p.x + cell * .44, p.y - cell * .1);
      ctx.lineTo(p.x + cell * .37, p.y - cell * .16);
      ctx.moveTo(p.x + cell * .44, p.y - cell * .1);
      ctx.lineTo(p.x + cell * .37, p.y - cell * .04);
      ctx.stroke();
    } else if (tower.kind === "cannon") {
      ctx.strokeStyle = "#344655";
      ctx.lineWidth = cell * .16;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .09, p.y - cell * .13);
      ctx.lineTo(p.x + cell * .43, p.y - cell * .31);
      ctx.stroke();
      ctx.strokeStyle = "#ffb08d";
      ctx.lineWidth = cell * .085;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .28, p.y - cell * .23);
      ctx.lineTo(p.x + cell * .34, p.y - cell * .2);
      ctx.stroke();
      ctx.fillStyle = "#202f3b";
      ctx.beginPath();
      ctx.arc(p.x + cell * .44, p.y - cell * .32, cell * .08, 0, Math.PI * 2);
      ctx.fill();
    } else if (tower.kind === "frost") {
      ctx.strokeStyle = "#765a48";
      ctx.lineWidth = Math.max(2, cell * .055);
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .2, p.y + cell * .15);
      ctx.lineTo(p.x + cell * .34, p.y - cell * .32);
      ctx.stroke();
      ctx.fillStyle = "#a9ebff";
      ctx.strokeStyle = "#effcff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .34, p.y - cell * .43);
      ctx.lineTo(p.x + cell * .43, p.y - cell * .32);
      ctx.lineTo(p.x + cell * .34, p.y - cell * .21);
      ctx.lineTo(p.x + cell * .25, p.y - cell * .32);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      ctx.strokeStyle = "#69462d";
      ctx.lineWidth = Math.max(2, cell * .07);
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .17, p.y + cell * .12);
      ctx.lineTo(p.x + cell * .31, p.y - cell * .12);
      ctx.stroke();
      ctx.strokeStyle = "#e7edf1";
      ctx.lineWidth = Math.max(2, cell * .055);
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .29, p.y - cell * .09);
      ctx.lineTo(p.x + cell * .48, p.y - cell * .47);
      ctx.stroke();
      ctx.strokeStyle = "#fff6cb";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x + cell * .33, p.y - cell * .12);
      ctx.lineTo(p.x + cell * .45, p.y - cell * .39);
      ctx.stroke();
      if (tower.slash > 0) {
        ctx.globalAlpha = Math.min(1, tower.slash / .12);
        ctx.strokeStyle = "#fff0a8";
        ctx.lineWidth = Math.max(2, cell * .07);
        ctx.beginPath();
        ctx.arc(p.x + cell * .22, p.y + cell * .03, cell * .4, -1.15, .55);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPhotoPerson(centerX, feetY, personWidth, personHeight, portraitIndex, stride, direction, outfitColor) {
    const headBob = Math.abs(Math.sin(stride)) * personHeight * .06;
    ctx.save();
    ctx.translate(centerX, feetY - headBob);
    ctx.rotate(Math.sin(stride) * .065);
    ctx.scale(direction < 0 ? -1 : 1, 1);

    const legSwing = Math.sin(stride) * personWidth * .24;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#283442";
    ctx.lineWidth = Math.max(2, personWidth * .13);
    ctx.beginPath();
    ctx.moveTo(-personWidth * .13, -personHeight * .18);
    ctx.lineTo(-personWidth * .16 + legSwing, -personHeight * .045);
    ctx.moveTo(personWidth * .13, -personHeight * .18);
    ctx.lineTo(personWidth * .16 - legSwing, -personHeight * .045);
    ctx.stroke();
    ctx.strokeStyle = "#e7d6bd";
    ctx.lineWidth = Math.max(2, personWidth * .14);
    ctx.beginPath();
    ctx.moveTo(-personWidth * .16 + legSwing, -personHeight * .045);
    ctx.lineTo(-personWidth * .2 + legSwing, -personHeight * .025);
    ctx.moveTo(personWidth * .16 - legSwing, -personHeight * .045);
    ctx.lineTo(personWidth * .2 - legSwing, -personHeight * .025);
    ctx.stroke();
    ctx.strokeStyle = "#e5b391";
    ctx.lineWidth = Math.max(1.7, personWidth * .09);
    ctx.beginPath();
    ctx.moveTo(-personWidth * .29, -personHeight * .77);
    ctx.lineTo(-personWidth * .42 + legSwing * .4, -personHeight * .48);
    ctx.moveTo(personWidth * .29, -personHeight * .77);
    ctx.lineTo(personWidth * .42 - legSwing * .4, -personHeight * .48);
    ctx.stroke();

    ctx.fillStyle = outfitColor;
    ctx.strokeStyle = "rgba(23,39,50,.72)";
    ctx.lineWidth = Math.max(1, personWidth * .045);
    ctx.beginPath();
    ctx.moveTo(-personWidth * .2, -personHeight * .68);
    ctx.quadraticCurveTo(-personWidth * .34, -personHeight * .66, -personWidth * .43, -personHeight * .54);
    ctx.lineTo(-personWidth * .34, -personHeight * .2);
    ctx.quadraticCurveTo(0, -personHeight * .12, personWidth * .34, -personHeight * .2);
    ctx.lineTo(personWidth * .43, -personHeight * .54);
    ctx.quadraticCurveTo(personWidth * .34, -personHeight * .66, personWidth * .2, -personHeight * .68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.lineWidth = Math.max(1, personWidth * .035);
    ctx.beginPath();
    ctx.moveTo(0, -personHeight * .62);
    ctx.lineTo(0, -personHeight * .21);
    ctx.stroke();
    drawPhotoFace(ctx, 0, -personHeight * .8, personWidth, personHeight, portraitIndex);
    ctx.restore();
  }

  function drawPhotoFace(targetCtx, x, y, personWidth, personHeight, portraitIndex) {
    const portrait = portraits[portraitIndex % portraits.length];
    const faceSize = Math.max(22, Math.min(personWidth * .94, personHeight * .52));
    const faceWidth = faceSize * .86;
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.moveTo(x, y - faceSize * .5);
    targetCtx.bezierCurveTo(x + faceWidth * .43, y - faceSize * .5, x + faceWidth * .52, y - faceSize * .15, x + faceWidth * .44, y + faceSize * .2);
    targetCtx.quadraticCurveTo(x + faceWidth * .35, y + faceSize * .44, x, y + faceSize * .5);
    targetCtx.quadraticCurveTo(x - faceWidth * .35, y + faceSize * .44, x - faceWidth * .44, y + faceSize * .2);
    targetCtx.bezierCurveTo(x - faceWidth * .52, y - faceSize * .15, x - faceWidth * .43, y - faceSize * .5, x, y - faceSize * .5);
    targetCtx.closePath();
    targetCtx.clip();
    if (portrait.complete && portrait.naturalWidth) {
      const cropSize = Math.min(portrait.naturalWidth, portrait.naturalHeight) * .72;
      const sourceX = (portrait.naturalWidth - cropSize) / 2;
      const sourceY = (portrait.naturalHeight - cropSize) / 2;
      targetCtx.drawImage(portrait, sourceX, sourceY, cropSize, cropSize, x - faceWidth / 2, y - faceSize / 2, faceWidth, faceSize);
    } else {
      targetCtx.fillStyle = "#e6b994";
      targetCtx.fillRect(x - faceWidth / 2, y - faceSize / 2, faceWidth, faceSize);
    }
    targetCtx.restore();
    targetCtx.strokeStyle = "#fff1dc";
    targetCtx.lineWidth = Math.max(1.5, faceSize * .055);
    targetCtx.beginPath();
    targetCtx.moveTo(x, y - faceSize * .5);
    targetCtx.bezierCurveTo(x + faceWidth * .43, y - faceSize * .5, x + faceWidth * .52, y - faceSize * .15, x + faceWidth * .44, y + faceSize * .2);
    targetCtx.quadraticCurveTo(x + faceWidth * .35, y + faceSize * .44, x, y + faceSize * .5);
    targetCtx.quadraticCurveTo(x - faceWidth * .35, y + faceSize * .44, x - faceWidth * .44, y + faceSize * .2);
    targetCtx.bezierCurveTo(x - faceWidth * .52, y - faceSize * .15, x - faceWidth * .43, y - faceSize * .5, x, y - faceSize * .5);
    targetCtx.closePath();
    targetCtx.stroke();
  }

  function drawCardPortraits() {
    const portraitChoices = towerKinds.map(kind => heroPortraits[kind]);
    document.querySelectorAll(".portrait-card").forEach((portrait, index) => {
      const cardCtx = portrait.getContext("2d");
      const size = portrait.width;
      cardCtx.clearRect(0, 0, size, size);
      cardCtx.fillStyle = ["#315d53", "#624947", "#34566d", "#665a3c"][index];
      cardCtx.fillRect(0, 0, size, size);
      drawPhotoFace(cardCtx, size / 2, size / 2, size, size * 2, portraitChoices[index]);
    });
  }

  function drawEnemy(enemy) {
    const p = enemyPosition(enemy.progress);
    const r = cell * enemy.radius;
    const direction = enemyDirection(enemy.progress);
    const walk = enemy.walkPhase || 0;
    ctx.fillStyle = "rgba(22,31,34,.28)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 1.05, r * .85, r * .3, 0, 0, Math.PI * 2);
    ctx.fill();
    const bodyWidth = r * 2.5;
    const bodyHeight = r * 4;
    drawPhotoPerson(p.x, p.y + r * 1.02, bodyWidth, bodyHeight, enemy.portraitIndex, walk, direction, enemy.color);
    const healthBarWidth = r * 1.8;
    const healthBarHeight = Math.max(4, cell * .07);
    const healthBarY = p.y - r * .55;
    ctx.fillStyle = "rgba(20,33,45,.9)";
    ctx.fillRect(p.x - healthBarWidth / 2, healthBarY, healthBarWidth, healthBarHeight);
    ctx.fillStyle = "#ff626d";
    ctx.fillRect(p.x - healthBarWidth / 2, healthBarY, healthBarWidth * Math.max(0, enemy.hp / enemy.maxHp), healthBarHeight);
    ctx.strokeStyle = "rgba(255,255,255,.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x - healthBarWidth / 2, healthBarY, healthBarWidth, healthBarHeight);
    if (enemy.boss) {
      ctx.save();
      ctx.font = `900 ${Math.max(9, cell * .15)}px Nunito, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(38,18,18,.9)";
      ctx.strokeText(enemy.bossName, p.x, p.y - r * 3.65);
      ctx.fillStyle = enemy.bossName === "BOS TERAKHIR" ? "#ffcf5a" : "#fff0bc";
      ctx.fillText(enemy.bossName, p.x, p.y - r * 3.65);
      ctx.restore();
    }
    if (enemy.slow) {
      ctx.strokeStyle = "#a9ebff";
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function enemyDirection(progress) {
    let remaining = progress;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const segmentLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (remaining <= segmentLength) return b[0] === a[0] ? 1 : Math.sign(b[0] - a[0]);
      remaining -= segmentLength;
    }
    return 1;
  }

  function drawPlacementPreview(x, y, color = "#7de8b5") {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return;
    const kind = color === "#b18aff" ? p2Tower : selectedTower;
    const p = towerPosition({ x, y, kind });
    const valid = canBuild(x, y, kind);
    const stats = towerStats[kind];
    ctx.fillStyle = valid ? "rgba(119,227,180,.14)" : "rgba(255,105,110,.12)";
    ctx.strokeStyle = valid ? color : "#ff777f";
    ctx.lineWidth = 2;
    ctx.fillRect(offsetX + x * cell + 2, offsetY + y * cell + 2, cell - 4, cell - 4);
    ctx.strokeRect(offsetX + x * cell + 2, offsetY + y * cell + 2, cell - 4, cell - 4);
    if (valid) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = .35;
      ctx.beginPath();
      ctx.arc(p.x, p.y, stats.range * cell, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.globalAlpha = .68;
      drawPhotoPerson(p.x, p.y + cell * .32, cell * .7, cell * 1.2, heroPortraits[kind], 0, 0, stats.color);
      drawHeroWeapon({ kind }, p);
      ctx.restore();
    }
  }

  function positionP2Cursor() {
    const p = worldToScreen(towerPosition({ x: p2Cell.x, y: p2Cell.y, kind: p2Tower }));
    cursorEl.style.left = `${p.x}px`;
    cursorEl.style.top = `${p.y}px`;
  }

  function pointerToCanvas(event) {
    if (typeof canvas.getBoxQuads === "function") {
      const quad = canvas.getBoxQuads()[0];
      if (quad) {
        const xAxis = { x: quad.p2.x - quad.p1.x, y: quad.p2.y - quad.p1.y };
        const yAxis = { x: quad.p4.x - quad.p1.x, y: quad.p4.y - quad.p1.y };
        const point = { x: event.clientX - quad.p1.x, y: event.clientY - quad.p1.y };
        const determinant = xAxis.x * yAxis.y - xAxis.y * yAxis.x;
        if (determinant) {
          return {
            x: ((point.x * yAxis.y - point.y * yAxis.x) / determinant) * canvas.clientWidth,
            y: ((xAxis.x * point.y - xAxis.y * point.x) / determinant) * canvas.clientHeight
          };
        }
      }
    }

    const rect = canvas.getBoundingClientRect();
    if (window.matchMedia("(max-width: 820px) and (orientation: portrait)").matches) {
      const app = document.querySelector(".app");
      const toAppCoordinates = (x, y) => ({
        x: app.offsetWidth / 2 + y - window.innerHeight / 2,
        y: app.offsetHeight / 2 - x + window.innerWidth / 2
      });
      const corners = [
        toAppCoordinates(rect.left, rect.top),
        toAppCoordinates(rect.right, rect.top),
        toAppCoordinates(rect.left, rect.bottom),
        toAppCoordinates(rect.right, rect.bottom)
      ];
      const left = Math.min(...corners.map(point => point.x));
      const top = Math.min(...corners.map(point => point.y));
      const point = toAppCoordinates(event.clientX, event.clientY);
      return { x: point.x - left, y: point.y - top };
    }
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function canvasPointer(event) {
    const point = pointerToCanvas(event);
    if (event.type === "pointerdown" && (compactLandscape.matches || app.classList.contains("mobile-map-mode")) && cameraZoom > 1) {
      mapDrag = {
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        cameraX,
        cameraY,
        moved: false
      };
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (event.type === "pointermove" && mapDrag && event.pointerId === mapDrag.pointerId) {
      const dx = point.x - mapDrag.startX;
      const dy = point.y - mapDrag.startY;
      if (Math.hypot(dx, dy) > 5) mapDrag.moved = true;
      if (mapDrag.moved) {
        cameraX = mapDrag.cameraX + dx;
        cameraY = mapDrag.cameraY + dy;
        constrainCamera();
      }
    }
    const worldPoint = screenToWorld(point);
    const p = pointToCell(worldPoint.x, worldPoint.y);
    mouseCell = p;
    if (event.type === "pointerup" && mapDrag && event.pointerId === mapDrag.pointerId) {
      const wasDrag = mapDrag.moved;
      mapDrag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (!wasDrag && (gameMode === 1 || gameMode === 2)) buildTower(p.x, p.y, selectedTower, 1);
      draw();
      return;
    }
    if (event.type === "pointercancel" && mapDrag && event.pointerId === mapDrag.pointerId) {
      mapDrag = null;
      return;
    }
    if (event.type === "pointerdown" && (gameMode === 1 || gameMode === 2)) buildTower(p.x, p.y, selectedTower, 1);
    draw();
  }

  function onKey(event) {
    if (!active || gameMode !== 2) return;
    const key = event.key.toLowerCase();
    const moves = { w: [0,-1], a: [-1,0], s: [0,1], d: [1,0] };
    if (moves[key]) {
      event.preventDefault();
      p2Cell.x = Math.max(0, Math.min(cols - 1, p2Cell.x + moves[key][0]));
      p2Cell.y = Math.max(0, Math.min(rows - 1, p2Cell.y + moves[key][1]));
      positionP2Cursor();
    } else if (["1","2","3","4"].includes(key)) {
      p2Tower = towerKinds[Number(key) - 1];
      selectTower(p2Tower);
      setStatus(`Pemain 2 memilih ${towerName(p2Tower)}.`);
    } else if (key === "enter") {
      event.preventDefault();
      buildTower(p2Cell.x, p2Cell.y, p2Tower, 2);
    }
  }

  function selectTower(kind) {
    selectedTower = kind;
    mapHeroSelect.value = kind;
    document.querySelectorAll(".tower-card").forEach(card => card.classList.toggle("selected", card.dataset.tower === kind));
    if (compactLandscape.matches || document.fullscreenElement) setShopOpen(false);
  }

  function setMapMenuOpen(open) {
    app.classList.toggle("mobile-ui-open", open);
    mapMenuToggle.setAttribute("aria-expanded", String(open));
    mapMenuToggle.setAttribute("aria-label", open ? "Sembunyikan menu" : "Tampilkan menu");
    mapMenuToggle.textContent = open ? "✕" : "☰";
    if (!open) setShopOpen(false);
  }

  function setShopOpen(open) {
    shopPanel.classList.toggle("open", open);
    shopToggle.setAttribute("aria-expanded", String(open));
    shopToggle.textContent = open ? "✕ Tutup Hero" : "🧰 Pilih Hero";
  }

  function beep(frequency, duration) {
    if (!soundOn) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn("Audio tidak tersedia di browser ini.", error);
    }
  }

  function frame(time) {
    const dt = Math.min((time - lastTime) / 1000 || 0, .04);
    lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  document.querySelectorAll(".mode-card").forEach(button => button.addEventListener("click", () => startGame(Number(button.dataset.mode))));
  document.querySelectorAll(".tower-card").forEach(button => button.addEventListener("click", () => selectTower(button.dataset.tower)));
  waveButton.addEventListener("click", startWave);
  shopToggle.addEventListener("click", () => setShopOpen(!shopPanel.classList.contains("open")));
  mapMenuToggle.addEventListener("click", () => setMapMenuOpen(!app.classList.contains("mobile-ui-open")));
  fullscreenToggle.addEventListener("click", toggleFullscreen);
  document.getElementById("restartButton").addEventListener("click", restart);
  document.getElementById("playAgain").addEventListener("click", restart);
  document.getElementById("soundButton").addEventListener("click", event => {
    soundOn = !soundOn;
    event.currentTarget.textContent = soundOn ? "🔊" : "🔇";
    event.currentTarget.setAttribute("aria-label", soundOn ? "Matikan suara" : "Nyalakan suara");
    if (soundOn) beep(520, .06);
  });
  canvas.addEventListener("pointermove", canvasPointer);
  canvas.addEventListener("pointerdown", canvasPointer);
  canvas.addEventListener("pointerup", canvasPointer);
  canvas.addEventListener("pointercancel", canvasPointer);
  zoomOutButton.addEventListener("click", () => setCameraZoom(cameraZoom - .25));
  zoomInButton.addEventListener("click", () => setCameraZoom(cameraZoom + .25));
  document.getElementById("mapReset").addEventListener("click", resetCamera);
  mapHeroSelect.addEventListener("change", () => selectTower(mapHeroSelect.value));
  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", () => {
    const isFullscreen = Boolean(document.fullscreenElement);
    fullscreenToggle.setAttribute("aria-pressed", String(isFullscreen));
    fullscreenToggle.setAttribute("aria-label", isFullscreen ? "Keluar layar penuh" : "Masuk layar penuh");
    fullscreenToggle.title = isFullscreen ? "Keluar layar penuh" : "Layar penuh";
    resize();
    if (!document.fullscreenElement) {
      setMapMenuOpen(false);
      if (!mobileFullscreenFallback) app.classList.remove("mobile-map-mode");
      if (screen.orientation && typeof screen.orientation.unlock === "function") screen.orientation.unlock();
    }
  });
  drawCardPortraits();
  resize();
  updateStats();
  requestAnimationFrame(frame);
})();
