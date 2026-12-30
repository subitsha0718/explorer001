(() => {
  "use strict";

  // Logical game world dimensions (16:9 single-screen coordinate space)
  const CONFIG = Object.freeze({
    WIDTH: 960,
    HEIGHT: 540,
    MAX_DT: 0.05, // Clamp delta time (seconds) to avoid big simulation jumps
    FIXED_STEP: 1 / 60,
    GRID_SIZE: 48,
    PLAYER_RADIUS: 16,
    PLAYER_SPEED: 240,
    PLAYER_ACCEL: 14,
  });

  const GAME_STATES = Object.freeze({
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
  });

  // DOM references
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const stage = document.getElementById("canvasStage");

  const ui = {
    stateBadge: document.getElementById("stateBadge"),
    fpsReadout: document.getElementById("fpsReadout"),
    pauseBtn: document.getElementById("pauseBtn"),
    debugBtn: document.getElementById("debugBtn"),
    menuOverlay: document.getElementById("menuOverlay"),
    pauseOverlay: document.getElementById("pauseOverlay"),
    startBtn: document.getElementById("startBtn"),
    resumeBtn: document.getElementById("resumeBtn"),
    resetBtn: document.getElementById("resetBtn"),
  };

  // Input state
  const input = {
    keys: new Set(),
    pointer: { x: CONFIG.WIDTH / 2, y: CONFIG.HEIGHT / 2, down: false, active: false },
  };

  // Core game state
  const game = {
    state: GAME_STATES.MENU,
    debug: false,
    elapsedTime: 0,
    accumulator: 0,
    lastFrameTime: 0,
    rafId: null,
    fps: 60,
    fpsTimer: 0,
    frameCount: 0,
    dpr: 1,
    player: createInitialPlayer(),
  };

  function createInitialPlayer() {
    return {
      x: CONFIG.WIDTH / 2,
      y: CONFIG.HEIGHT / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: CONFIG.PLAYER_RADIUS,
      speed: CONFIG.PLAYER_SPEED,
      pulse: 0,
    };
  }

  // --- Lifecycle & Sizing ---

  function resize() {
    // Fit the 16:9 stage cleanly inside the viewport without scrolling
    const parent = stage.parentElement;
    const style = getComputedStyle(parent);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);

    const availW = Math.max(1, parent.clientWidth - padX);
    const availH = Math.max(1, parent.clientHeight - padY);
    const targetAspect = CONFIG.WIDTH / CONFIG.HEIGHT;

    let displayW = availW;
    let displayH = displayW / targetAspect;

    if (displayH > availH) {
      displayH = availH;
      displayW = displayH * targetAspect;
    }

    stage.style.width = `${Math.floor(displayW)}px`;
    stage.style.height = `${Math.floor(displayH)}px`;

    // Scale internal canvas backing store for sharp HiDPI rendering
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    game.dpr = dpr;
    canvas.width = Math.round(CONFIG.WIDTH * dpr);
    canvas.height = Math.round(CONFIG.HEIGHT * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setState(nextState) {
    game.state = nextState;

    const isMenu = nextState === GAME_STATES.MENU;
    const isPlaying = nextState === GAME_STATES.PLAYING;
    const isPaused = nextState === GAME_STATES.PAUSED;

    ui.menuOverlay.hidden = !isMenu;
    ui.pauseOverlay.hidden = !isPaused;
    ui.pauseBtn.hidden = isMenu;
    ui.pauseBtn.textContent = isPaused ? "Resume" : "Pause";
    ui.stateBadge.textContent = nextState.toUpperCase();

    if (isPlaying) {
      // Clear residual timing so resuming doesn't jump
      game.lastFrameTime = performance.now();
      game.accumulator = 0;
    }
  }

  function startGame() {
    if (game.state === GAME_STATES.MENU) {
      resetWorld();
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    } else if (game.state === GAME_STATES.PAUSED) {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    }
  }

  function togglePause() {
    if (game.state === GAME_STATES.PLAYING) {
      input.keys.clear();
      input.pointer.down = false;
      setState(GAME_STATES.PAUSED);
    } else if (game.state === GAME_STATES.PAUSED) {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    }
  }

  function resetWorld() {
    game.player = createInitialPlayer();
    game.elapsedTime = 0;
    game.accumulator = 0;
  }

  function toggleDebug() {
    game.debug = !game.debug;
    ui.debugBtn.setAttribute("aria-pressed", String(game.debug));
    ui.fpsReadout.hidden = !game.debug;
  }

  // --- Input Handling ---

  function getMoveAxis() {
    let x = 0;
    let y = 0;

    if (input.keys.has("ArrowLeft") || input.keys.has("KeyA")) x -= 1;
    if (input.keys.has("ArrowRight") || input.keys.has("KeyD")) x += 1;
    if (input.keys.has("ArrowUp") || input.keys.has("KeyW")) y -= 1;
    if (input.keys.has("ArrowDown") || input.keys.has("KeyS")) y += 1;

    // Normalize diagonal movement so speed is consistent in all directions
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }

    return { x, y };
  }

  function updatePointerCoords(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    input.pointer.x = ((event.clientX - rect.left) / rect.width) * CONFIG.WIDTH;
    input.pointer.y = ((event.clientY - rect.top) / rect.height) * CONFIG.HEIGHT;
    input.pointer.active = true;
  }

  function handleKeyDown(event) {
    const { code } = event;

    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      event.preventDefault();
    }

    if (code === "F3") {
      event.preventDefault();
      if (!event.repeat) toggleDebug();
      return;
    }

    if (!event.repeat) {
      if (code === "Escape" || code === "KeyP") {
        togglePause();
        return;
      }

      if (code === "KeyR" && game.state !== GAME_STATES.MENU) {
        resetWorld();
        if (game.state === GAME_STATES.PAUSED) {
          setState(GAME_STATES.PLAYING);
        }
        return;
      }

      if ((code === "Enter" || code === "Space") && game.state === GAME_STATES.MENU) {
        startGame();
        return;
      }
    }

    input.keys.add(code);
  }

  function handleKeyUp(event) {
    input.keys.delete(event.code);
  }

  function handleWindowBlur() {
    input.keys.clear();
    input.pointer.down = false;
  }

  function handleVisibilityChange() {
    if (document.hidden && game.state === GAME_STATES.PLAYING) {
      togglePause();
    }
  }

  // --- Simulation Update ---

  function update(dt) {
    game.elapsedTime += dt;

    const p = game.player;
    const axis = getMoveAxis();
    const targetVx = axis.x * p.speed;
    const targetVy = axis.y * p.speed;

    // Smooth exponential velocity damping/acceleration
    const blend = 1 - Math.exp(-CONFIG.PLAYER_ACCEL * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Clamp player within the single-screen world bounds
    const margin = p.radius + 8;
    p.x = Math.max(margin, Math.min(CONFIG.WIDTH - margin, p.x));
    p.y = Math.max(margin, Math.min(CONFIG.HEIGHT - margin, p.y));

    const speedSq = p.vx * p.vx + p.vy * p.vy;
    if (speedSq > 25) {
      p.angle = Math.atan2(p.vy, p.vx);
    }

    p.pulse += dt * (2.5 + Math.min(speedSq / 25000, 3));
  }

  // --- Rendering ---

  function renderBackground() {
    const grad = ctx.createRadialGradient(
      CONFIG.WIDTH * 0.5,
      CONFIG.HEIGHT * 0.45,
      40,
      CONFIG.WIDTH * 0.5,
      CONFIG.HEIGHT * 0.5,
      CONFIG.WIDTH * 0.65
    );
    grad.addColorStop(0, "#162436");
    grad.addColorStop(1, "#0d1520");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Subtle reference grid for spatial orientation
    const step = CONFIG.GRID_SIZE;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = step; x < CONFIG.WIDTH; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, CONFIG.HEIGHT);
    }
    for (let y = step; y < CONFIG.HEIGHT; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(CONFIG.WIDTH, y + 0.5);
    }
    ctx.stroke();

    // Inner playable boundary frame
    ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, CONFIG.WIDTH - 16, CONFIG.HEIGHT - 16);
  }

  function renderPlayer() {
    const p = game.player;
    const haloRadius = p.radius + 10 + Math.sin(p.pulse) * 3;

    // Soft ambient halo
    const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, haloRadius * 1.6);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.34)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, haloRadius * 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Explorer marker triangle inside a crisp circle body
    ctx.fillStyle = "#0ea5e9";
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Heading indicator chevron
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(p.radius * 0.58, 0);
    ctx.lineTo(-p.radius * 0.3, -p.radius * 0.42);
    ctx.lineTo(-p.radius * 0.1, 0);
    ctx.lineTo(-p.radius * 0.3, p.radius * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function renderDebugOverlay() {
    if (!game.debug) return;

    const p = game.player;
    const lines = [
      `World: ${CONFIG.WIDTH}x${CONFIG.HEIGHT} @ ${game.dpr}x DPR`,
      `State: ${game.state}`,
      `FPS: ${Math.round(game.fps)}`,
      `Player: (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
      `Vel: (${p.vx.toFixed(1)}, ${p.vy.toFixed(1)})`,
      `Pointer: (${input.pointer.x.toFixed(0)}, ${input.pointer.y.toFixed(0)})`,
    ];

    ctx.save();
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    const lineHeight = 18;
    const boxWidth = 248;
    const boxHeight = lines.length * lineHeight + 16;
    const x = 14;
    const y = CONFIG.HEIGHT - boxHeight - 14;

    ctx.fillStyle = "rgba(7, 11, 17, 0.78)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, boxWidth, boxHeight);
    ctx.strokeRect(x + 0.5, y + 0.5, boxWidth - 1, boxHeight - 1);

    ctx.fillStyle = "#bae6fd";
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 10, y + 20 + idx * lineHeight);
    });
    ctx.restore();
  }

  function render() {
    renderBackground();
    renderPlayer();
    renderDebugOverlay();
  }

  // --- Main Game Loop ---

  function loop(now) {
    const rawDt = (now - game.lastFrameTime) / 1000;
    game.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), CONFIG.MAX_DT);

    // Smooth FPS readout update
    game.fpsTimer += dt;
    game.frameCount += 1;
    if (game.fpsTimer >= 0.25) {
      game.fps = game.frameCount / game.fpsTimer;
      game.frameCount = 0;
      game.fpsTimer = 0;
      if (game.debug) {
        ui.fpsReadout.textContent = `${Math.round(game.fps)} FPS`;
      }
    }

    if (game.state === GAME_STATES.PLAYING) {
      game.accumulator += dt;
      while (game.accumulator >= CONFIG.FIXED_STEP) {
        update(CONFIG.FIXED_STEP);
        game.accumulator -= CONFIG.FIXED_STEP;
      }
    }

    render();
    game.rafId = requestAnimationFrame(loop);
  }

  // --- Initialization ---

  function bindEvents() {
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    canvas.addEventListener("pointermove", updatePointerCoords);
    canvas.addEventListener("pointerdown", (e) => {
      updatePointerCoords(e);
      input.pointer.down = true;
      canvas.focus();
    });
    window.addEventListener("pointerup", () => {
      input.pointer.down = false;
    });

    ui.startBtn.addEventListener("click", startGame);
    ui.resumeBtn.addEventListener("click", () => {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    });
    ui.pauseBtn.addEventListener("click", togglePause);
    ui.resetBtn.addEventListener("click", () => {
      resetWorld();
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    });
    ui.debugBtn.addEventListener("click", toggleDebug);
  }

  function init() {
    canvas.setAttribute("tabindex", "0");
    resize();
    bindEvents();
    setState(GAME_STATES.MENU);
    render();
    game.lastFrameTime = performance.now();
    game.rafId = requestAnimationFrame(loop);
  }

  init();
})();
