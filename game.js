(() => {
  "use strict";

  // Logical game world dimensions (16:9 single-screen coordinate space)
  const CONFIG = Object.freeze({
    WIDTH: 960,
    HEIGHT: 540,
    MAX_DT: 0.05, // Clamp delta time (seconds) to avoid big simulation jumps
    FIXED_STEP: 1 / 60,
    PLAYER_RADIUS: 14,
    PLAYER_COLLIDER_RADIUS: 9.5,
    PLAYER_FOOT_OFFSET_Y: 6,
    PLAYER_SPEED: 225,
    PLAYER_ACCEL: 16,
    PLAYER_DECEL: 18,
    PLAYER_STOP_SPEED: 2,
    DUST_COUNT: 48,
    EMBER_COUNT: 18,
  });

  const GAME_STATES = Object.freeze({
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
    TIME_UP: "timeup",
    COMPLETE: "complete",
  });

  // Level metadata & scoring rules (Level 1 has no time pressure)
  const LEVEL_CONFIG = Object.freeze({
    number: 1,
    name: "Sunken Sanctum",
    timeLimit: null, // Relaxed exploration — no countdown timer in Level 1
    scorePerZone: 50,
    scorePerChamber: 100,
    scorePerClue: 75,
    scorePerArtifact: 250,
    artifactPickupRadius: 30,
    clueInteractRadius: 56,
    clueAutoCloseRadius: 84,
  });

  // Ancient inscriptions & mysterious symbols the explorer can investigate
  const CLUES = Object.freeze([
    {
      id: "plaza_sundial",
      symbol: "compass",
      x: 480,
      y: 278,
      title: "Sundial Inscription",
      text: "\"Walk the true route around the plaza: begin at the Watcher's Eye (West), rise to the Monolith (North), cross to the Diamond (East), and return to the Sundial (South).\"",
    },
    {
      id: "north_monolith",
      symbol: "monolith",
      cipherIndex: 2,
      cipherLabel: "N",
      x: 480,
      y: 122,
      title: "Monolith of Echoes",
      text: "\"[Cipher II/IV] 2nd Step: Ascend to the MONOLITH in the NORTH. Three luminous shards sleep behind fractured walls.\"",
    },
    {
      id: "west_glyph",
      symbol: "eye",
      cipherIndex: 1,
      cipherLabel: "W",
      x: 150,
      y: 238,
      title: "Watcher's Rune",
      text: "\"[Cipher I/IV] 1st Step: Begin where the Eye watches from the WEST. Beyond the breach lies the sunken sanctum.\"",
    },
    {
      id: "east_glyph",
      symbol: "diamond",
      cipherIndex: 3,
      cipherLabel: "E",
      x: 806,
      y: 244,
      title: "Reliquary Mark",
      text: "\"[Cipher III/IV] 3rd Step: Cross to the DIAMOND in the EAST. Inside silent obsidian, the jade shard endures.\"",
    },
    {
      id: "sw_fissure",
      symbol: "spiral",
      cipherIndex: 4,
      cipherLabel: "S",
      x: 252,
      y: 441,
      title: "Cracked Fissure Sigil",
      text: "\"[Cipher IV/IV] 4th Step: Close the ring at the SUNDIAL to the SOUTH. Cold mist curls through the broken masonry.\"",
    },
    {
      id: "vault_seal",
      symbol: "key",
      x: 812,
      y: 382,
      title: "Sealed Vault Inscription",
      text: "\"A hairline seam hums beneath the dust: 'Only the united radiance of all three relics wakes this door.'\"",
    },
  ]);

  // Crisp inline SVG glyphs matching the canvas-drawn clue symbols
  const CLUE_SVG_ICONS = Object.freeze({
    compass:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><polygon points="12 7 14 12 12 17 10 12" fill="currentColor" stroke="none"/></svg>',
    monolith:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20V8l5-4 5 4v12Z"/><path d="M12 9v7M9.5 12h5"/></svg>',
    eye:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>',
    diamond:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 20 12 12 21 4 12"/><polygon points="12 8 16 12 12 16 8 12" fill="currentColor" stroke="none"/></svg>',
    spiral:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 12a2 2 0 1 0 2-2 4 4 0 1 0-4 4 6 6 0 1 0 6-6 8 8 0 0 0-8 8"/></svg>',
    key:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/></svg>',
  });

  // Named exploration zones covering main wings and the 3 hidden chambers
  const EXPLORATION_ZONES = Object.freeze([
    { id: "entrance", label: "ENTRANCE", x: 378, y: 400, w: 204, h: 132, isChamber: false },
    { id: "plaza", label: "PLAZA", x: 368, y: 174, w: 224, h: 208, isChamber: false },
    { id: "shrine", label: "NORTH SHRINE", x: 360, y: 34, w: 240, h: 140, isChamber: false },
    { id: "west_wing", label: "WEST WING", x: 34, y: 220, w: 334, h: 130, isChamber: false },
    { id: "east_wing", label: "EAST WING", x: 592, y: 228, w: 334, h: 174, isChamber: false },
    { id: "nw_sanctum", label: "NW SANCTUM", x: 34, y: 34, w: 196, h: 162, isChamber: true },
    { id: "ne_reliquary", label: "NE RELIQUARY", x: 730, y: 34, w: 196, h: 170, isChamber: true },
    { id: "sw_alcove", label: "SW ALCOVE", x: 34, y: 374, w: 174, h: 132, isChamber: true },
  ]);

  // Centralized ancient ruin layout (reusable for future collisions & discovery triggers)
  const RUIN = Object.freeze({
    spawn: { x: 480, y: 474, angle: -Math.PI / 2, facing: "up" },
    plaza: { x: 480, y: 278, outerRadius: 100, innerRadius: 56 },
    hiddenChambers: [
      {
        id: "nw_sanctum",
        x: 34,
        y: 34,
        w: 196,
        h: 162,
        seal: { x: 112, y: 108, r: 34 },
        door: { x: 148, y: 204, w: 62, h: 18 },
        color: [64, 224, 208],
      },
      {
        id: "ne_reliquary",
        x: 730,
        y: 34,
        w: 196,
        h: 170,
        seal: { x: 842, y: 106, r: 32 },
        door: { x: 806, y: 210, w: 58, h: 18 },
        color: [94, 234, 212],
      },
      {
        id: "sw_alcove",
        x: 34,
        y: 374,
        w: 174,
        h: 132,
        seal: { x: 110, y: 440, r: 26 },
        door: { x: 214, y: 440, w: 18, h: 50 },
        color: [103, 232, 249],
      },
    ],
    // Sealed mysterious rune door carved into the SE wall
    sealedVault: { x: 764, y: 426, w: 96, h: 80, seamX: 812, seamY: 466 },
    // Ancient carved monolith altar on the northern sanctuary wall
    monolith: { x: 480, y: 66, w: 86, h: 42 },
    // Perimeter and mysterious interior walls (x, y, w, h, height, hasRunes)
    walls: [
      // Outer perimeter walls
      { x: 0, y: 0, w: 960, h: 34, height: 22, runes: true },
      { x: 0, y: 34, w: 34, h: 506, height: 20, runes: false },
      { x: 926, y: 34, w: 34, h: 506, height: 20, runes: false },
      { x: 0, y: 506, w: 406, h: 34, height: 20, runes: false },
      { x: 554, y: 506, w: 406, h: 34, height: 20, runes: false },

      // NW Hidden Chamber walls (leaving concealed breach at x: 118..180)
      { x: 230, y: 34, w: 28, h: 162, height: 22, runes: true },
      { x: 34, y: 196, w: 84, h: 24, height: 20, runes: true },
      { x: 180, y: 196, w: 78, h: 24, height: 20, runes: false },

      // NE Hidden Chamber walls (leaving narrow cracked archway at x: 778..834)
      { x: 702, y: 34, w: 28, h: 170, height: 22, runes: true },
      { x: 702, y: 204, w: 76, h: 24, height: 20, runes: false },
      { x: 834, y: 204, w: 92, h: 24, height: 20, runes: true },

      // SW Hidden Alcove walls (leaving shadowed fissure at y: 416..466)
      { x: 34, y: 350, w: 198, h: 24, height: 20, runes: true },
      { x: 208, y: 374, w: 24, h: 42, height: 20, runes: false },
      { x: 208, y: 466, w: 24, h: 40, height: 20, runes: false },

      // Ruined sanctuary interior flank walls framing the central plaza
      { x: 312, y: 132, w: 92, h: 22, height: 16, runes: true },
      { x: 556, y: 132, w: 92, h: 22, height: 16, runes: true },
      { x: 312, y: 398, w: 66, h: 22, height: 14, runes: false },
      { x: 582, y: 398, w: 66, h: 22, height: 14, runes: false },

      // SE Mysterious Vault partition
      { x: 734, y: 402, w: 156, h: 24, height: 22, runes: true },
      { x: 734, y: 426, w: 26, h: 80, height: 20, runes: false },
      { x: 864, y: 426, w: 26, h: 80, height: 20, runes: false },
    ],
    // Broken pillars: (x, y, radius, height, brokenStyle, fallenDrumAngle?)
    pillars: [
      // South entrance avenue colonnade
      { x: 394, y: 472, r: 17, h: 36, seed: 11, fallen: { dx: -30, dy: -8, len: 28, ang: -0.42 } },
      { x: 566, y: 472, r: 17, h: 22, seed: 12, fallen: { dx: 26, dy: -16, len: 30, ang: 0.58 } },
      { x: 396, y: 394, r: 15, h: 18, seed: 13 },
      { x: 564, y: 394, r: 15, h: 30, seed: 14, fallen: { dx: 30, dy: 14, len: 22, ang: -0.3 } },

      // Central sanctuary plaza ring pillars
      { x: 368, y: 222, r: 16, h: 40, seed: 21 },
      { x: 592, y: 222, r: 16, h: 16, seed: 22, fallen: { dx: 32, dy: -10, len: 32, ang: 0.25 } },
      { x: 368, y: 334, r: 16, h: 20, seed: 23, fallen: { dx: -28, dy: 18, len: 26, ang: 0.72 } },
      { x: 592, y: 334, r: 16, h: 34, seed: 24 },

      // North monolith shrine guardian pillars
      { x: 416, y: 128, r: 15, h: 34, seed: 31 },
      { x: 544, y: 128, r: 15, h: 24, seed: 32, fallen: { dx: 28, dy: 12, len: 24, ang: -0.55 } },

      // Hidden chamber threshold markers
      { x: 96, y: 244, r: 13, h: 22, seed: 41 },
      { x: 204, y: 244, r: 13, h: 12, seed: 42, fallen: { dx: 22, dy: 16, len: 20, ang: 0.4 } },
      { x: 754, y: 252, r: 13, h: 14, seed: 43, fallen: { dx: -24, dy: 14, len: 22, ang: -0.38 } },
      { x: 858, y: 252, r: 13, h: 28, seed: 44 },

      // Outer wing ruins
      { x: 292, y: 324, r: 14, h: 14, seed: 51 },
      { x: 668, y: 324, r: 14, h: 26, seed: 52, fallen: { dx: 26, dy: 10, len: 24, ang: 0.18 } },
      { x: 710, y: 454, r: 13, h: 20, seed: 53 },
    ],
    // Warm flickering stone braziers
    braziers: [
      { x: 424, y: 486, phase: 0.2 },
      { x: 536, y: 486, phase: 2.1 },
      { x: 410, y: 204, phase: 1.4 },
      { x: 550, y: 204, phase: 3.7 },
      { x: 410, y: 350, phase: 4.5 },
      { x: 550, y: 350, phase: 5.8 },
    ],
    // Interactive/solid environmental props shared by renderer and collision system
    props: [
      // NW Sanctum Vault
      { kind: "chest", chamber: "nw_sanctum", x: 58, y: 60, w: 30, h: 18 },
      { kind: "urn", chamber: "nw_sanctum", x: 188, y: 70, r: 6.5 },
      { kind: "plinth", chamber: "nw_sanctum", x: 102, y: 98, w: 20, h: 20 },
      // NE Reliquary Crypt
      { kind: "altar", chamber: "ne_reliquary", x: 758, y: 56, w: 36, h: 70 },
      { kind: "urn", chamber: "ne_reliquary", x: 892, y: 162, r: 6.5 },
      { kind: "plinth", chamber: "ne_reliquary", x: 832, y: 96, w: 20, h: 20 },
      // SW Collapsed Alcove
      { kind: "chest", chamber: "sw_alcove", x: 62, y: 466, w: 28, h: 16 },
      { kind: "urn", chamber: "sw_alcove", x: 164, y: 404, r: 6.5 },
      { kind: "plinth", chamber: "sw_alcove", x: 100, y: 430, w: 20, h: 20 },
    ],
    // Diagonal volumetric moonlight beams entering from ceiling fractures
    lightShafts: [
      { x: 245, y: 0, width: 118, alpha: 0.055, skew: 195 },
      { x: 450, y: 0, width: 152, alpha: 0.075, skew: 215 },
      { x: 668, y: 0, width: 96, alpha: 0.045, skew: 185 },
    ],
  });

  // Precompute unified static colliders once from the RUIN layout
  function buildRuinColliders() {
    const list = [];

    // Walls (perimeter, hidden chambers, interior flanks, vault partition)
    RUIN.walls.forEach((w) => {
      list.push({ shape: "rect", category: "wall", x: w.x, y: w.y, w: w.w, h: w.h });
    });

    // Northern monolith dais
    const m = RUIN.monolith;
    list.push({
      shape: "rect",
      category: "monolith",
      x: m.x - m.w / 2 - 8,
      y: m.y - m.h / 2 + 4,
      w: m.w + 16,
      h: m.h + 14,
    });

    // SE sealed stone double doors
    const v = RUIN.sealedVault;
    list.push({ shape: "rect", category: "vault", x: v.x, y: v.y, w: v.w, h: v.h });

    // Broken upright pillars & fallen fluted column drums (oriented capsules)
    RUIN.pillars.forEach((p) => {
      list.push({
        shape: "circle",
        category: "pillar",
        x: p.x,
        y: p.y,
        r: p.r * 0.96,
      });

      if (p.fallen) {
        const fx = p.x + p.fallen.dx;
        const fy = p.y + p.fallen.dy;
        const half = Math.max(1, p.fallen.len / 2 - p.r * 0.65);
        const ux = Math.cos(p.fallen.ang);
        const uy = Math.sin(p.fallen.ang);
        list.push({
          shape: "capsule",
          category: "drum",
          ax: fx - ux * half,
          ay: fy - uy * half,
          bx: fx + ux * half,
          by: fy + uy * half,
          r: p.r * 0.72,
        });
      }
    });

    // Iron-and-fire stone braziers
    RUIN.braziers.forEach((b) => {
      list.push({ shape: "circle", category: "brazier", x: b.x, y: b.y, r: 9.5 });
    });

    // Hidden chamber environmental props (chests, altar, urns, relic plinths)
    RUIN.props.forEach((prop) => {
      if (prop.kind === "urn") {
        list.push({ shape: "circle", category: "prop", x: prop.x, y: prop.y, r: prop.r });
      } else {
        list.push({
          shape: "rect",
          category: "prop",
          x: prop.x,
          y: prop.y,
          w: prop.w,
          h: prop.h,
        });
      }
    });

    return list;
  }

  const RUIN_COLLIDERS = buildRuinColliders();

  // Deterministic PRNG (Mulberry32) so stone textures stay consistent every frame
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // DOM references
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const stage = document.getElementById("canvasStage");

  // Offscreen static cache for the ancient ruin environment
  const ruinCanvas = document.createElement("canvas");
  const ruinCtx = ruinCanvas.getContext("2d");

  const ui = {
    levelValue: document.getElementById("levelValue"),
    scoreValue: document.getElementById("scoreValue"),
    artifactsPill: document.getElementById("artifactsPill"),
    artifactsValue: document.getElementById("artifactsValue"),
    artifactGems: Array.from(document.querySelectorAll("#artifactSlots .artifact-gem")),
    cluesPill: document.getElementById("cluesPill"),
    cluesValue: document.getElementById("cluesValue"),
    cluePanel: document.getElementById("cluePanel"),
    clueGlyph: document.getElementById("clueGlyph"),
    clueTitle: document.getElementById("clueTitle"),
    clueBadge: document.getElementById("clueBadge"),
    clueText: document.getElementById("clueText"),
    clueProgress: document.getElementById("clueProgress"),
    clueCloseBtn: document.getElementById("clueCloseBtn"),
    timerPill: document.getElementById("timerPill"),
    timeValue: document.getElementById("timeValue"),
    explorePill: document.getElementById("explorePill"),
    explorationStatus: document.getElementById("explorationStatus"),
    explorationPercent: document.getElementById("explorationPercent"),
    explorationFill: document.getElementById("explorationFill"),
    fpsReadout: document.getElementById("fpsReadout"),
    pauseBtn: document.getElementById("pauseBtn"),
    debugBtn: document.getElementById("debugBtn"),
    muteBtn: document.getElementById("muteBtn"),
    inventoryBtn: document.getElementById("inventoryBtn"),
    inventoryPanel: document.getElementById("inventoryPanel"),
    inventoryCount: document.getElementById("inventoryCount"),
    inventoryGrid: document.getElementById("inventoryGrid"),
    inventoryDetailIcon: document.getElementById("inventoryDetailIcon"),
    inventoryDetailName: document.getElementById("inventoryDetailName"),
    inventoryDetailMeta: document.getElementById("inventoryDetailMeta"),
    inventoryDetailDesc: document.getElementById("inventoryDetailDesc"),
    inventoryCloseBtn: document.getElementById("inventoryCloseBtn"),
    tutorialBanner: document.getElementById("tutorialBanner"),
    tutorialDismissBtn: document.getElementById("tutorialDismissBtn"),
    menuOverlay: document.getElementById("menuOverlay"),
    pauseOverlay: document.getElementById("pauseOverlay"),
    endOverlay: document.getElementById("endOverlay"),
    endTitle: document.getElementById("endTitle"),
    endSubtitle: document.getElementById("endSubtitle"),
    endScore: document.getElementById("endScore"),
    endArtifacts: document.getElementById("endArtifacts"),
    endClues: document.getElementById("endClues"),
    endExplored: document.getElementById("endExplored"),
    bdArtifacts: document.getElementById("bdArtifacts"),
    bdClues: document.getElementById("bdClues"),
    bdExploration: document.getElementById("bdExploration"),
    bdCompletion: document.getElementById("bdCompletion"),
    endAchievements: document.getElementById("endAchievements"),
    startBtn: document.getElementById("startBtn"),
    resumeBtn: document.getElementById("resumeBtn"),
    resetBtn: document.getElementById("resetBtn"),
    pauseMenuBtn: document.getElementById("pauseMenuBtn"),
    endMenuBtn: document.getElementById("endMenuBtn"),
    nextLevelBtn: document.getElementById("nextLevelBtn"),
    playAgainBtn: document.getElementById("playAgainBtn"),
  };

  // Input state (tracks press order per axis for snappy opposing-key reversal)
  const input = {
    keys: new Set(),
    axisXStack: [],
    axisYStack: [],
    pointer: { x: CONFIG.WIDTH / 2, y: CONFIG.HEIGHT / 2, down: false, active: false },
  };

  // Key-to-direction lookup for both WASD and Arrow keys
  const MOVE_KEY_MAP = Object.freeze({
    KeyA: { axis: "x", dir: -1 },
    ArrowLeft: { axis: "x", dir: -1 },
    KeyD: { axis: "x", dir: 1 },
    ArrowRight: { axis: "x", dir: 1 },
    KeyW: { axis: "y", dir: -1 },
    ArrowUp: { axis: "y", dir: -1 },
    KeyS: { axis: "y", dir: 1 },
    ArrowDown: { axis: "y", dir: 1 },
  });

  // Atmospheric particle pools
  const atmosphere = {
    dust: createDustMotes(),
    embers: createEmbers(),
  };

  // Inline SVG icons for the ivory inventory panel
  const ARTIFACT_SVG_ICONS = Object.freeze({
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4.2" fill="currentColor" fill-opacity="0.22"/><path d="M12.2 12H21M17.5 12v3.2M20.2 12v2.4"/></svg>',
    crystal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="12 2.5 19.5 12 12 21.5 4.5 12" fill="currentColor" fill-opacity="0.22"/><polygon points="12 7 15.5 12 12 17 8.5 12" fill="currentColor"/></svg>',
    relic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><circle cx="12" cy="4.5" r="1.4" fill="currentColor"/><circle cx="19.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="19.5" r="1.4" fill="currentColor"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor"/></svg>',
    locked: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7" stroke-dasharray="3 3"/><path d="M9.8 9.8a2.2 2.2 0 1 1 3.5 1.8c-.8.5-1.3.9-1.3 1.9M12 16.5h.01"/></svg>',
  });

  // Core game state
  const game = {
    state: GAME_STATES.MENU,
    debug: false,
    tutorialDismissed: false,
    inventoryOpen: false,
    selectedArtifactId: null,
    level: LEVEL_CONFIG.number,
    score: 0,
    timeRemaining: LEVEL_CONFIG.timeLimit,
    artifacts: createInitialArtifacts(),
    gates: createInitialGates(),
    nearbyGateId: null,
    routePuzzle: createInitialRoutePuzzle(),
    hiddenPathActive: false,
    secretPassageOpen: false,
    hazards: createInitialHazards(1),
    discoveredClues: new Set(),
    nearbyClueId: null,
    activeClueId: null,
    visitedZones: new Set(["entrance"]),
    currentZoneLabel: "ENTRANCE",
    hudSyncTimer: 0,
    pickupBursts: [],
    floatingPopups: [],
    elapsedTime: 0,
    ambientTime: 0,
    accumulator: 0,
    lastFrameTime: 0,
    rafId: null,
    fps: 60,
    fpsTimer: 0,
    frameCount: 0,
    dpr: 1,
    player: createInitialPlayer(),
  };

  // Level 1 Exit Gate positioned before the Northern Monolith Shrine
  const EXIT_GATE = Object.freeze({
    x: 480,
    y: 104,
    radius: 24,
  });

  // Route Discovery pathway puzzle: step on the 4 plaza rune stones in clue order
  const ROUTE_SEQUENCE = Object.freeze(["west", "north", "east", "south"]);

  function updateExitGate(p) {
    if (game.state !== GAME_STATES.PLAYING) return;
    const dx = p.x - EXIT_GATE.x;
    const dy = p.y - EXIT_GATE.y;
    if (dx * dx + dy * dy <= (EXIT_GATE.radius + 6) * (EXIT_GATE.radius + 6)) {
      if (game.routePuzzle && game.routePuzzle.solved) {
        game.score += 500;
        spawnPickupBurst(EXIT_GATE.x, EXIT_GATE.y, [251, 191, 36]);
        clearMovementInput();
        setState(GAME_STATES.COMPLETE);
      }
    }
  }

  function renderExitGate() {
    const t = game.ambientTime;
    const isOpen = Boolean(game.routePuzzle && game.routePuzzle.solved);
    const pulse = 0.72 + Math.sin(t * (isOpen ? 3.8 : 1.6)) * 0.28;

    ctx.save();
    ctx.translate(EXIT_GATE.x, EXIT_GATE.y);

    // Outer ambient glow
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, EXIT_GATE.radius * 1.9);
    if (isOpen) {
      glow.addColorStop(0, `rgba(251, 191, 36, ${0.58 * pulse})`);
      glow.addColorStop(0.5, `rgba(94, 234, 212, ${0.28 * pulse})`);
      glow.addColorStop(1, "rgba(94, 234, 212, 0)");
    } else {
      glow.addColorStop(0, `rgba(148, 163, 184, ${0.18 * pulse})`);
      glow.addColorStop(1, "rgba(148, 163, 184, 0)");
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, EXIT_GATE.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Portal ring
    ctx.strokeStyle = isOpen ? "#fde047" : "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = isOpen ? 2.4 : 1.5;
    ctx.setLineDash(isOpen ? [] : [5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, EXIT_GATE.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Swirling inner ring when unlocked by solving the plaza route
    if (isOpen) {
      ctx.save();
      ctx.rotate(t * 1.4);
      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, EXIT_GATE.radius * 0.65, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    }

    // Floating status label
    const label = isOpen ? "EXIT OPEN — STEP IN" : "EXIT SEALED (SOLVE ROUTE)";
    ctx.font = "700 10px system-ui, -apple-system, sans-serif";
    const textW = ctx.measureText(label).width;
    const py = -EXIT_GATE.radius - 14 + Math.sin(t * 3.2) * 1.5;
    ctx.fillStyle = "rgba(8, 13, 19, 0.88)";
    ctx.strokeStyle = isOpen ? "rgba(251, 191, 36, 0.9)" : "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 1.1;
    drawRoundedRectPath(ctx, -textW / 2 - 7, py - 9, textW + 14, 18, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isOpen ? "#fef08a" : "#cbd5e1";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, py + 0.5);

    ctx.restore();
  }

  function createInitialRoutePuzzle() {
    return {
      solved: false,
      stepIndex: 0,
      activeNodeId: null,
      wrongFlashTimer: 0,
      wrongNodeId: null,
      nodes: [
        { id: "west", label: "West", symbol: "eye", x: 414, y: 278, r: 17, lit: false },
        { id: "north", label: "North", symbol: "monolith", x: 480, y: 212, r: 17, lit: false },
        { id: "east", label: "East", symbol: "diamond", x: 546, y: 278, r: 17, lit: false },
        { id: "south", label: "South", symbol: "compass", x: 480, y: 344, r: 17, lit: false },
      ],
    };
  }

  function updateRoutePuzzle(p, dt) {
    const rp = game.routePuzzle;
    if (!rp) return;

    if (rp.wrongFlashTimer > 0) {
      rp.wrongFlashTimer = Math.max(0, rp.wrongFlashTimer - dt);
      if (rp.wrongFlashTimer === 0) rp.wrongNodeId = null;
    }

    if (rp.solved) return;

    // Check which rune stone (if any) the explorer is standing on
    let current = null;
    for (let i = 0; i < rp.nodes.length; i++) {
      const n = rp.nodes[i];
      const dx = p.x - n.x;
      const dy = p.y - n.y;
      if (dx * dx + dy * dy <= (n.r + 7) * (n.r + 7)) {
        current = n;
        break;
      }
    }

    if (!current) {
      rp.activeNodeId = null;
      return;
    }

    // Trigger only once per step-on
    if (rp.activeNodeId === current.id) return;
    rp.activeNodeId = current.id;

    // Ignore already-lit nodes so backtracking doesn't break progress
    if (current.lit) return;

    const expectedId = ROUTE_SEQUENCE[rp.stepIndex];
    if (current.id === expectedId) {
      current.lit = true;
      rp.stepIndex += 1;
      spawnPickupBurst(current.x, current.y, [94, 234, 212]);

      if (rp.stepIndex >= ROUTE_SEQUENCE.length) {
        rp.solved = true;
        game.score += 300;
        game.floatingPopups.push({
          x: RUIN.plaza.x,
          y: RUIN.plaza.y - 34,
          text: "Route Discovered! +300",
          color: [251, 191, 36],
          life: 0,
          maxLife: 1.8,
        });
        bumpHudPill(ui.scoreValue.parentElement);
        syncHud();
      } else {
        game.score += 50;
        game.floatingPopups.push({
          x: current.x,
          y: current.y - 18,
          text: `Route ${rp.stepIndex}/4: ${current.label}`,
          color: [94, 234, 212],
          life: 0,
          maxLife: 1.0,
        });
        bumpHudPill(ui.scoreValue.parentElement);
        syncHud();
      }
    } else if (rp.stepIndex > 0) {
      // Wrong step resets the route sequence
      rp.wrongNodeId = current.id;
      rp.wrongFlashTimer = 0.55;
      rp.stepIndex = 0;
      rp.nodes.forEach((n) => {
        n.lit = false;
      });
      game.floatingPopups.push({
        x: current.x,
        y: current.y - 18,
        text: "Wrong path — start at West",
        color: [251, 113, 133],
        life: 0,
        maxLife: 1.2,
      });
    } else {
      rp.wrongNodeId = current.id;
      rp.wrongFlashTimer = 0.45;
      game.floatingPopups.push({
        x: current.x,
        y: current.y - 18,
        text: "Inspect the Sundial clue (West first)",
        color: [251, 191, 36],
        life: 0,
        maxLife: 1.15,
      });
    }
  }

  function renderRoutePuzzle() {
    const rp = game.routePuzzle;
    if (!rp) return;
    const t = game.ambientTime;

    // Connecting glowing route lines between solved steps
    if (rp.stepIndex > 1 || rp.solved) {
      ctx.save();
      ctx.strokeStyle = rp.solved
        ? "rgba(251, 191, 36, 0.72)"
        : "rgba(94, 234, 212, 0.58)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const count = rp.solved ? ROUTE_SEQUENCE.length : rp.stepIndex;
      for (let i = 0; i < count; i++) {
        const n = rp.nodes.find((item) => item.id === ROUTE_SEQUENCE[i]);
        if (!n) continue;
        if (i === 0) ctx.moveTo(n.x, n.y);
        else ctx.lineTo(n.x, n.y);
      }
      if (rp.solved) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Individual rune stepping-stones
    rp.nodes.forEach((n, idx) => {
      const isWrong = rp.wrongNodeId === n.id && rp.wrongFlashTimer > 0;
      const pulse = 0.7 + Math.sin(t * 2.4 + idx * 1.1) * 0.3;

      ctx.save();
      ctx.translate(n.x, n.y);

      const rgb = isWrong
        ? "251, 113, 133"
        : rp.solved
        ? "251, 191, 36"
        : n.lit
        ? "94, 234, 212"
        : "148, 163, 184";

      if (n.lit || isWrong || rp.solved) {
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, n.r + 12);
        glow.addColorStop(0, `rgba(${rgb}, ${0.42 * pulse})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, n.r + 12, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = n.lit || rp.solved
        ? "rgba(15, 36, 40, 0.88)"
        : "rgba(15, 22, 30, 0.78)";
      ctx.strokeStyle = `rgba(${rgb}, ${n.lit || isWrong || rp.solved ? 0.92 : 0.45})`;
      ctx.lineWidth = n.lit || rp.solved ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, n.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = `rgba(${rgb}, ${n.lit || isWrong || rp.solved ? 1 : 0.68})`;
      ctx.lineWidth = 1.5;
      drawClueSymbol(ctx, n.symbol, 7);

      ctx.restore();
    });
  }

  function createInitialGates() {
    return [
      {
        id: "gate_nw",
        name: "Sanctum Gate",
        x: 118,
        y: 196,
        w: 62,
        h: 24,
        orientation: "horizontal",
        requiredArtifacts: ["key_west"],
        requiredClues: [],
        requirementLabel: "Requires West Wing Key",
        points: 150,
        color: [251, 191, 36],
        unlocked: false,
        openProgress: 0,
      },
      {
        id: "gate_ne",
        name: "Reliquary Gate",
        x: 778,
        y: 204,
        w: 56,
        h: 24,
        orientation: "horizontal",
        requiredArtifacts: ["key_east"],
        requiredClues: [],
        requirementLabel: "Requires East Wing Key",
        points: 150,
        color: [251, 191, 36],
        unlocked: false,
        openProgress: 0,
      },
      {
        id: "gate_sw",
        name: "Fissure Seal",
        x: 208,
        y: 416,
        w: 24,
        h: 50,
        orientation: "vertical",
        requiredArtifacts: [],
        requiredClues: ["sw_fissure"],
        requirementLabel: "Requires Fissure Sigil clue",
        points: 150,
        color: [94, 234, 212],
        unlocked: false,
        openProgress: 0,
      },
      {
        id: "gate_vault",
        name: "Ancient Vault",
        x: RUIN.sealedVault.x,
        y: RUIN.sealedVault.y,
        w: RUIN.sealedVault.w,
        h: RUIN.sealedVault.h,
        orientation: "horizontal",
        requiredArtifacts: [
          "crystal_nw_sanctum",
          "crystal_ne_reliquary",
          "crystal_sw_alcove",
        ],
        requiredClues: ["vault_seal"],
        requirementLabel: "Requires 3 Crystals + Vault Clue",
        points: 500,
        color: [192, 132, 252],
        unlocked: false,
        openProgress: 0,
      },
    ];
  }

  function canUnlockGate(gate) {
    if (!gate || gate.unlocked) return false;
    const hasArtifacts = gate.requiredArtifacts.every((id) => {
      const art = game.artifacts.find((a) => a.id === id);
      return Boolean(art && art.collected);
    });
    const hasClues = gate.requiredClues.every((id) => game.discoveredClues.has(id));
    return hasArtifacts && hasClues;
  }

  function findNearestLockedGate(px, py, maxDist) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < game.gates.length; i++) {
      const g = game.gates[i];
      if (g.unlocked) continue;
      const cx = g.x + g.w / 2;
      const cy = g.y + g.h / 2;
      const nearestX = Math.max(g.x, Math.min(px, g.x + g.w));
      const nearestY = Math.max(g.y, Math.min(py, g.y + g.h));
      const dx = px - nearestX;
      const dy = py - nearestY;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = { gate: g, cx, cy };
      }
    }
    return best ? best.gate : null;
  }

  function tryUnlockNearbyGate() {
    if (game.state !== GAME_STATES.PLAYING || !game.nearbyGateId) return false;
    const gate = game.gates.find((g) => g.id === game.nearbyGateId);
    if (!gate || gate.unlocked) return false;

    const cx = gate.x + gate.w / 2;
    const cy = gate.y + gate.h / 2;

    if (!canUnlockGate(gate)) {
      game.floatingPopups.push({
        x: cx,
        y: gate.y - 10,
        text: gate.requirementLabel,
        color: [251, 113, 133],
        life: 0,
        maxLife: 1.35,
      });
      return true;
    }

    gate.unlocked = true;
    playSfx("unlock");
    game.nearbyGateId = null;
    game.score += gate.points;
    spawnPickupBurst(cx, cy, gate.color);
    game.floatingPopups.push({
      x: cx,
      y: gate.y - 10,
      text: `+${gate.points} ${gate.name} Unlocked`,
      color: gate.color,
      life: 0,
      maxLife: 1.5,
    });
    bumpHudPill(ui.scoreValue.parentElement);
    syncHud();
    return true;
  }

  function createInitialArtifacts() {
    return [
      // Golden Keys
      {
        id: "key_west",
        kind: "key",
        name: "West Wing Key",
        shortLabel: "W. Key",
        points: 200,
        location: "West Wing",
        description: "A heavy bronze-gold key worn smooth along the bow. Its teeth match the ancient locks guarding the outer colonnade.",
        hint: "Search along the shadowed stone pathway of the West Wing.",
        x: 274,
        y: 276,
        color: [251, 191, 36],
        collected: false,
      },
      {
        id: "key_east",
        kind: "key",
        name: "East Wing Key",
        shortLabel: "E. Key",
        points: 200,
        location: "East Wing",
        description: "Engraved with twin crescent grooves and still warm to the touch. Carried by a former keeper of the sunken galleries.",
        hint: "Follow the broken flagstones leading into the East Wing.",
        x: 686,
        y: 276,
        color: [251, 191, 36],
        collected: false,
      },
      // Crystal Fragments (inside the 3 hidden chambers)
      ...RUIN.hiddenChambers.map((ch) => {
        const meta = {
          nw_sanctum: {
            name: "Sanctum Crystal",
            shortLabel: "NW Shard",
            location: "NW Sanctum",
            description: "A translucent teal prism humming with faint resonance. Its inner facets catch starlight even in deep shadow.",
            hint: "Slip past the breached glyph wall in the north-west corner.",
          },
          ne_reliquary: {
            name: "Reliquary Crystal",
            shortLabel: "NE Shard",
            location: "NE Reliquary",
            description: "Recovered beside the obsidian altar, this shard vibrates softly whenever carried near carved ruin runes.",
            hint: "Enter the narrow cracked archway in the north-east chamber.",
          },
          sw_alcove: {
            name: "Alcove Crystal",
            shortLabel: "SW Shard",
            location: "SW Alcove",
            description: "A frost-cool crystal fragment splintered from a larger lantern core. It glows brighter inside concealed walls.",
            hint: "Trace the stepping stones through the south-west wall fissure.",
          },
        }[ch.id];
        return {
          id: `crystal_${ch.id}`,
          kind: "crystal",
          name: meta.name,
          shortLabel: meta.shortLabel,
          points: 250,
          location: meta.location,
          description: meta.description,
          hint: meta.hint,
          x: ch.seal.x,
          y: ch.seal.y,
          color: ch.color,
          collected: false,
        };
      }),
      // Mysterious Relics
      {
        id: "relic_shrine",
        kind: "relic",
        name: "Echo Astrolabe",
        shortLabel: "Astrolabe",
        points: 350,
        location: "North Shrine",
        description: "A small ringed relic whose inner sphere turns slowly on its own, pointing toward forgotten chambers beneath the stone.",
        hint: "Investigate the stone causeway directly south of the North Monolith.",
        x: 480,
        y: 168,
        color: [192, 132, 252],
        collected: false,
      },
      {
        id: "relic_vault",
        kind: "relic",
        name: "Vault Signet",
        shortLabel: "Signet",
        points: 350,
        location: "Sealed Vault",
        description: "An enigmatic violet seal found outside the twin stone doors. Its concentric rings mirror the lock carved into the vault.",
        hint: "Approach the broken trail near the south-east sealed vault.",
        x: 682,
        y: 468,
        color: [192, 132, 252],
        collected: false,
      },
    ];
  }

  function formatTime(seconds) {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function getExplorationPercent() {
    return Math.round((game.visitedZones.size / EXPLORATION_ZONES.length) * 100);
  }

  function bumpHudPill(el) {
    if (!el) return;
    el.classList.remove("is-bump");
    // Restart animation reliably
    void el.offsetWidth;
    el.classList.add("is-bump");
  }

  function syncHud() {
    const collectedCount = game.artifacts.filter((a) => a.collected).length;
    const totalArtifacts = game.artifacts.length;
    const pct = getExplorationPercent();

    ui.levelValue.textContent = String(game.level);
    ui.scoreValue.textContent = String(game.score).padStart(4, "0");
    ui.artifactsValue.textContent = `${collectedCount}/${totalArtifacts}`;
    ui.cluesValue.textContent = `${game.discoveredClues.size}/${CLUES.length}`;

    ui.artifactGems.forEach((gem, idx) => {
      gem.dataset.collected = String(Boolean(game.artifacts[idx] && game.artifacts[idx].collected));
    });

    ui.timeValue.textContent =
      game.level === 1 && LEVEL_CONFIG.timeLimit === null
        ? "∞"
        : formatTime(game.timeRemaining);
    if (game.level === 1 && LEVEL_CONFIG.timeLimit === null) {
      ui.timerPill.dataset.urgency = "normal";
    } else if (game.timeRemaining <= 10) {
      ui.timerPill.dataset.urgency = "critical";
    } else if (game.timeRemaining <= 30) {
      ui.timerPill.dataset.urgency = "warning";
    } else {
      ui.timerPill.dataset.urgency = "normal";
    }

    let statusText = game.currentZoneLabel;
    if (game.state === GAME_STATES.MENU) {
      statusText = "READY";
    } else if (game.state === GAME_STATES.PAUSED) {
      statusText = "PAUSED";
    } else if (game.state === GAME_STATES.TIME_UP) {
      statusText = "TIME UP";
    } else if (game.state === GAME_STATES.COMPLETE) {
      statusText = "COMPLETE";
    } else if (pct === 100) {
      statusText = "FULLY EXPLORED";
    }

    ui.explorationStatus.textContent = statusText;
    ui.explorationPercent.textContent = `${pct}%`;
    ui.explorationFill.style.width = `${pct}%`;

    // Only rebuild the inventory DOM when the panel is actually open
    if (game.inventoryOpen) {
      renderInventoryPanel();
    }
  }

  function renderInventoryPanel() {
    if (!ui.inventoryGrid) return;
    const collectedCount = game.artifacts.filter((a) => a.collected).length;
    ui.inventoryCount.textContent = `${collectedCount} of ${game.artifacts.length} artifacts recovered`;

    // Default selection to the first collected artifact if none chosen
    if (!game.selectedArtifactId) {
      const firstCollected = game.artifacts.find((a) => a.collected);
      game.selectedArtifactId = firstCollected ? firstCollected.id : game.artifacts[0].id;
    }

    ui.inventoryGrid.innerHTML = "";
    game.artifacts.forEach((art) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "inventory-slot";
      btn.setAttribute("role", "option");
      btn.dataset.kind = art.kind;
      btn.dataset.collected = String(art.collected);
      btn.dataset.selected = String(art.id === game.selectedArtifactId);
      btn.setAttribute("aria-selected", String(art.id === game.selectedArtifactId));
      btn.title = art.collected ? art.name : "Undiscovered artifact";

      const icon = document.createElement("span");
      icon.className = "inventory-slot-icon";
      icon.innerHTML = art.collected ? ARTIFACT_SVG_ICONS[art.kind] : ARTIFACT_SVG_ICONS.locked;

      const label = document.createElement("span");
      label.className = "inventory-slot-label";
      label.textContent = art.collected ? art.shortLabel : "???";

      btn.appendChild(icon);
      btn.appendChild(label);
      btn.addEventListener("click", () => {
        game.selectedArtifactId = art.id;
        renderInventoryPanel();
      });
      ui.inventoryGrid.appendChild(btn);
    });

    const selected = game.artifacts.find((a) => a.id === game.selectedArtifactId) || game.artifacts[0];
    if (selected.collected) {
      ui.inventoryDetailIcon.dataset.kind = selected.kind;
      ui.inventoryDetailIcon.innerHTML = ARTIFACT_SVG_ICONS[selected.kind];
      ui.inventoryDetailName.textContent = selected.name;
      ui.inventoryDetailMeta.textContent = `${selected.location} · +${selected.points}`;
      ui.inventoryDetailDesc.textContent = selected.description;
    } else {
      ui.inventoryDetailIcon.dataset.kind = "locked";
      ui.inventoryDetailIcon.innerHTML = ARTIFACT_SVG_ICONS.locked;
      ui.inventoryDetailName.textContent = "Undiscovered Artifact";
      ui.inventoryDetailMeta.textContent = "UNCOLLECTED";
      ui.inventoryDetailDesc.textContent = selected.hint;
    }
  }

  function setInventoryOpen(open) {
    game.inventoryOpen = Boolean(open);
    if (ui.inventoryPanel) {
      ui.inventoryPanel.hidden = !game.inventoryOpen;
    }
    if (ui.inventoryBtn) {
      ui.inventoryBtn.setAttribute("aria-pressed", String(game.inventoryOpen));
    }
    if (game.inventoryOpen) {
      renderInventoryPanel();
    }
  }

  function toggleInventory() {
    setInventoryOpen(!game.inventoryOpen);
  }

  function createInitialPlayer() {
    return {
      x: RUIN.spawn.x,
      y: RUIN.spawn.y,
      vx: 0,
      vy: 0,
      angle: RUIN.spawn.angle,
      facing: RUIN.spawn.facing,
      animState: "idle",
      animTime: 0,
      walkPhase: 0,
      strideWeight: 0,
      lastStepIndex: -1,
      blinkTimer: 2.6,
      isBlinking: false,
      radius: CONFIG.PLAYER_RADIUS,
      speed: CONFIG.PLAYER_SPEED,
      footsteps: [],
      contacts: [],
    };
  }

  function createDustMotes() {
    const rng = createRng(90421);
    const motes = [];
    for (let i = 0; i < CONFIG.DUST_COUNT; i++) {
      motes.push({
        x: rng() * CONFIG.WIDTH,
        y: rng() * CONFIG.HEIGHT,
        r: 0.9 + rng() * 1.9,
        vx: 4 + rng() * 10,
        vy: 1.5 + rng() * 5,
        phase: rng() * Math.PI * 2,
        hue: rng() > 0.7 ? "rgba(153, 246, 228, " : "rgba(226, 232, 240, ",
        baseAlpha: 0.16 + rng() * 0.28,
      });
    }
    return motes;
  }

  function createEmbers() {
    const rng = createRng(44119);
    const embers = [];
    for (let i = 0; i < CONFIG.EMBER_COUNT; i++) {
      const brazier = RUIN.braziers[i % RUIN.braziers.length];
      embers.push({
        brazier,
        life: rng(),
        speed: 0.35 + rng() * 0.45,
        driftX: (rng() - 0.5) * 18,
        size: 1.2 + rng() * 1.4,
      });
    }
    return embers;
  }

  // =========================================================================
  // ANCIENT RUIN STATIC RENDERER (CACHED TO OFFSCREEN CANVAS)
  // =========================================================================

  function buildRuinCache(dpr) {
    ruinCanvas.width = Math.round(CONFIG.WIDTH * dpr);
    ruinCanvas.height = Math.round(CONFIG.HEIGHT * dpr);
    ruinCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const c = ruinCtx;
    const rng = createRng(20261230);

    drawSunkenFloor(c, rng);
    drawHiddenChambers(c, rng);
    drawStonePathways(c, rng);
    drawCentralPlaza(c, rng);
    drawWallShadows(c);
    drawMysteriousWalls(c, rng);
    drawMonolithShrine(c, rng);
    drawSealedVaultDoor(c, rng);
    drawFallenDrumsAndRubble(c, rng);
    drawBrokenPillars(c);
    drawBraziersBase(c);
    drawMossAndVines(c, rng);
  }

  function drawRoundedRectPath(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
    c.closePath();
  }

  function drawSunkenFloor(c, rng) {
    // Deep moonlit subterranean slate-earth gradient
    const bg = c.createRadialGradient(480, 260, 40, 480, 270, 610);
    bg.addColorStop(0, "#1c2630");
    bg.addColorStop(0.5, "#131c24");
    bg.addColorStop(1, "#090f15");
    c.fillStyle = bg;
    c.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Subtle organic earth/moss variation patches
    for (let i = 0; i < 62; i++) {
      const px = rng() * CONFIG.WIDTH;
      const py = rng() * CONFIG.HEIGHT;
      const rx = 28 + rng() * 78;
      const ry = 20 + rng() * 54;
      const isMoss = rng() > 0.56;
      const g = c.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
      if (isMoss) {
        g.addColorStop(0, "rgba(42, 68, 53, 0.24)");
        g.addColorStop(1, "rgba(42, 68, 53, 0)");
      } else {
        g.addColorStop(0, "rgba(70, 78, 84, 0.14)");
        g.addColorStop(1, "rgba(70, 78, 84, 0)");
      }
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }

    // Faint ancient paving grid buried under dirt & time
    const tile = 44;
    c.lineWidth = 1;
    for (let y = 32; y < CONFIG.HEIGHT - 28; y += tile) {
      for (let x = 32; x < CONFIG.WIDTH - 28; x += tile) {
        if (rng() > 0.62) continue;
        const inset = 2 + rng() * 2;
        const shade = Math.floor(30 + rng() * 14);
        c.fillStyle = `rgba(${shade}, ${shade + 8}, ${shade + 13}, ${0.28 + rng() * 0.22})`;
        drawRoundedRectPath(c, x + inset, y + inset, tile - inset * 2, tile - inset * 2, 3);
        c.fill();
        c.strokeStyle = "rgba(8, 12, 18, 0.45)";
        c.stroke();

        // Occasional hairline crack
        if (rng() > 0.72) {
          c.strokeStyle = "rgba(6, 10, 14, 0.5)";
          c.beginPath();
          const sx = x + 8 + rng() * 20;
          const sy = y + 8 + rng() * 20;
          c.moveTo(sx, sy);
          c.lineTo(sx + (rng() - 0.5) * 18, sy + (rng() - 0.5) * 18);
          c.stroke();
        }
      }
    }

    // Fine scattered grit/pebbles across the floor
    for (let i = 0; i < 240; i++) {
      const gx = 36 + rng() * (CONFIG.WIDTH - 72);
      const gy = 36 + rng() * (CONFIG.HEIGHT - 72);
      const gr = 0.8 + rng() * 2.1;
      const tone = 56 + Math.floor(rng() * 34);
      c.fillStyle = `rgba(${tone}, ${tone + 4}, ${tone + 2}, ${0.18 + rng() * 0.22})`;
      c.beginPath();
      c.ellipse(gx, gy, gr, gr * (0.65 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHiddenChambers(c, rng) {
    RUIN.hiddenChambers.forEach((ch) => {
      // Sunken dark mystique chamber floor
      const fg = c.createRadialGradient(
        ch.seal.x,
        ch.seal.y,
        6,
        ch.x + ch.w / 2,
        ch.y + ch.h / 2,
        Math.max(ch.w, ch.h) * 0.75
      );
      fg.addColorStop(0, "rgba(23, 52, 58, 0.92)");
      fg.addColorStop(0.55, "rgba(11, 24, 30, 0.95)");
      fg.addColorStop(1, "rgba(6, 11, 16, 0.98)");
      c.fillStyle = fg;
      c.fillRect(ch.x, ch.y, ch.w, ch.h);

      // Ornate sunken diamond-cut stone tiles inside hidden chambers
      c.save();
      c.beginPath();
      c.rect(ch.x, ch.y, ch.w, ch.h);
      c.clip();

      const step = 28;
      c.strokeStyle = "rgba(94, 234, 212, 0.08)";
      c.lineWidth = 1;
      for (let y = ch.y; y < ch.y + ch.h + step; y += step) {
        for (let x = ch.x; x < ch.x + ch.w + step; x += step) {
          c.strokeRect(x, y, step, step);
        }
      }

      // Carved arcane circle seal engraved on the floor
      c.translate(ch.seal.x, ch.seal.y);
      c.strokeStyle = `rgba(${ch.color[0]}, ${ch.color[1]}, ${ch.color[2]}, 0.34)`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, ch.seal.r, 0, Math.PI * 2);
      c.stroke();

      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(0, 0, ch.seal.r * 0.72, 0, Math.PI * 2);
      c.stroke();

      // Inscribed ancient star polygon
      const pts = 6;
      c.beginPath();
      for (let i = 0; i < pts; i++) {
        const a = (i * Math.PI * 2) / pts - Math.PI / 2;
        const nextA = ((i + 2) * Math.PI * 2) / pts - Math.PI / 2;
        c.moveTo(Math.cos(a) * ch.seal.r * 0.7, Math.sin(a) * ch.seal.r * 0.7);
        c.lineTo(Math.cos(nextA) * ch.seal.r * 0.7, Math.sin(nextA) * ch.seal.r * 0.7);
      }
      c.stroke();

      // Central relic plinth stone
      c.fillStyle = "#26363c";
      c.strokeStyle = "#4b6970";
      c.lineWidth = 1.5;
      drawRoundedRectPath(c, -10, -10, 20, 20, 3);
      c.fill();
      c.stroke();

      c.restore();

      // Render environmental props for this chamber from the shared RUIN.props list
      RUIN.props.forEach((prop) => {
        if (prop.chamber !== ch.id || prop.kind === "plinth") return;
        if (prop.kind === "chest") {
          drawAncientChest(c, prop.x, prop.y, prop.w, prop.h);
        } else if (prop.kind === "altar") {
          drawStoneAltar(c, prop.x, prop.y, prop.w, prop.h);
        } else if (prop.kind === "urn") {
          drawBrokenUrn(c, prop.x, prop.y, rng);
        }
      });
    });
  }

  function drawAncientChest(c, x, y, w, h) {
    c.save();
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fillRect(x + 3, y + 4, w, h);
    c.fillStyle = "#3f3830";
    c.strokeStyle = "#231e19";
    c.lineWidth = 1.5;
    drawRoundedRectPath(c, x, y, w, h, 3);
    c.fill();
    c.stroke();
    // Weathered brass bands
    c.fillStyle = "#7a6342";
    c.fillRect(x + 5, y, 3, h);
    c.fillRect(x + w - 8, y, 3, h);
    c.fillStyle = "#5eead4";
    c.fillRect(x + w / 2 - 2, y + h - 5, 4, 3);
    c.restore();
  }

  function drawStoneAltar(c, x, y, w, h) {
    c.save();
    c.fillStyle = "rgba(0,0,0,0.5)";
    c.fillRect(x + 5, y + 6, w, h);
    c.fillStyle = "#313c40";
    c.strokeStyle = "#56686e";
    c.lineWidth = 1.5;
    drawRoundedRectPath(c, x, y, w, h, 4);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(94, 234, 212, 0.28)";
    c.beginPath();
    c.moveTo(x + w / 2, y + 10);
    c.lineTo(x + w / 2, y + h - 10);
    c.moveTo(x + 10, y + 24);
    c.lineTo(x + w - 10, y + 24);
    c.stroke();
    c.restore();
  }

  function drawBrokenUrn(c, x, y, rng) {
    c.save();
    c.fillStyle = "rgba(0,0,0,0.4)";
    c.beginPath();
    c.ellipse(x + 2, y + 3, 8, 6, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#5a4638";
    c.strokeStyle = "#2b2019";
    c.lineWidth = 1;
    c.beginPath();
    c.arc(x, y, 6.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#1a1410";
    c.beginPath();
    c.arc(x - 1, y - 1, 2.8, 0, Math.PI * 2);
    c.fill();
    // Shards
    for (let i = 0; i < 3; i++) {
      c.fillStyle = "#6b5342";
      c.beginPath();
      const sx = x + 7 + rng() * 9;
      const sy = y + (rng() - 0.5) * 14;
      c.moveTo(sx, sy);
      c.lineTo(sx + 4, sy - 2);
      c.lineTo(sx + 2, sy + 3);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  function drawFlagstoneSlab(c, x, y, w, h, rng, toneOffset = 0) {
    const jx = (rng() - 0.5) * 2.5;
    const jy = (rng() - 0.5) * 2.5;
    const sx = x + jx;
    const sy = y + jy;
    const sw = Math.max(8, w - 3);
    const sh = Math.max(8, h - 3);

    const base = 66 + toneOffset + Math.floor((rng() - 0.5) * 18);
    const r = base;
    const g = base + 4 + Math.floor((rng() - 0.5) * 6);
    const b = base + 3 + Math.floor((rng() - 0.5) * 8);

    // Mortar gap recess
    c.fillStyle = "rgba(8, 12, 16, 0.72)";
    drawRoundedRectPath(c, sx - 1, sy - 1, sw + 2, sh + 2, 4);
    c.fill();

    // Stone face gradient (cool top-left moonlight bevel)
    const grad = c.createLinearGradient(sx, sy, sx + sw, sy + sh);
    grad.addColorStop(0, `rgb(${r + 14}, ${g + 15}, ${b + 14})`);
    grad.addColorStop(0.55, `rgb(${r}, ${g}, ${b})`);
    grad.addColorStop(1, `rgb(${r - 16}, ${g - 15}, ${b - 13})`);
    c.fillStyle = grad;
    drawRoundedRectPath(c, sx, sy, sw, sh, 3.5);
    c.fill();

    // Subtle crisp top-left edge highlight
    c.strokeStyle = "rgba(210, 224, 232, 0.14)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(sx + 2, sy + sh - 4);
    c.lineTo(sx + 2, sy + 2);
    c.lineTo(sx + sw - 4, sy + 2);
    c.stroke();

    // Occasional fracture line
    if (rng() > 0.68) {
      c.strokeStyle = "rgba(15, 20, 25, 0.55)";
      c.lineWidth = 1;
      const cx = sx + 4 + rng() * (sw - 8);
      const cy = sy + 4 + rng() * (sh - 8);
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + (rng() - 0.5) * 14, cy + (rng() - 0.5) * 12);
      c.lineTo(cx + (rng() - 0.5) * 18, cy + (rng() - 0.5) * 16);
      c.stroke();
    }

    // Occasional moss speck in slab corner
    if (rng() > 0.72) {
      c.fillStyle = "rgba(56, 92, 66, 0.52)";
      c.beginPath();
      c.arc(sx + (rng() > 0.5 ? 2 : sw - 2), sy + (rng() > 0.5 ? 2 : sh - 2), 2.5 + rng() * 3.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawPathRect(c, x, y, w, h, slabW, slabH, rng, missChance = 0.08, toneOffset = 0) {
    // Soft soil shoulder underneath flagstones
    c.fillStyle = "rgba(38, 44, 42, 0.36)";
    drawRoundedRectPath(c, x - 10, y - 8, w + 20, h + 16, 14);
    c.fill();

    let row = 0;
    for (let py = y; py < y + h - 4; py += slabH) {
      const offset = row % 2 === 1 ? slabW * 0.42 : 0;
      const rowH = Math.min(slabH, y + h - py);
      for (let px = x - offset; px < x + w - 4; px += slabW) {
        const startX = Math.max(x, px);
        const endX = Math.min(x + w, px + slabW);
        const colW = endX - startX;
        if (colW < 10) continue;
        if (rng() < missChance) continue;
        drawFlagstoneSlab(c, startX, py, colW, rowH, rng, toneOffset);
      }
      row += 1;
    }
  }

  function drawStonePathways(c, rng) {
    // Grand southern entrance avenue
    drawPathRect(c, 426, 368, 108, 172, 34, 24, rng, 0.04, 6);

    // Northern shrine processional causeway
    drawPathRect(c, 444, 96, 72, 86, 32, 22, rng, 0.06, 4);

    // West ruined wing path leading toward NW Hidden Chamber
    drawPathRect(c, 128, 250, 260, 54, 30, 26, rng, 0.1, -2);
    drawPathRect(c, 122, 186, 56, 86, 26, 22, rng, 0.08, -6);

    // East ruined wing path leading toward NE Hidden Chamber
    drawPathRect(c, 572, 250, 262, 54, 30, 26, rng, 0.1, -2);
    drawPathRect(c, 780, 194, 54, 76, 26, 22, rng, 0.08, -6);

    // Broken stepping-stone trail toward SW Hidden Alcove fissure
    const swSteps = [
      { x: 274, y: 306, w: 30, h: 20 },
      { x: 266, y: 334, w: 28, h: 19 },
      { x: 262, y: 364, w: 30, h: 20 },
      { x: 256, y: 394, w: 28, h: 20 },
      { x: 238, y: 424, w: 32, h: 24 },
      { x: 202, y: 426, w: 34, h: 26 },
    ];
    swSteps.forEach((s) => drawFlagstoneSlab(c, s.x, s.y, s.w, s.h, rng, -8));

    // Broken trail toward the SE Sealed Rune Monolith
    const seSteps = [
      { x: 562, y: 346, w: 32, h: 20 },
      { x: 598, y: 364, w: 30, h: 20 },
      { x: 638, y: 382, w: 28, h: 20 },
      { x: 676, y: 406, w: 32, h: 20 },
      { x: 684, y: 440, w: 30, h: 22 },
      { x: 706, y: 468, w: 26, h: 20 },
    ];
    seSteps.forEach((s) => drawFlagstoneSlab(c, s.x, s.y, s.w, s.h, rng, -6));
  }

  function drawCentralPlaza(c, rng) {
    const { x, y, outerRadius, innerRadius } = RUIN.plaza;

    // Grounded outer shadow ring
    c.save();
    c.translate(x, y);

    const halo = c.createRadialGradient(0, 0, outerRadius - 8, 0, 0, outerRadius + 18);
    halo.addColorStop(0, "rgba(8, 12, 16, 0.7)");
    halo.addColorStop(1, "rgba(8, 12, 16, 0)");
    c.fillStyle = halo;
    c.beginPath();
    c.arc(0, 0, outerRadius + 18, 0, Math.PI * 2);
    c.fill();

    // Base weathered plaza disc
    const disc = c.createLinearGradient(-outerRadius, -outerRadius, outerRadius, outerRadius);
    disc.addColorStop(0, "#505a5d");
    disc.addColorStop(0.55, "#3f474a");
    disc.addColorStop(1, "#2a3135");
    c.fillStyle = disc;
    c.beginPath();
    c.arc(0, 0, outerRadius, 0, Math.PI * 2);
    c.fill();

    // Outer segmented stone curb blocks
    const outerSegs = 24;
    for (let i = 0; i < outerSegs; i++) {
      const a0 = (i * Math.PI * 2) / outerSegs + 0.018;
      const a1 = ((i + 1) * Math.PI * 2) / outerSegs - 0.018;
      const shade = 68 + Math.floor((rng() - 0.5) * 16);
      c.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 5})`;
      c.beginPath();
      c.arc(0, 0, outerRadius - 2, a0, a1);
      c.arc(0, 0, outerRadius - 18, a1, a0, true);
      c.closePath();
      c.fill();
      c.strokeStyle = "rgba(10, 14, 18, 0.65)";
      c.lineWidth = 1.2;
      c.stroke();
    }

    // Middle concentric paving ring
    const midSegs = 16;
    for (let i = 0; i < midSegs; i++) {
      const a0 = (i * Math.PI * 2) / midSegs + 0.022;
      const a1 = ((i + 1) * Math.PI * 2) / midSegs - 0.022;
      const shade = 58 + Math.floor((rng() - 0.5) * 14);
      c.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 8})`;
      c.beginPath();
      c.arc(0, 0, outerRadius - 21, a0, a1);
      c.arc(0, 0, innerRadius + 2, a1, a0, true);
      c.closePath();
      c.fill();
      c.strokeStyle = "rgba(10, 14, 18, 0.6)";
      c.lineWidth = 1;
      c.stroke();
    }

    // Inner ancient sun-dial medallion
    const core = c.createRadialGradient(-10, -10, 6, 0, 0, innerRadius);
    core.addColorStop(0, "#4e5c61");
    core.addColorStop(0.75, "#364146");
    core.addColorStop(1, "#262f34");
    c.fillStyle = core;
    c.beginPath();
    c.arc(0, 0, innerRadius, 0, Math.PI * 2);
    c.fill();

    // Engraved concentric rings & compass rose geometry
    c.strokeStyle = "rgba(148, 186, 194, 0.25)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 0, innerRadius - 6, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = "rgba(94, 234, 212, 0.16)";
    c.beginPath();
    c.arc(0, 0, innerRadius * 0.56, 0, Math.PI * 2);
    c.stroke();

    // 8-point weathered compass star
    c.fillStyle = "rgba(25, 36, 42, 0.55)";
    c.strokeStyle = "rgba(148, 186, 194, 0.22)";
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? innerRadius - 10 : innerRadius * 0.34;
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.stroke();

    // Ancient cracks radiating through the plaza
    c.strokeStyle = "rgba(8, 12, 16, 0.62)";
    c.lineWidth = 1.3;
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2;
      const rStart = 12 + rng() * 28;
      const rEnd = outerRadius - 4 - rng() * 20;
      c.beginPath();
      c.moveTo(Math.cos(a) * rStart, Math.sin(a) * rStart);
      const midR = (rStart + rEnd) * 0.5;
      c.lineTo(Math.cos(a + 0.08) * midR, Math.sin(a + 0.08) * midR);
      c.lineTo(Math.cos(a - 0.04) * rEnd, Math.sin(a - 0.04) * rEnd);
      c.stroke();
    }

    c.restore();
  }

  function drawWallShadows(c) {
    c.save();
    c.fillStyle = "rgba(4, 7, 11, 0.5)";
    RUIN.walls.forEach((w) => {
      c.fillRect(w.x + 8, w.y + 12, w.w, w.h + 4);
    });
    c.restore();
  }

  function drawMysteriousWalls(c, rng) {
    RUIN.walls.forEach((w) => {
      const faceH = Math.min(18, Math.max(10, Math.round(w.h * 0.62)));
      const capH = w.h - faceH;

      // Vertical southern weathered masonry face
      const faceGrad = c.createLinearGradient(w.x, w.y + capH, w.x, w.y + w.h);
      faceGrad.addColorStop(0, "#3b4347");
      faceGrad.addColorStop(0.5, "#2b3236");
      faceGrad.addColorStop(1, "#181f24");
      c.fillStyle = faceGrad;
      c.fillRect(w.x, w.y + capH, w.w, faceH);

      // Horizontal mortar lines & carved vertical ashlar joints on wall face
      c.strokeStyle = "rgba(7, 10, 14, 0.62)";
      c.lineWidth = 1;
      const midY = w.y + capH + faceH * 0.52;
      c.beginPath();
      c.moveTo(w.x, midY);
      c.lineTo(w.x + w.w, midY);
      for (let x = w.x + 22; x < w.x + w.w - 6; x += 26 + Math.floor(rng() * 14)) {
        c.moveTo(x, w.y + capH);
        c.lineTo(x, midY);
        const shift = x + 13;
        if (shift < w.x + w.w - 4) {
          c.moveTo(shift, midY);
          c.lineTo(shift, w.y + w.h);
        }
      }
      c.stroke();

      // Elevated top stone cap (cool moonlit bevel)
      const topGrad = c.createLinearGradient(w.x, w.y, w.x, w.y + capH);
      topGrad.addColorStop(0, "#667073");
      topGrad.addColorStop(0.45, "#4f585b");
      topGrad.addColorStop(1, "#394246");
      c.fillStyle = topGrad;
      c.fillRect(w.x, w.y, w.w, Math.max(8, capH));

      // Top cap masonry segmentation
      c.strokeStyle = "rgba(10, 14, 18, 0.5)";
      c.lineWidth = 1;
      if (w.w >= w.h) {
        for (let x = w.x + 30; x < w.x + w.w - 8; x += 32 + Math.floor(rng() * 18)) {
          c.beginPath();
          c.moveTo(x, w.y);
          c.lineTo(x, w.y + Math.max(8, capH));
          c.stroke();
        }
      } else {
        for (let y = w.y + 30; y < w.y + w.h - 8; y += 32 + Math.floor(rng() * 18)) {
          c.beginPath();
          c.moveTo(w.x, y);
          c.lineTo(w.x + w.w, y);
          c.stroke();
        }
      }

      // Crisp upper-edge moonlight rim highlight
      c.strokeStyle = "rgba(214, 228, 236, 0.22)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(w.x, w.y + 0.8);
      c.lineTo(w.x + w.w, w.y + 0.8);
      c.stroke();

      // Carved mysterious wall edge runes
      if (w.runes && w.w >= 64) {
        c.strokeStyle = "rgba(94, 234, 212, 0.26)";
        c.lineWidth = 1.1;
        const count = Math.max(1, Math.floor((w.w - 30) / 36));
        const startX = w.x + (w.w - (count - 1) * 32) / 2;
        const ry = w.y + capH + faceH * 0.52;
        for (let i = 0; i < count; i++) {
          const rx = startX + i * 32;
          drawMiniGlyph(c, rx, ry, 4.5, (i + Math.round(w.x)) % 4);
        }
      }

      // Dark bottom trim grounding the wall onto the floor
      c.strokeStyle = "rgba(4, 7, 10, 0.8)";
      c.lineWidth = 1.5;
      c.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    });
  }

  function drawMiniGlyph(c, x, y, s, variant) {
    c.beginPath();
    if (variant === 0) {
      c.moveTo(x, y - s);
      c.lineTo(x + s * 0.7, y);
      c.lineTo(x, y + s);
      c.lineTo(x - s * 0.7, y);
      c.closePath();
    } else if (variant === 1) {
      c.moveTo(x - s * 0.6, y - s);
      c.lineTo(x + s * 0.6, y - s);
      c.moveTo(x, y - s);
      c.lineTo(x, y + s);
      c.moveTo(x - s * 0.6, y + s * 0.3);
      c.lineTo(x + s * 0.6, y + s * 0.3);
    } else if (variant === 2) {
      c.moveTo(x - s * 0.6, y + s);
      c.lineTo(x, y - s);
      c.lineTo(x + s * 0.6, y + s);
      c.moveTo(x - s * 0.4, y + s * 0.2);
      c.lineTo(x + s * 0.4, y + s * 0.2);
    } else {
      c.moveTo(x - s * 0.6, y - s);
      c.lineTo(x + s * 0.6, y + s);
      c.moveTo(x + s * 0.6, y - s);
      c.lineTo(x - s * 0.6, y + s);
    }
    c.stroke();
  }

  function drawMonolithShrine(c, rng) {
    const m = RUIN.monolith;
    const x = m.x - m.w / 2;
    const y = m.y - m.h / 2;

    // Stepped stone dais
    c.fillStyle = "rgba(0,0,0,0.5)";
    drawRoundedRectPath(c, x - 12, y + 8, m.w + 28, m.h + 24, 6);
    c.fill();

    c.fillStyle = "#3a4448";
    c.strokeStyle = "#1a2226";
    c.lineWidth = 1.5;
    drawRoundedRectPath(c, x - 10, y + 6, m.w + 20, m.h + 16, 4);
    c.fill();
    c.stroke();

    // Monolith standing stone
    const mg = c.createLinearGradient(x, y - 16, x + m.w, y + m.h);
    mg.addColorStop(0, "#5e6b6f");
    mg.addColorStop(0.5, "#3b474c");
    mg.addColorStop(1, "#222b30");
    c.fillStyle = mg;
    drawRoundedRectPath(c, x, y - 10, m.w, m.h + 14, 8);
    c.fill();
    c.strokeStyle = "rgba(210, 228, 236, 0.28)";
    c.lineWidth = 1.4;
    c.stroke();

    // Recessed glowing glyph panel (static base)
    c.fillStyle = "#122126";
    drawRoundedRectPath(c, m.x - 24, m.y - 18, 48, 26, 4);
    c.fill();
    c.strokeStyle = "rgba(94, 234, 212, 0.45)";
    c.lineWidth = 1.3;
    drawMiniGlyph(c, m.x, m.y - 5, 7, 2);
    drawMiniGlyph(c, m.x - 14, m.y - 5, 4.5, 0);
    drawMiniGlyph(c, m.x + 14, m.y - 5, 4.5, 0);

    // Small rubble chips beside the monolith
    for (let i = 0; i < 6; i++) {
      c.fillStyle = "#4d5659";
      c.beginPath();
      c.arc(x - 12 + rng() * (m.w + 24), y + m.h + 16 + rng() * 10, 2 + rng() * 2.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawSealedVaultDoor(c) {
    const v = RUIN.sealedVault;
    c.save();
    // Recessed shadow jamb framing the sealed stone double door
    c.fillStyle = "#10171c";
    c.fillRect(v.x - 4, v.y, v.w + 8, v.h);

    // Twin heavy stone sealed doors with weathered seam
    const half = v.w / 2;
    const dg = c.createLinearGradient(v.x, v.y, v.x, v.y + v.h);
    dg.addColorStop(0, "#3f4b50");
    dg.addColorStop(0.6, "#2c363b");
    dg.addColorStop(1, "#1c2428");
    c.fillStyle = dg;
    c.fillRect(v.x, v.y + 3, half - 1, v.h - 3);
    c.fillRect(v.x + half + 1, v.y + 3, half - 1, v.h - 3);

    // Carved stone panel insets on each door leaf
    c.strokeStyle = "rgba(10, 14, 18, 0.55)";
    c.lineWidth = 1.2;
    c.strokeRect(v.x + 8, v.y + 14, half - 16, v.h - 28);
    c.strokeRect(v.x + half + 8, v.y + 14, half - 16, v.h - 28);

    // Recessed arcane lock ring spanning the seam
    c.strokeStyle = "rgba(94, 234, 212, 0.42)";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(v.seamX, v.seamY, 15, 0, Math.PI * 2);
    c.stroke();

    // Seam glow base
    c.strokeStyle = "rgba(56, 189, 248, 0.48)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(v.seamX, v.y + 4);
    c.lineTo(v.seamX, v.y + v.h);
    c.stroke();
    c.restore();
  }

  function drawFallenDrumsAndRubble(c, rng) {
    RUIN.pillars.forEach((p) => {
      if (p.fallen) {
        const fx = p.x + p.fallen.dx;
        const fy = p.y + p.fallen.dy;
        const len = p.fallen.len;
        const rad = p.r * 0.78;

        c.save();
        c.translate(fx, fy);
        c.rotate(p.fallen.ang);

        // Ground shadow
        c.fillStyle = "rgba(5, 8, 12, 0.48)";
        drawRoundedRectPath(c, -len / 2 + 4, -rad + 6, len, rad * 2, rad * 0.4);
        c.fill();

        // Cylindrical drum body
        const body = c.createLinearGradient(0, -rad, 0, rad);
        body.addColorStop(0, "#717b7d");
        body.addColorStop(0.45, "#4c5558");
        body.addColorStop(1, "#272f33");
        c.fillStyle = body;
        drawRoundedRectPath(c, -len / 2, -rad, len, rad * 2, 4);
        c.fill();

        // Fluting lines along the fallen cylinder
        c.strokeStyle = "rgba(18, 24, 28, 0.42)";
        c.lineWidth = 1;
        for (let k = -0.6; k <= 0.6; k += 0.3) {
          c.beginPath();
          c.moveTo(-len / 2 + 3, rad * k);
          c.lineTo(len / 2 - 3, rad * k);
          c.stroke();
        }

        // Exposed broken end cap
        c.fillStyle = "#5c6668";
        c.strokeStyle = "#22292d";
        c.lineWidth = 1;
        c.beginPath();
        c.ellipse(len / 2, 0, rad * 0.42, rad, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();

        c.restore();
      }

      // Scattered stone rubble around every broken pillar
      for (let i = 0; i < 6; i++) {
        const a = rng() * Math.PI * 2;
        const d = p.r + 6 + rng() * 20;
        const rx = p.x + Math.cos(a) * d;
        const ry = p.y + Math.sin(a) * d;
        const rr = 2 + rng() * 4.5;
        const shade = 58 + Math.floor(rng() * 30);
        c.fillStyle = "rgba(5, 8, 12, 0.4)";
        c.beginPath();
        c.ellipse(rx + 2, ry + 2.5, rr, rr * 0.7, a, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 3})`;
        c.beginPath();
        c.ellipse(rx, ry, rr, rr * 0.72, a, 0, Math.PI * 2);
        c.fill();
      }
    });
  }

  function drawBrokenPillars(c) {
    // Sort back-to-front by Y so tall pillars overlap naturally
    const sorted = [...RUIN.pillars].sort((a, b) => a.y - b.y);
    sorted.forEach((p) => {
      const rng = createRng(p.seed * 997);
      const lift = p.h * 0.55;
      const topY = p.y - lift;

      // Cast pillar shadow stretching south-east
      c.save();
      c.fillStyle = "rgba(4, 7, 11, 0.46)";
      c.beginPath();
      c.moveTo(p.x - p.r * 0.6, p.y + p.r * 0.6);
      c.lineTo(p.x + p.r * 0.9, p.y - p.r * 0.5);
      c.lineTo(p.x + p.r * 0.9 + p.h * 0.95, p.y - p.r * 0.5 + p.h * 0.55);
      c.lineTo(p.x - p.r * 0.2 + p.h * 0.95, p.y + p.r * 0.8 + p.h * 0.55);
      c.closePath();
      c.fill();

      // Square weathered plinth base
      const plinth = p.r * 2.25;
      c.fillStyle = "#2b3337";
      c.strokeStyle = "#141a1e";
      c.lineWidth = 1.5;
      drawRoundedRectPath(c, p.x - plinth / 2, p.y - plinth / 2 + 2, plinth, plinth, 4);
      c.fill();
      c.stroke();

      // Inner bevel of plinth
      c.fillStyle = "#485155";
      drawRoundedRectPath(c, p.x - plinth / 2 + 3, p.y - plinth / 2 + 2, plinth - 6, plinth - 7, 3);
      c.fill();

      // Fluted column shaft (2.5D upright cylinder)
      const shaftGrad = c.createLinearGradient(p.x - p.r, 0, p.x + p.r, 0);
      shaftGrad.addColorStop(0, "#758082");
      shaftGrad.addColorStop(0.32, "#596366");
      shaftGrad.addColorStop(0.75, "#333c40");
      shaftGrad.addColorStop(1, "#1e2529");
      c.fillStyle = shaftGrad;
      c.beginPath();
      c.moveTo(p.x - p.r, p.y);
      c.lineTo(p.x - p.r, topY);
      c.lineTo(p.x + p.r, topY);
      c.lineTo(p.x + p.r, p.y);
      c.ellipse(p.x, p.y, p.r, p.r * 0.72, 0, 0, Math.PI, false);
      c.closePath();
      c.fill();

      // Vertical flutes for carved stone authenticity
      c.strokeStyle = "rgba(18, 24, 28, 0.42)";
      c.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        const fx = p.x + (i / 4) * p.r;
        const bottomOffset = Math.sqrt(Math.max(0, 1 - (i / 4) ** 2)) * p.r * 0.72;
        c.beginPath();
        c.moveTo(fx, topY + 2);
        c.lineTo(fx, p.y + bottomOffset - 1);
        c.stroke();
      }

      // Jagged broken top fracture crown
      const topGrad = c.createRadialGradient(p.x - 4, topY - 4, 2, p.x, topY, p.r + 3);
      topGrad.addColorStop(0, "#8f9a99");
      topGrad.addColorStop(0.65, "#606a6c");
      topGrad.addColorStop(1, "#3f484b");
      c.fillStyle = topGrad;
      c.strokeStyle = "rgba(220, 232, 238, 0.25)";
      c.lineWidth = 1.2;
      c.beginPath();
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const chip = 0.78 + rng() * 0.24;
        const px = p.x + Math.cos(a) * p.r * chip;
        const py = topY + Math.sin(a) * p.r * 0.7 * chip + (rng() - 0.5) * 3.2;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
      c.stroke();

      // Inner fracture crack across broken top
      c.strokeStyle = "rgba(20, 26, 30, 0.55)";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(p.x - p.r * 0.5, topY + 2);
      c.lineTo(p.x + rng() * 4 - 2, topY - 1);
      c.lineTo(p.x + p.r * 0.45, topY - 4);
      c.stroke();

      c.restore();
    });
  }

  function drawBraziersBase(c) {
    RUIN.braziers.forEach((b) => {
      c.save();
      c.fillStyle = "rgba(0,0,0,0.52)";
      c.beginPath();
      c.ellipse(b.x + 2, b.y + 4, 13, 10, 0, 0, Math.PI * 2);
      c.fill();

      // Heavy iron tripod ring & bowl
      c.fillStyle = "#2b2f33";
      c.strokeStyle = "#111518";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(b.x, b.y, 10.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Rim highlight
      c.strokeStyle = "#5a5047";
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(b.x, b.y, 8, 0, Math.PI * 2);
      c.stroke();

      // Glowing ember coals bed
      c.fillStyle = "#7c2d12";
      c.beginPath();
      c.arc(b.x, b.y, 6.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    });
  }

  function drawMossAndVines(c, rng) {
    // Organic moss tufts clinging to wall bases and cool shadowy corners
    const clusters = [
      { x: 46, y: 222, r: 16 },
      { x: 252, y: 170, r: 14 },
      { x: 280, y: 38, r: 18 },
      { x: 356, y: 152, r: 15 },
      { x: 604, y: 152, r: 14 },
      { x: 704, y: 214, r: 16 },
      { x: 912, y: 230, r: 15 },
      { x: 56, y: 348, r: 16 },
      { x: 196, y: 348, r: 13 },
      { x: 320, y: 416, r: 14 },
      { x: 636, y: 418, r: 15 },
      { x: 904, y: 492, r: 18 },
      { x: 48, y: 492, r: 16 },
      { x: 424, y: 510, r: 11 },
      { x: 536, y: 510, r: 12 },
    ];

    clusters.forEach((cl) => {
      for (let i = 0; i < 6; i++) {
        const mx = cl.x + (rng() - 0.5) * cl.r * 1.4;
        const my = cl.y + (rng() - 0.5) * cl.r * 1.1;
        const mr = 4 + rng() * (cl.r * 0.42);
        const shade = 48 + Math.floor(rng() * 28);
        c.fillStyle = `rgba(${Math.floor(shade * 0.55)}, ${shade + 22}, ${Math.floor(shade * 0.68)}, ${0.42 + rng() * 0.25})`;
        c.beginPath();
        c.arc(mx, my, mr, 0, Math.PI * 2);
        c.fill();
      }
    });

    // Hanging creeping ivy tendrils spilling from northern/perimeter walls
    c.strokeStyle = "rgba(52, 92, 62, 0.72)";
    c.lineWidth = 1.6;
    const vineXs = [78, 166, 294, 384, 594, 678, 792, 886];
    vineXs.forEach((vx) => {
      const len = 16 + rng() * 28;
      c.beginPath();
      c.moveTo(vx, 10);
      c.quadraticCurveTo(vx + (rng() - 0.5) * 14, 10 + len * 0.5, vx + (rng() - 0.5) * 10, 10 + len);
      c.stroke();

      for (let j = 0; j < 4; j++) {
        const t = (j + 1) / 4;
        const lx = vx + (rng() - 0.5) * 8;
        const ly = 12 + len * t;
        c.fillStyle = j % 2 === 0 ? "rgba(63, 112, 73, 0.75)" : "rgba(42, 78, 52, 0.72)";
        c.beginPath();
        c.ellipse(lx, ly, 3.6, 2.2, rng() * Math.PI, 0, Math.PI * 2);
        c.fill();
      }
    });
  }

  // =========================================================================
  // LIFECYCLE & SIZING
  // =========================================================================

  function resize() {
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    game.dpr = dpr;
    canvas.width = Math.round(CONFIG.WIDTH * dpr);
    canvas.height = Math.round(CONFIG.HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rebuild cached ancient ruin artwork at crisp HiDPI resolution
    buildRuinCache(dpr);
  }

  function setState(nextState) {
    game.state = nextState;

    const isMenu = nextState === GAME_STATES.MENU;
    const isPlaying = nextState === GAME_STATES.PLAYING;
    const isPaused = nextState === GAME_STATES.PAUSED;
    const isEnd = nextState === GAME_STATES.TIME_UP || nextState === GAME_STATES.COMPLETE;

    ui.menuOverlay.hidden = !isMenu;
    ui.pauseOverlay.hidden = !isPaused;
    ui.endOverlay.hidden = !isEnd;
    ui.pauseBtn.hidden = isMenu || isEnd;
    ui.pauseBtn.textContent = isPaused ? "Resume" : "Pause";

    if (isEnd && nextState === GAME_STATES.COMPLETE) {
      playSfx("victory");
    }

    if (isEnd) {
      const collected = game.artifacts.filter((a) => a.collected).length;
      const pct = getExplorationPercent();
      const artPts = game.artifacts.reduce((sum, a) => sum + (a.collected ? (a.points || LEVEL_CONFIG.scorePerArtifact) : 0), 0);
      const cipherClues = CLUES.filter((c) => c.cipherIndex);
      const cipherBonus = cipherClues.every((c) => game.discoveredClues.has(c.id)) ? 200 : 0;
      const cluePts = game.discoveredClues.size * LEVEL_CONFIG.scorePerClue + cipherBonus;
      const explorePts = EXPLORATION_ZONES.reduce(
        (sum, z) => sum + (game.visitedZones.has(z.id) && z.id !== "entrance" ? (z.isChamber ? LEVEL_CONFIG.scorePerChamber : LEVEL_CONFIG.scorePerZone) : 0),
        0
      );
      const completionPts = Math.max(0, game.score - (artPts + cluePts + explorePts));
      const levelName = game.level === 2 ? "Obsidian Temple" : LEVEL_CONFIG.name;
      ui.endTitle.textContent =
        nextState === GAME_STATES.COMPLETE
          ? game.level === 1
            ? "LEVEL 1 COMPLETE"
            : "TEMPLE CONQUERED"
          : "TIME UP";
      ui.endSubtitle.textContent =
        nextState === GAME_STATES.COMPLETE
          ? game.level === 1
            ? `${levelName} cleared in ${formatTime(game.elapsedTime)}. Ready for the Obsidian Temple?`
            : `${levelName} cleared with ${formatTime(game.timeRemaining)} remaining.`
          : "The ancient temple seals itself once more.";
      ui.endScore.textContent = String(game.score).padStart(4, "0");
      ui.endArtifacts.textContent = `${collected}/${game.artifacts.length}`;
      ui.endClues.textContent = `${game.discoveredClues.size}/${CLUES.length}`;
      ui.endExplored.textContent = `${pct}%`;
      if (ui.bdArtifacts) ui.bdArtifacts.textContent = `+${artPts}`;
      if (ui.bdClues) ui.bdClues.textContent = `+${cluePts}`;
      if (ui.bdExploration) ui.bdExploration.textContent = `+${explorePts}`;
      if (ui.bdCompletion) ui.bdCompletion.textContent = `+${completionPts}`;

      const isVictory = nextState === GAME_STATES.COMPLETE;
      ui.endOverlay.dataset.outcome = isVictory ? "victory" : "failure";

      if (ui.endAchievements) {
        const earned = [];
        if (pct === 100) earned.push("Master Explorer");
        if (collected === game.artifacts.length) earned.push("Relic Hunter");
        if (cipherBonus > 0) earned.push("Cipher Scholar");
        if (game.routePuzzle && game.routePuzzle.solved) earned.push("Pathfinder");
        if (isVictory && game.level === 2 && game.timeRemaining > 0) earned.push("Swift Delver");

        ui.endAchievements.innerHTML = earned.length
          ? earned.map((label) => `<span class="achievement-badge">★ ${label}</span>`).join("")
          : `<span class="achievement-badge">Keep Exploring</span>`;
      }

      ui.playAgainBtn.textContent = isVictory ? "Retry Level" : "Try Again";
      if (ui.nextLevelBtn) {
        ui.nextLevelBtn.hidden = !(nextState === GAME_STATES.COMPLETE && game.level === 1);
      }
    }

    if (!isPlaying) {
      closeCluePanel();
    }
    if (isMenu || isEnd) {
      setInventoryOpen(false);
    }
    if (ui.tutorialBanner) {
      ui.tutorialBanner.hidden = !isPlaying || game.tutorialDismissed || Boolean(game.activeClueId);
    }

    if (isPlaying) {
      game.lastFrameTime = performance.now();
      game.accumulator = 0;
    }

    syncHud();
  }

  // Procedural Web Audio API sound effects & ambient background music
  const audio = {
    ctx: null,
    muted: false,
    musicTimer: null,
    droneGain: null,
    noteStep: 0,
  };

  function ensureAudio() {
    if (audio.muted) return null;
    if (!audio.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audio.ctx = new AudioCtx();
    }
    if (audio.ctx.state === "suspended") {
      audio.ctx.resume().catch(() => {});
    }
    return audio.ctx;
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playSfx(kind) {
    if (audio.muted) return;
    if (kind === "pickup") {
      playTone(523.25, 0.16, "triangle", 0.08, 0);
      playTone(659.25, 0.2, "triangle", 0.075, 0.07);
      playTone(783.99, 0.28, "sine", 0.06, 0.14);
    } else if (kind === "clue") {
      playTone(329.63, 0.28, "sine", 0.065, 0);
      playTone(493.88, 0.36, "triangle", 0.055, 0.08);
    } else if (kind === "unlock") {
      playTone(196.0, 0.24, "sawtooth", 0.045, 0);
      playTone(293.66, 0.3, "triangle", 0.06, 0.1);
      playTone(440.0, 0.38, "sine", 0.065, 0.2);
    } else if (kind === "hit") {
      playTone(120, 0.18, "sawtooth", 0.065, 0);
      playTone(84, 0.22, "triangle", 0.06, 0.05);
    } else if (kind === "victory") {
      playTone(392.0, 0.22, "triangle", 0.08, 0);
      playTone(523.25, 0.22, "triangle", 0.08, 0.12);
      playTone(659.25, 0.26, "triangle", 0.08, 0.24);
      playTone(783.99, 0.45, "sine", 0.09, 0.36);
    }
  }

  function startAmbientMusic() {
    if (audio.musicTimer || audio.muted) return;
    const ac = ensureAudio();
    if (!ac) return;
    const notes = [196.0, 220.0, 261.63, 293.66, 329.63, 392.0];
    audio.musicTimer = window.setInterval(() => {
      if (audio.muted || game.state !== GAME_STATES.PLAYING) return;
      const freq = notes[audio.noteStep % notes.length];
      audio.noteStep += 1 + (game.level === 2 ? 1 : 0);
      playTone(freq, 1.35, "sine", 0.02, 0);
    }, 1500);
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    if (ui.muteBtn) {
      ui.muteBtn.setAttribute("aria-pressed", String(audio.muted));
      ui.muteBtn.textContent = audio.muted ? "Muted" : "Sound";
    }
    if (!audio.muted) {
      ensureAudio();
      startAmbientMusic();
    }
  }

  function startGame() {
    ensureAudio();
    startAmbientMusic();
    if (game.state === GAME_STATES.MENU) {
      resetWorld();
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    } else if (game.state === GAME_STATES.PAUSED) {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    }
  }

  function clearMovementInput() {
    input.keys.clear();
    input.axisXStack.length = 0;
    input.axisYStack.length = 0;
  }

  function togglePause() {
    if (game.state === GAME_STATES.PLAYING) {
      clearMovementInput();
      input.pointer.down = false;
      setState(GAME_STATES.PAUSED);
    } else if (game.state === GAME_STATES.PAUSED) {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    }
  }

  // Level 2: Obsidian Temple — narrow pathways, extra inner baffles & sweeping sentinels
  const LEVEL2_WALLS = Object.freeze([
    { x: 266, y: 174, w: 22, h: 112, height: 22 },
    { x: 672, y: 254, w: 22, h: 112, height: 22 },
    { x: 374, y: 66, w: 22, h: 66, height: 20 },
    { x: 564, y: 66, w: 22, h: 66, height: 20 },
    { x: 288, y: 244, w: 58, h: 20, height: 18 },
    { x: 614, y: 276, w: 58, h: 20, height: 18 },
    { x: 344, y: 440, w: 22, h: 66, height: 20 },
    { x: 594, y: 440, w: 22, h: 66, height: 20 },
  ]);

  function createLevel2Sentinels() {
    return [
      { id: "sentinel_n", x: 340, y: 172, minX: 292, maxX: 668, vx: 115, r: 11, cooldown: 0 },
      { id: "sentinel_s", x: 620, y: 382, minX: 292, maxX: 668, vx: -125, r: 11, cooldown: 0 },
    ];
  }

  function createInitialHazards(level) {
    const scale = level === 2 ? 1.3 : 1.0;
    return {
      // Cracked falling stone platforms / collapsing bridge
      platforms: [
        { id: "plat_west", x: 184, y: 266, w: 46, h: 32, state: "solid", timer: 0, kind: "platform" },
        { id: "plat_east", x: 730, y: 266, w: 46, h: 32, state: "solid", timer: 0, kind: "platform" },
        { id: "bridge_north", x: 446, y: 178, w: 68, h: 22, state: "solid", timer: 0, kind: "bridge" },
      ],
      // Moving ancient guardian statues
      statues: [
        { id: "statue_w", x: 260, y: 368, minX: 244, maxX: 364, vx: 58 * scale, r: 13, cooldown: 0 },
        { id: "statue_e", x: 650, y: 368, minX: 596, maxX: 716, vx: -58 * scale, r: 13, cooldown: 0 },
      ],
    };
  }

  function updateHazards(p, dt) {
    const h = game.hazards;
    if (!h) return;

    // Update falling stone platforms & collapsing bridge
    for (let i = 0; i < h.platforms.length; i++) {
      const pl = h.platforms[i];
      const onPlatform =
        p.x >= pl.x && p.x <= pl.x + pl.w && p.y >= pl.y && p.y <= pl.y + pl.h;

      if (pl.state === "solid") {
        if (onPlatform) {
          pl.state = "shaking";
          pl.timer = 0.65;
        }
      } else if (pl.state === "shaking") {
        pl.timer -= dt;
        if (pl.timer <= 0) {
          pl.state = "fallen";
          pl.timer = 2.4;
          spawnPickupBurst(pl.x + pl.w / 2, pl.y + pl.h / 2, [148, 163, 184]);
          if (onPlatform) {
            game.score = Math.max(0, game.score - 20);
            p.y += 22;
            game.floatingPopups.push({
              x: p.x,
              y: p.y - 20,
              text: pl.kind === "bridge" ? "Bridge collapsed! -20" : "Platform fell! -20",
              color: [251, 146, 60],
              life: 0,
              maxLife: 1.0,
            });
            bumpHudPill(ui.scoreValue.parentElement);
            syncHud();
          }
        }
      } else if (pl.state === "fallen") {
        pl.timer -= dt;
        if (pl.timer <= 0) {
          pl.state = "solid";
          pl.timer = 0;
        }
      }
    }

    // Update moving ancient guardian statues
    for (let i = 0; i < h.statues.length; i++) {
      const st = h.statues[i];
      st.x += st.vx * dt;
      if (st.x < st.minX) {
        st.x = st.minX;
        st.vx = Math.abs(st.vx);
      } else if (st.x > st.maxX) {
        st.x = st.maxX;
        st.vx = -Math.abs(st.vx);
      }
      if (st.cooldown > 0) st.cooldown = Math.max(0, st.cooldown - dt);

      const dx = p.x - st.x;
      const dy = p.y - st.y;
      const minDist = st.r + CONFIG.PLAYER_COLLIDER_RADIUS;
      if (st.cooldown === 0 && dx * dx + dy * dy <= minDist * minDist) {
        st.cooldown = 0.9;
        const len = Math.max(1, Math.hypot(dx, dy));
        p.vx = (dx / len) * 230;
        p.vy = (dy / len) * 230;
        game.score = Math.max(0, game.score - 30);
        playSfx("hit");
        spawnPickupBurst(st.x, st.y, [248, 113, 113]);
        game.floatingPopups.push({
          x: p.x,
          y: p.y - 20,
          text: "Guardian statue! -30",
          color: [251, 113, 133],
          life: 0,
          maxLife: 1.0,
        });
        bumpHudPill(ui.scoreValue.parentElement);
        syncHud();
      }
    }
  }

  function renderHazards() {
    const h = game.hazards;
    if (!h) return;
    const t = game.ambientTime;

    // Falling platforms & collapsing bridge
    h.platforms.forEach((pl) => {
      ctx.save();
      if (pl.state === "fallen") {
        // Dark chasm pit outline
        ctx.fillStyle = "rgba(3, 5, 9, 0.72)";
        ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.strokeRect(pl.x + 0.5, pl.y + 0.5, pl.w - 1, pl.h - 1);
        ctx.setLineDash([]);
      } else {
        const shakeX = pl.state === "shaking" ? Math.sin(t * 48) * 2.5 : 0;
        ctx.fillStyle = pl.state === "shaking" ? "#574137" : "#444c54";
        ctx.strokeStyle =
          pl.state === "shaking" ? "rgba(251, 146, 60, 0.9)" : "rgba(148, 163, 184, 0.4)";
        ctx.lineWidth = 1.4;
        ctx.fillRect(pl.x + shakeX, pl.y, pl.w, pl.h);
        ctx.strokeRect(pl.x + shakeX + 0.5, pl.y + 0.5, pl.w - 1, pl.h - 1);

        // Fracture warning crack line
        ctx.strokeStyle =
          pl.state === "shaking" ? "rgba(253, 186, 116, 0.85)" : "rgba(15, 23, 42, 0.65)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pl.x + shakeX + 8, pl.y + 4);
        ctx.lineTo(pl.x + shakeX + pl.w / 2, pl.y + pl.h / 2);
        ctx.lineTo(pl.x + shakeX + pl.w - 10, pl.y + pl.h - 4);
        ctx.stroke();
      }
      ctx.restore();
    });

    // Moving ancient guardian statues
    h.statues.forEach((st) => {
      ctx.save();
      ctx.fillStyle = "rgba(4, 7, 11, 0.48)";
      ctx.beginPath();
      ctx.ellipse(st.x, st.y + 9, st.r * 0.95, st.r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stone pedestal & statue torso
      ctx.fillStyle = "#525860";
      ctx.strokeStyle = "rgba(248, 113, 113, 0.65)";
      ctx.lineWidth = 1.6;
      drawRoundedRectPath(ctx, st.x - st.r, st.y - st.r, st.r * 2, st.r * 2, 5);
      ctx.fill();
      ctx.stroke();

      // Glowing sentinel eyes
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.arc(st.x - 4, st.y - 2, 2.2, 0, Math.PI * 2);
      ctx.arc(st.x + 4, st.y - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function createMovingBlockers(level) {
    const speedScale = level === 2 ? 1.4 : 1.0;
    return [
      {
        id: "blocker_west",
        x: 248,
        y: 266,
        w: 22,
        h: 34,
        minY: 224,
        maxY: 316,
        vy: 56 * speedScale,
      },
      {
        id: "blocker_east",
        x: 690,
        y: 296,
        w: 22,
        h: 34,
        minY: 224,
        maxY: 316,
        vy: -56 * speedScale,
      },
    ];
  }

  function createRotatingBarriers(level) {
    const speedScale = level === 2 ? 1.45 : 1.0;
    return [
      {
        id: "rotator_south",
        x: 480,
        y: 416,
        halfLen: 46,
        thickness: 6,
        angle: 0,
        speed: 0.95 * speedScale,
      },
      {
        id: "rotator_north",
        x: 480,
        y: 162,
        halfLen: 42,
        thickness: 6,
        angle: Math.PI / 2,
        speed: -1.05 * speedScale,
      },
    ];
  }

  function updateMovingMechanisms(dt) {
    if (game.blockers) {
      for (let i = 0; i < game.blockers.length; i++) {
        const b = game.blockers[i];
        b.y += b.vy * dt;
        if (b.y < b.minY) {
          b.y = b.minY;
          b.vy = Math.abs(b.vy);
        } else if (b.y > b.maxY) {
          b.y = b.maxY;
          b.vy = -Math.abs(b.vy);
        }
      }
    }

    if (game.rotators) {
      for (let i = 0; i < game.rotators.length; i++) {
        const rot = game.rotators[i];
        rot.angle += rot.speed * dt;
      }
    }
  }

  function renderMovingMechanisms() {
    // Sliding heavy stone blockers
    if (game.blockers) {
      game.blockers.forEach((b) => {
        ctx.save();
        ctx.fillStyle = "rgba(4, 7, 11, 0.5)";
        ctx.fillRect(b.x + 4, b.y + 5, b.w, b.h);

        const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
        grad.addColorStop(0, "#5b6469");
        grad.addColorStop(1, "#2a3136");
        ctx.fillStyle = grad;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
        ctx.lineWidth = 1.5;
        drawRoundedRectPath(ctx, b.x, b.y, b.w, b.h, 3);
        ctx.fill();
        ctx.stroke();

        // Central glowing rune stripe
        ctx.fillStyle = "rgba(251, 191, 36, 0.75)";
        ctx.fillRect(b.x + b.w / 2 - 2, b.y + 6, 4, b.h - 12);
        ctx.restore();
      });
    }

    // Rotating stone-and-energy barriers
    if (game.rotators) {
      game.rotators.forEach((rot) => {
        const ux = Math.cos(rot.angle);
        const uy = Math.sin(rot.angle);
        const ax = rot.x - ux * rot.halfLen;
        const ay = rot.y - uy * rot.halfLen;
        const bx = rot.x + ux * rot.halfLen;
        const by = rot.y + uy * rot.halfLen;

        ctx.save();
        // Sweeping barrier shadow
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(4, 7, 11, 0.45)";
        ctx.lineWidth = rot.thickness * 2 + 2;
        ctx.beginPath();
        ctx.moveTo(ax + 3, ay + 4);
        ctx.lineTo(bx + 3, by + 4);
        ctx.stroke();

        // Barrier body
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = rot.thickness * 2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Glowing amber edge beam
        ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Center pivot hub
        ctx.fillStyle = "#1e293b";
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rot.x, rot.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
    }
  }

  function startLevel2() {
    clearMovementInput();
    closeCluePanel();
    setInventoryOpen(false);
    game.level = 2;
    game.tutorialDismissed = true;
    game.player = createInitialPlayer();
    game.timeRemaining = 180; // 3:00 challenge timer in Obsidian Temple
    game.artifacts = createInitialArtifacts();
    game.gates = createInitialGates();
    game.routePuzzle = createInitialRoutePuzzle();
    game.sentinels = createLevel2Sentinels();
    game.blockers = createMovingBlockers(2);
    game.rotators = createRotatingBarriers(2);
    game.hazards = createInitialHazards(2);
    game.nearbyGateId = null;
    game.selectedArtifactId = null;
    game.discoveredClues = new Set();
    game.nearbyClueId = null;
    game.visitedZones = new Set(["entrance"]);
    game.currentZoneLabel = "OBSIDIAN GATE";
    game.pickupBursts = [];
    game.floatingPopups = [];
    game.elapsedTime = 0;
    game.accumulator = 0;
    game.hudSyncTimer = 0;
    setState(GAME_STATES.PLAYING);
    game.floatingPopups.push({
      x: CONFIG.WIDTH / 2,
      y: CONFIG.HEIGHT - 96,
      text: "Level 2: Obsidian Temple — Narrow paths & Sentinels!",
      color: [251, 146, 60],
      life: 0,
      maxLife: 2.2,
    });
    canvas.focus();
  }

  function updateLevel2Obstacles(p, dt) {
    if (game.level !== 2 || !game.sentinels) return;
    for (let i = 0; i < game.sentinels.length; i++) {
      const s = game.sentinels[i];
      s.x += s.vx * dt;
      if (s.x < s.minX) {
        s.x = s.minX;
        s.vx = Math.abs(s.vx);
      } else if (s.x > s.maxX) {
        s.x = s.maxX;
        s.vx = -Math.abs(s.vx);
      }
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);

      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const hitDist = s.r + CONFIG.PLAYER_COLLIDER_RADIUS + 2;
      if (s.cooldown === 0 && dx * dx + dy * dy <= hitDist * hitDist) {
        s.cooldown = 0.85;
        const len = Math.max(1, Math.hypot(dx, dy));
        p.vx = (dx / len) * 260;
        p.vy = (dy / len) * 260;
        game.score = Math.max(0, game.score - 25);
        playSfx("hit");
        spawnPickupBurst(s.x, s.y, [249, 115, 22]);
        game.floatingPopups.push({
          x: p.x,
          y: p.y - 20,
          text: "Sentinel hit! -25",
          color: [251, 113, 133],
          life: 0,
          maxLife: 1.0,
        });
        bumpHudPill(ui.scoreValue.parentElement);
        syncHud();
      }
    }
  }

  function renderLevel2Environment() {
    if (game.level !== 2) return;

    // Warm obsidian-amber temple atmospheric wash
    ctx.save();
    ctx.fillStyle = "rgba(42, 18, 12, 0.24)";
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Extra narrow-corridor obsidian walls
    LEVEL2_WALLS.forEach((w) => {
      ctx.fillStyle = "rgba(4, 6, 10, 0.52)";
      ctx.fillRect(w.x + 5, w.y + 7, w.w, w.h);

      const g = ctx.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
      g.addColorStop(0, "#3b2f35");
      g.addColorStop(1, "#1a141a");
      ctx.fillStyle = g;
      ctx.strokeStyle = "rgba(251, 146, 60, 0.42)";
      ctx.lineWidth = 1.4;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    });

    // Sweeping arcane sentinel traps
    if (game.sentinels) {
      const t = game.ambientTime;
      game.sentinels.forEach((s) => {
        // Patrol track line
        ctx.strokeStyle = "rgba(249, 115, 22, 0.18)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(s.minX, s.y);
        ctx.lineTo(s.maxX, s.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing sentinel orb
        const glow = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r * 2.4);
        glow.addColorStop(0, "rgba(251, 146, 60, 0.72)");
        glow.addColorStop(0.5, "rgba(220, 38, 38, 0.28)");
        glow.addColorStop(1, "rgba(220, 38, 38, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#fb923c";
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (0.9 + Math.sin(t * 7) * 0.08), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }

    ctx.restore();
  }

  function resetWorld() {
    clearMovementInput();
    closeCluePanel();
    game.player = createInitialPlayer();
    game.level = LEVEL_CONFIG.number;
    game.sentinels = [];
    game.blockers = createMovingBlockers(1);
    game.rotators = createRotatingBarriers(1);
    game.hazards = createInitialHazards(1);
    game.score = 0;
    game.timeRemaining = LEVEL_CONFIG.timeLimit;
    game.artifacts = createInitialArtifacts();
    game.gates = createInitialGates();
    game.routePuzzle = createInitialRoutePuzzle();
    game.hiddenPathActive = false;
    game.secretPassageOpen = false;
    game.nearbyGateId = null;
    game.selectedArtifactId = null;
    game.selectedArtifactId = null;
    game.discoveredClues = new Set();
    game.nearbyClueId = null;
    game.visitedZones = new Set(["entrance"]);
    game.currentZoneLabel = "ENTRANCE";
    game.pickupBursts = [];
    game.floatingPopups = [];
    game.elapsedTime = 0;
    game.accumulator = 0;
    game.hudSyncTimer = 0;
    syncHud();
  }

  function findClueById(id) {
    return CLUES.find((c) => c.id === id) || null;
  }

  function findNearestClue(px, py, maxRadius) {
    let best = null;
    let bestDistSq = maxRadius * maxRadius;
    for (let i = 0; i < CLUES.length; i++) {
      const clue = CLUES[i];
      const dx = px - clue.x;
      const dy = py - clue.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = clue;
      }
    }
    return best;
  }

  function closeCluePanel() {
    game.activeClueId = null;
    if (ui.cluePanel) {
      ui.cluePanel.hidden = true;
    }
    if (ui.tutorialBanner && game.state === GAME_STATES.PLAYING && !game.tutorialDismissed) {
      ui.tutorialBanner.hidden = false;
    }
  }

  function openClue(clue) {
    if (!clue) return;
    if (ui.tutorialBanner) {
      ui.tutorialBanner.hidden = true;
    }
    const isNew = !game.discoveredClues.has(clue.id);

    if (isNew) {
      game.discoveredClues.add(clue.id);
      playSfx("clue");
      game.score += LEVEL_CONFIG.scorePerClue;
      spawnPickupBurst(clue.x, clue.y, [251, 191, 36]);
      bumpHudPill(ui.cluesPill);
      bumpHudPill(ui.scoreValue.parentElement);

      // Award bonus when all 4 interconnected route cipher clues are gathered
      const cipherClues = CLUES.filter((c) => c.cipherIndex);
      if (cipherClues.every((c) => game.discoveredClues.has(c.id))) {
        const justCompleted = Boolean(clue.cipherIndex);
        if (justCompleted) {
          game.score += 200;
          game.floatingPopups.push({
            x: clue.x,
            y: clue.y - 26,
            text: "Full Route Cipher Unlocked! +200",
            color: [94, 234, 212],
            life: 0,
            maxLife: 1.8,
          });
        }
      }
      syncHud();
    }

    game.activeClueId = clue.id;
    ui.clueGlyph.innerHTML = CLUE_SVG_ICONS[clue.symbol] || CLUE_SVG_ICONS.diamond;
    ui.clueTitle.textContent = clue.title;
    ui.clueText.textContent = clue.text;
    ui.clueBadge.textContent = isNew ? `NEW CLUE · +${LEVEL_CONFIG.scorePerClue}` : "LOGGED";
    ui.clueBadge.dataset.repeat = String(!isNew);
    ui.clueProgress.textContent = `Clues discovered: ${game.discoveredClues.size}/${CLUES.length}`;
    ui.cluePanel.hidden = false;
  }

  function toggleInvestigateClue() {
    if (game.state !== GAME_STATES.PLAYING) return false;
    if (game.activeClueId) {
      closeCluePanel();
      return true;
    }
    const clue = findClueById(game.nearbyClueId);
    if (clue) {
      openClue(clue);
      return true;
    }
    return false;
  }

  function toggleDebug() {
    game.debug = !game.debug;
    ui.debugBtn.setAttribute("aria-pressed", String(game.debug));
    ui.fpsReadout.hidden = !game.debug;
  }

  // --- Input Handling ---

  function pushAxisKey(code) {
    const binding = MOVE_KEY_MAP[code];
    if (!binding) return;
    const stack = binding.axis === "x" ? input.axisXStack : input.axisYStack;
    if (!stack.includes(code)) {
      stack.push(code);
    }
  }

  function removeAxisKey(code) {
    const binding = MOVE_KEY_MAP[code];
    if (!binding) return;
    const stack = binding.axis === "x" ? input.axisXStack : input.axisYStack;
    const idx = stack.indexOf(code);
    if (idx !== -1) {
      stack.splice(idx, 1);
    }
  }

  function getMoveAxis() {
    // Last-key-wins on each axis prevents awkward deadlocks during quick reversals
    const lastX = input.axisXStack[input.axisXStack.length - 1];
    const lastY = input.axisYStack[input.axisYStack.length - 1];
    let x = lastX ? MOVE_KEY_MAP[lastX].dir : 0;
    let y = lastY ? MOVE_KEY_MAP[lastY].dir : 0;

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

    // Never trap OS/browser modifier shortcuts (e.g. Ctrl+W, Alt+Left)
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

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
      if (code === "Escape") {
        if (game.inventoryOpen) {
          setInventoryOpen(false);
          return;
        }
        if (game.activeClueId) {
          closeCluePanel();
          return;
        }
        togglePause();
        return;
      }

      if ((code === "KeyI" || code === "Tab") && game.state !== GAME_STATES.MENU) {
        event.preventDefault();
        toggleInventory();
        return;
      }

      if (code === "KeyM") {
        toggleMute();
        return;
      }

      if (code === "KeyP") {
        togglePause();
        return;
      }

      if (code === "KeyE" && game.state === GAME_STATES.PLAYING) {
        if (game.activeClueId || game.nearbyClueId) {
          toggleInvestigateClue();
          return;
        }
        if (game.nearbyGateId) {
          tryUnlockNearbyGate();
          return;
        }
        return;
      }

      if ((code === "Enter" || code === "Space") && game.state === GAME_STATES.PLAYING) {
        if (game.activeClueId || game.nearbyClueId) {
          toggleInvestigateClue();
          return;
        }
        if (game.nearbyGateId) {
          tryUnlockNearbyGate();
          return;
        }
      }

      if (code === "KeyR" && game.state !== GAME_STATES.MENU) {
        resetWorld();
        if (game.state !== GAME_STATES.PLAYING) {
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
    pushAxisKey(code);
  }

  function handleKeyUp(event) {
    input.keys.delete(event.code);
    removeAxisKey(event.code);
  }

  function handleWindowBlur() {
    clearMovementInput();
    input.pointer.down = false;
  }

  function handleVisibilityChange() {
    if (document.hidden && game.state === GAME_STATES.PLAYING) {
      togglePause();
    }
  }

  // --- Simulation Update ---

  function updateAtmosphere(dt) {
    game.ambientTime += dt;

    // Keep idle breathing, scarf flutter, and lantern flicker alive on menu
    if (game.state === GAME_STATES.MENU) {
      const p = game.player;
      p.animTime += dt;
      updatePlayerBlink(p, dt);
    }

    atmosphere.dust.forEach((m) => {
      m.x += (m.vx + Math.sin(game.ambientTime * 0.7 + m.phase) * 4) * dt;
      m.y += (m.vy + Math.cos(game.ambientTime * 0.5 + m.phase) * 2.5) * dt;
      if (m.x > CONFIG.WIDTH + 10) m.x = -10;
      if (m.y > CONFIG.HEIGHT + 10) m.y = -10;
    });

    atmosphere.embers.forEach((em) => {
      em.life += em.speed * dt;
      if (em.life >= 1) em.life -= 1;
    });
  }

  function updatePlayerBlink(p, dt) {
    p.blinkTimer -= dt;
    if (p.blinkTimer <= 0) {
      if (p.isBlinking) {
        p.isBlinking = false;
        p.blinkTimer = 2.4 + Math.random() * 2.8;
      } else {
        p.isBlinking = true;
        p.blinkTimer = 0.12;
      }
    }
  }

  function resolveFacing(p, vx, vy) {
    const absX = Math.abs(vx);
    const absY = Math.abs(vy);
    const hysteresis = 1.15;

    if (p.facing === "left" || p.facing === "right") {
      if (absY > absX * hysteresis) return vy < 0 ? "up" : "down";
      return vx < 0 ? "left" : "right";
    }
    if (absX > absY * hysteresis) return vx < 0 ? "left" : "right";
    return vy < 0 ? "up" : "down";
  }

  function spawnFootstepDust(p, side) {
    const perpX = p.facing === "up" || p.facing === "down" ? side * 5.5 : 0;
    const perpY = p.facing === "left" || p.facing === "right" ? side * 2 : 0;
    p.footsteps.push({
      x: p.x + perpX + (Math.random() - 0.5) * 2,
      y: p.y + 10 + perpY,
      r: 2.6 + Math.random() * 1.4,
      life: 0,
      maxLife: 0.42,
    });
    if (p.footsteps.length > 16) {
      p.footsteps.shift();
    }
  }

  function resolveCircleRect(p, radius, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(p.x, rx + rw));
    const closestY = Math.max(ry, Math.min(p.y, ry + rh));
    const dx = p.x - closestX;
    const dy = p.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= radius * radius) return false;

    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const overlap = radius - dist;
      const nx = dx / dist;
      const ny = dy / dist;
      p.x += nx * overlap;
      p.y += ny * overlap;

      // Remove inward velocity component so the explorer glides smoothly along walls
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) {
        p.vx -= vn * nx;
        p.vy -= vn * ny;
      }
    } else {
      // Fallback if center is strictly inside the rect: push out nearest edge
      const left = p.x - rx;
      const right = rx + rw - p.x;
      const top = p.y - ry;
      const bottom = ry + rh - p.y;
      const minEdge = Math.min(left, right, top, bottom);
      if (minEdge === left) p.x = rx - radius;
      else if (minEdge === right) p.x = rx + rw + radius;
      else if (minEdge === top) p.y = ry - radius;
      else p.y = ry + rh + radius;
    }
    return true;
  }

  function resolveCircleObstacle(p, radius, ox, oy, orad) {
    const dx = p.x - ox;
    const dy = p.y - oy;
    const minDist = radius + orad;
    const distSq = dx * dx + dy * dy;

    if (distSq >= minDist * minDist || distSq < 1e-6) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    p.x += nx * overlap;
    p.y += ny * overlap;

    const vn = p.vx * nx + p.vy * ny;
    if (vn < 0) {
      p.vx -= vn * nx;
      p.vy -= vn * ny;
    }
    return true;
  }

  function resolveCircleCapsule(p, radius, ax, ay, bx, by, cr) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 1e-6) {
      t = ((p.x - ax) * abx + (p.y - ay) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    return resolveCircleObstacle(p, radius, cx, cy, cr);
  }

  function resolveRuinCollisions(p) {
    const r = CONFIG.PLAYER_COLLIDER_RADIUS;
    const footOffY = CONFIG.PLAYER_FOOT_OFFSET_Y;
    const contacts = new Set();

    // Shift to the explorer's foot position for natural 2.5D depth against walls
    p.y += footOffY;

    // Two iterations keep corners, fallen drums, and tight doorway seams smooth
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < RUIN_COLLIDERS.length; i++) {
        const col = RUIN_COLLIDERS[i];
        let hit = false;

        if (col.shape === "rect") {
          hit = resolveCircleRect(p, r, col.x, col.y, col.w, col.h);
        } else if (col.shape === "circle") {
          hit = resolveCircleObstacle(p, r, col.x, col.y, col.r);
        } else if (col.shape === "capsule") {
          hit = resolveCircleCapsule(p, r, col.ax, col.ay, col.bx, col.by, col.r);
        }

        if (hit) contacts.add(col.category);
      }

      // Locked ancient gates block passage until unlocked by required artifacts or clues
      for (let i = 0; i < game.gates.length; i++) {
        const g = game.gates[i];
        if (g.unlocked) continue;
        if (resolveCircleRect(p, r, g.x, g.y, g.w, g.h)) {
          contacts.add("gate");
        }
      }

      // Level 2 Obsidian Temple narrow-corridor walls
      if (game.level === 2) {
        for (let i = 0; i < LEVEL2_WALLS.length; i++) {
          const lw = LEVEL2_WALLS[i];
          if (resolveCircleRect(p, r, lw.x, lw.y, lw.w, lw.h)) {
            contacts.add("temple_wall");
          }
        }
      }

      // Moving stone blockers
      if (game.blockers) {
        for (let i = 0; i < game.blockers.length; i++) {
          const b = game.blockers[i];
          if (resolveCircleRect(p, r, b.x, b.y, b.w, b.h)) {
            contacts.add("blocker");
          }
        }
      }

      // Rotating stone barriers (oriented capsules)
      if (game.rotators) {
        for (let i = 0; i < game.rotators.length; i++) {
          const rot = game.rotators[i];
          const ux = Math.cos(rot.angle);
          const uy = Math.sin(rot.angle);
          const ax = rot.x - ux * rot.halfLen;
          const ay = rot.y - uy * rot.halfLen;
          const bx = rot.x + ux * rot.halfLen;
          const by = rot.y + uy * rot.halfLen;
          if (resolveCircleCapsule(p, r, ax, ay, bx, by, rot.thickness)) {
            contacts.add("rotator");
          }
        }
      }

      // Clamp to single-screen canvas boundaries (stops cleanly at south doorway edge)
      if (p.x < r) {
        p.x = r;
        if (p.vx < 0) p.vx = 0;
        contacts.add("boundary");
      } else if (p.x > CONFIG.WIDTH - r) {
        p.x = CONFIG.WIDTH - r;
        if (p.vx > 0) p.vx = 0;
        contacts.add("boundary");
      }

      if (p.y < r) {
        p.y = r;
        if (p.vy < 0) p.vy = 0;
        contacts.add("boundary");
      } else if (p.y > CONFIG.HEIGHT - r - 2) {
        p.y = CONFIG.HEIGHT - r - 2;
        if (p.vy > 0) p.vy = 0;
        contacts.add("boundary");
      }
    }

    p.y -= footOffY;
    p.contacts = Array.from(contacts);
  }

  function spawnPickupBurst(x, y, color) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 28 + Math.random() * 58;
      game.pickupBursts.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
      });
    }
  }

  function updateExplorationAndArtifacts(p) {
    let hudChanged = false;

    // Check which named ruin zone the explorer is currently inside
    for (let i = 0; i < EXPLORATION_ZONES.length; i++) {
      const z = EXPLORATION_ZONES[i];
      if (p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h) {
        if (game.currentZoneLabel !== z.label) {
          game.currentZoneLabel = z.label;
          hudChanged = true;
        }
        if (!game.visitedZones.has(z.id)) {
          game.visitedZones.add(z.id);
          game.score += z.isChamber ? LEVEL_CONFIG.scorePerChamber : LEVEL_CONFIG.scorePerZone;
          bumpHudPill(ui.explorePill);
          bumpHudPill(ui.scoreValue.parentElement);
          hudChanged = true;
        }
        break;
      }
    }

    // Track closest locked ancient gate
    const nearGate = findNearestLockedGate(p.x, p.y, 38);
    game.nearbyGateId = nearGate ? nearGate.id : null;

    // Track closest ancient inscription/clue & auto-dismiss if player walks away
    const nearest = findNearestClue(p.x, p.y, LEVEL_CONFIG.clueInteractRadius);
    game.nearbyClueId = nearest ? nearest.id : null;

    if (game.activeClueId) {
      const active = findClueById(game.activeClueId);
      if (!active) {
        closeCluePanel();
      } else {
        const dx = p.x - active.x;
        const dy = p.y - active.y;
        if (dx * dx + dy * dy > LEVEL_CONFIG.clueAutoCloseRadius * LEVEL_CONFIG.clueAutoCloseRadius) {
          closeCluePanel();
        }
      }
    }

    // Check artifact collection (Golden Keys, Crystal Fragments, Mysterious Relics)
    const pickupSq = LEVEL_CONFIG.artifactPickupRadius * LEVEL_CONFIG.artifactPickupRadius;
    for (let i = 0; i < game.artifacts.length; i++) {
      const art = game.artifacts[i];
      if (art.collected) continue;
      const dx = p.x - art.x;
      const dy = p.y - art.y;
      if (dx * dx + dy * dy <= pickupSq) {
        art.collected = true;
        playSfx("pickup");
        game.selectedArtifactId = art.id;
        // Special artifact effects: activate mechanisms, reveal hidden pathways, unlock secret passage
        if (art.id === "relic_shrine" && !game.hiddenPathActive) {
      game.hiddenPathActive = true;
      if (game.rotators) {
        game.rotators.forEach((rot) => {
          rot.speed *= 0.6;
        });
      }
      game.floatingPopups.push({
        x: RUIN.plaza.x,
        y: 162,
        text: "Echo Astrolabe: Mechanisms slowed & hidden path revealed!",
        color: [192, 132, 252],
        life: 0,
        maxLife: 2.2,
      });
    } else if (art.id === "relic_vault" && !game.secretPassageOpen) {
      game.secretPassageOpen = true;
      game.floatingPopups.push({
        x: art.x,
        y: art.y - 26,
        text: "Vault Signet: Secret passage illuminated!",
        color: [251, 191, 36],
        life: 0,
        maxLife: 2.2,
      });
    }
        const pts = art.points || LEVEL_CONFIG.scorePerArtifact;
        game.score += pts;
        spawnPickupBurst(art.x, art.y, art.color);
        game.floatingPopups.push({
          x: art.x,
          y: art.y - 12,
          text: `+${pts} ${art.name}`,
          color: art.color,
          life: 0,
          maxLife: 1.15,
        });
        bumpHudPill(ui.artifactsPill);
        bumpHudPill(ui.scoreValue.parentElement);
        hudChanged = true;
      }
    }

    if (hudChanged) {
      syncHud();
    }

    // Clear level once all relics are collected
    if (game.artifacts.every((a) => a.collected)) {
      clearMovementInput();
      setState(GAME_STATES.COMPLETE);
    }
  }

  function update(dt) {
    game.elapsedTime += dt;

    // Countdown expedition timer only when the level defines a time limit
    if (game.level === 2 || LEVEL_CONFIG.timeLimit !== null) {
      game.timeRemaining = Math.max(0, game.timeRemaining - dt);
      if (game.timeRemaining <= 0) {
        clearMovementInput();
        setState(GAME_STATES.TIME_UP);
        return;
      }
    }

    const p = game.player;
    const axis = getMoveAxis();
    const hasInput = axis.x !== 0 || axis.y !== 0;
    const targetVx = axis.x * p.speed;
    const targetVy = axis.y * p.speed;

    // Frame-rate independent smooth acceleration & crisp stop deceleration
    const rate = hasInput ? CONFIG.PLAYER_ACCEL : CONFIG.PLAYER_DECEL;
    const blend = 1 - Math.exp(-rate * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    // Snap tiny residual drift cleanly to zero
    if (!hasInput && Math.hypot(p.vx, p.vy) < CONFIG.PLAYER_STOP_SPEED) {
      p.vx = 0;
      p.vy = 0;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    updateMovingMechanisms(dt);
    updateHazards(p, dt);
    resolveRuinCollisions(p);
    updateLevel2Obstacles(p, dt);
    updateRoutePuzzle(p, dt);
    updateExitGate(p);
    updateExplorationAndArtifacts(p);

    // Update artifact pickup burst particles
    for (let i = game.pickupBursts.length - 1; i >= 0; i--) {
      const b = game.pickupBursts[i];
      b.life += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.94;
      b.vy *= 0.94;
      if (b.life >= b.maxLife) {
        game.pickupBursts.splice(i, 1);
      }
    }

    // Update floating pickup score popups
    for (let i = game.floatingPopups.length - 1; i >= 0; i--) {
      const pop = game.floatingPopups[i];
      pop.life += dt;
      pop.y -= 24 * dt;
      if (pop.life >= pop.maxLife) {
        game.floatingPopups.splice(i, 1);
      }
    }

    // Smoothly slide unlocked ancient gates open
    for (let i = 0; i < game.gates.length; i++) {
      const g = game.gates[i];
      if (g.unlocked && g.openProgress < 1) {
        g.openProgress = Math.min(1, g.openProgress + dt * 2.1);
      }
    }

    // Periodic timer readout sync (~10 Hz to minimize DOM churn)
    game.hudSyncTimer += dt;
    if (game.hudSyncTimer >= 0.1) {
      game.hudSyncTimer = 0;
      syncHud();
    }

    const speed = Math.hypot(p.vx, p.vy);
    const isMoving = hasInput || speed > 14;
    p.animState = isMoving ? "walk" : "idle";
    p.animTime += dt;
    updatePlayerBlink(p, dt);

    if (hasInput) {
      // Respond immediately to player steering direction
      p.angle = Math.atan2(axis.y, axis.x);
      p.facing = resolveFacing(p, axis.x, axis.y);
    } else if (speed > 14) {
      p.angle = Math.atan2(p.vy, p.vx);
      p.facing = resolveFacing(p, p.vx, p.vy);
    }

    if (isMoving) {
      const speedNorm = Math.min(speed / p.speed, 1.15);
      p.walkPhase += dt * (4.5 + speedNorm * 7.2);
      p.strideWeight = Math.min(1, p.strideWeight + dt * 9);

      // Emit a subtle stone-dust puff on each foot plant
      const stepIndex = Math.floor(p.walkPhase / Math.PI);
      if (stepIndex !== p.lastStepIndex) {
        p.lastStepIndex = stepIndex;
        spawnFootstepDust(p, stepIndex % 2 === 0 ? -1 : 1);
      }
    } else {
      // Smoothly return legs & bounce to idle resting pose
      p.strideWeight = Math.max(0, p.strideWeight - dt * 7);
    }

    // Update fading footstep puffs
    for (let i = p.footsteps.length - 1; i >= 0; i--) {
      p.footsteps[i].life += dt;
      if (p.footsteps[i].life >= p.footsteps[i].maxLife) {
        p.footsteps.splice(i, 1);
      }
    }
  }

  // --- Rendering ---

  function renderChamberAtmosphere() {
    const t = game.ambientTime;

    // Breathing cyan-jade arcane light in each hidden chamber & doorway mist
    RUIN.hiddenChambers.forEach((ch, idx) => {
      const pulse = 0.72 + Math.sin(t * 1.45 + idx * 1.9) * 0.28;
      const [r, g, b] = ch.color;

      const glow = ctx.createRadialGradient(
        ch.seal.x,
        ch.seal.y,
        4,
        ch.seal.x,
        ch.seal.y,
        ch.seal.r * 2.5
      );
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.24 * pulse})`);
      glow.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${0.08 * pulse})`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ch.seal.x, ch.seal.y, ch.seal.r * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle drifting mist leaking from hidden chamber thresholds
      const drift = Math.sin(t * 0.7 + idx * 2.4) * 8;
      const mist = ctx.createRadialGradient(
        ch.door.x + drift,
        ch.door.y,
        4,
        ch.door.x + drift,
        ch.door.y,
        52
      );
      mist.addColorStop(0, `rgba(148, 226, 222, ${0.11 * pulse})`);
      mist.addColorStop(1, "rgba(148, 226, 222, 0)");
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.ellipse(ch.door.x + drift, ch.door.y, 52, 30, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Subtle pulsing rune aura on northern monolith shrine
    const mPulse = 0.65 + Math.sin(t * 1.8) * 0.35;
    const mGlow = ctx.createRadialGradient(
      RUIN.monolith.x,
      RUIN.monolith.y - 4,
      4,
      RUIN.monolith.x,
      RUIN.monolith.y - 4,
      62
    );
    mGlow.addColorStop(0, `rgba(94, 234, 212, ${0.22 * mPulse})`);
    mGlow.addColorStop(1, "rgba(94, 234, 212, 0)");
    ctx.fillStyle = mGlow;
    ctx.beginPath();
    ctx.arc(RUIN.monolith.x, RUIN.monolith.y - 4, 62, 0, Math.PI * 2);
    ctx.fill();

    // Faint seam glow pulsing on SE sealed vault
    const v = RUIN.sealedVault;
    const vPulse = 0.6 + Math.sin(t * 1.15 + 1.2) * 0.4;
    const vGlow = ctx.createRadialGradient(v.seamX, v.seamY, 2, v.seamX, v.seamY, 44);
    vGlow.addColorStop(0, `rgba(56, 189, 248, ${0.2 * vPulse})`);
    vGlow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = vGlow;
    ctx.beginPath();
    ctx.arc(v.seamX, v.seamY, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  function renderBrazierLightPools() {
    const t = game.ambientTime;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    RUIN.braziers.forEach((b) => {
      const flicker =
        0.84 +
        Math.sin(t * 7.8 + b.phase) * 0.08 +
        Math.sin(t * 13.4 + b.phase * 2.1) * 0.06;
      const radius = 84 * flicker;

      const glow = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, radius);
      glow.addColorStop(0, `rgba(251, 146, 60, ${0.26 * flicker})`);
      glow.addColorStop(0.42, `rgba(217, 119, 6, ${0.1 * flicker})`);
      glow.addColorStop(1, "rgba(217, 119, 6, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  function renderBrazierFlames() {
    const t = game.ambientTime;
    RUIN.braziers.forEach((b) => {
      const sway = Math.sin(t * 10 + b.phase) * 1.8;
      const tall = 1 + Math.sin(t * 14 + b.phase * 1.7) * 0.22;

      // Outer amber flame tongue
      ctx.fillStyle = "rgba(249, 115, 22, 0.9)";
      ctx.beginPath();
      ctx.moveTo(b.x - 5.5, b.y + 1);
      ctx.quadraticCurveTo(b.x - 4, b.y - 7 * tall, b.x + sway, b.y - 12 * tall);
      ctx.quadraticCurveTo(b.x + 4, b.y - 7 * tall, b.x + 5.5, b.y + 1);
      ctx.closePath();
      ctx.fill();

      // Hot pale-gold core
      ctx.fillStyle = "rgba(254, 243, 199, 0.95)";
      ctx.beginPath();
      ctx.arc(b.x + sway * 0.3, b.y - 1.5, 3.2 * tall, 0, Math.PI * 2);
      ctx.fill();
    });

    // Rising embers from braziers
    atmosphere.embers.forEach((em) => {
      const alpha = (1 - em.life) * 0.85;
      const ex = em.brazier.x + em.driftX * em.life + Math.sin(em.life * 8 + em.brazier.phase) * 3;
      const ey = em.brazier.y - 4 - em.life * 34;
      ctx.fillStyle = `rgba(253, 186, 116, ${alpha})`;
      ctx.beginPath();
      ctx.arc(ex, ey, em.size * (1 - em.life * 0.5), 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function renderMoonlightShaftsAndDust() {
    const t = game.ambientTime;

    // Soft angled shafts of dusty moonlight from ceiling breaches
    ctx.save();
    RUIN.lightShafts.forEach((s, idx) => {
      const breath = s.alpha * (0.86 + Math.sin(t * 0.45 + idx * 1.4) * 0.14);
      const grad = ctx.createLinearGradient(s.x, 0, s.x + s.skew * 0.65, CONFIG.HEIGHT * 0.85);
      grad.addColorStop(0, `rgba(186, 224, 245, ${breath * 1.25})`);
      grad.addColorStop(0.55, `rgba(148, 198, 224, ${breath * 0.55})`);
      grad.addColorStop(1, "rgba(148, 198, 224, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(s.x, 0);
      ctx.lineTo(s.x + s.width, 0);
      ctx.lineTo(s.x + s.width + s.skew, CONFIG.HEIGHT);
      ctx.lineTo(s.x + s.skew - 24, CONFIG.HEIGHT);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();

    // Floating dust motes / luminous sanctuary spores
    atmosphere.dust.forEach((m) => {
      const twinkle = 0.65 + Math.sin(t * 1.9 + m.phase) * 0.35;
      ctx.fillStyle = `${m.hue}${m.baseAlpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // Atmospheric twilight vignette framing the single-screen ruin
    const vig = ctx.createRadialGradient(
      CONFIG.WIDTH * 0.5,
      CONFIG.HEIGHT * 0.5,
      CONFIG.HEIGHT * 0.36,
      CONFIG.WIDTH * 0.5,
      CONFIG.HEIGHT * 0.5,
      CONFIG.WIDTH * 0.64
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(4, 7, 11, 0.54)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  }

  function getLanternWorldPos(p) {
    const t = p.animTime;
    const w = p.strideWeight;
    const bob = Math.abs(Math.sin(p.walkPhase)) * 2.6 * w;
    const breathe = Math.sin(t * 2.9) * 1.1 * (1 - w);
    const armSwing = Math.sin(p.walkPhase) * 2.4 * w;

    if (p.facing === "up") {
      return { x: p.x + 12, y: p.y - 3 - bob - breathe + armSwing * 0.5 };
    }
    if (p.facing === "down") {
      return { x: p.x + 12, y: p.y - 1 - bob - breathe - armSwing * 0.5 };
    }
    const dir = p.facing === "left" ? -1 : 1;
    return { x: p.x + dir * (13 + armSwing * 0.6), y: p.y - 2 - bob - breathe };
  }

  function renderExplorerLanternGlow() {
    const p = game.player;
    const lamp = getLanternWorldPos(p);
    const flicker =
      0.9 + Math.sin(game.ambientTime * 8.4) * 0.06 + Math.sin(game.ambientTime * 15.2) * 0.04;
    const radius = 92 * flicker;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, radius);
    glow.addColorStop(0, `rgba(253, 224, 130, ${0.22 * flicker})`);
    glow.addColorStop(0.38, `rgba(245, 158, 11, ${0.1 * flicker})`);
    glow.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderFootstepDust(p) {
    p.footsteps.forEach((f) => {
      const k = f.life / f.maxLife;
      const alpha = (1 - k) * 0.34;
      const rad = f.r + k * 5.2;
      ctx.fillStyle = `rgba(176, 186, 190, ${alpha})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawExplorerBoot(c, x, y, w, h) {
    c.fillStyle = "#3a2518";
    c.strokeStyle = "#1b110b";
    c.lineWidth = 1.2;
    drawRoundedRectPath(c, x - w / 2, y - h / 2, w, h, 2.5);
    c.fill();
    c.stroke();
    // Subtle leather highlight on toe
    c.fillStyle = "rgba(180, 132, 92, 0.35)";
    c.fillRect(x - w / 2 + 1.5, y - h / 2 + 1, w - 3, 2);
  }

  function drawExplorerLantern(c, x, y, sway) {
    c.save();
    c.translate(x, y);
    c.rotate(sway);

    // Brass handle
    c.strokeStyle = "#c99b52";
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, -4.5, 2.6, Math.PI, 0);
    c.stroke();

    // Lantern housing cap & base
    c.fillStyle = "#5c4328";
    c.fillRect(-3.6, -3.5, 7.2, 2);
    c.fillRect(-3.2, 3.2, 6.4, 2);

    // Warm glass globe
    c.fillStyle = "#fef08a";
    c.strokeStyle = "#926227";
    c.lineWidth = 1;
    drawRoundedRectPath(c, -3.2, -2, 6.4, 5.4, 2);
    c.fill();
    c.stroke();

    // Bright flame core
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 0.8, 1.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawExplorerHat(c, y, tilt, facing) {
    c.save();
    c.translate(0, y);
    c.rotate(tilt);

    // Wide brim shadow underside
    c.fillStyle = "#3a2315";
    c.beginPath();
    c.ellipse(0, 2.6, 13.5, 6.2, 0, 0, Math.PI * 2);
    c.fill();

    // Main leather brim
    const brimGrad = c.createLinearGradient(-13, -3, 13, 4);
    brimGrad.addColorStop(0, "#865734");
    brimGrad.addColorStop(0.55, "#6b4326");
    brimGrad.addColorStop(1, "#492c18");
    c.fillStyle = brimGrad;
    c.strokeStyle = "#26160c";
    c.lineWidth = 1.3;
    c.beginPath();
    c.ellipse(0, 1.4, 13.2, 5.4, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Crown body
    const crownShift = facing === "right" ? -1 : 0;
    const crownGrad = c.createLinearGradient(-7, -10, 7, 1);
    crownGrad.addColorStop(0, "#9b6940");
    crownGrad.addColorStop(0.5, "#72492a");
    crownGrad.addColorStop(1, "#4e301a");
    c.fillStyle = crownGrad;
    c.beginPath();
    c.moveTo(-7.2 + crownShift, 1.2);
    c.quadraticCurveTo(-7.6 + crownShift, -9.2, crownShift, -9.4);
    c.quadraticCurveTo(7.6 + crownShift, -9.2, 7.2 + crownShift, 1.2);
    c.closePath();
    c.fill();
    c.stroke();

    // Teal expedition hatband echoing the ancient ruin runes
    c.fillStyle = "#2dd4bf";
    c.fillRect(-6.8 + crownShift, -2.2, 13.6, 2.4);
    c.fillStyle = "#facc15";
    c.fillRect(-1.5 + crownShift, -2.5, 3, 3);

    c.restore();
  }

  function drawExplorerScarfTail(c, anchorX, anchorY, dirX, t, w) {
    const wave1 = Math.sin(t * (4.2 + w * 6.5)) * (2.2 + w * 2.8);
    const wave2 = Math.sin(t * (4.2 + w * 6.5) - 1.2) * (3.2 + w * 3.8);
    const tailLen = 9 + w * 6.5;

    c.fillStyle = "#14b8a6";
    c.strokeStyle = "#0b524c";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(anchorX - 2.4, anchorY);
    c.quadraticCurveTo(
      anchorX + dirX * tailLen * 0.55 + wave1 * 0.4,
      anchorY + 5 + wave1 * 0.25,
      anchorX + dirX * tailLen + wave2 * 0.55,
      anchorY + 9 + Math.abs(wave1) * 0.25
    );
    c.lineTo(
      anchorX + dirX * tailLen + wave2 * 0.55 - 3.6,
      anchorY + 11.5 + Math.abs(wave1) * 0.25
    );
    c.quadraticCurveTo(
      anchorX + dirX * tailLen * 0.45 + wave1 * 0.3,
      anchorY + 6,
      anchorX + 2.2,
      anchorY + 1
    );
    c.closePath();
    c.fill();
    c.stroke();
  }

  function drawExplorerBackpack(c, x, y, w, h, detailed) {
    c.fillStyle = "#4b5a46";
    c.strokeStyle = "#20291e";
    c.lineWidth = 1.2;
    drawRoundedRectPath(c, x - w / 2, y, w, h, 3.5);
    c.fill();
    c.stroke();

    // Rolled sleeping mat strapped to top of pack
    c.fillStyle = "#8a7352";
    drawRoundedRectPath(c, x - w / 2 + 1, y - 3.2, w - 2, 4.6, 2.2);
    c.fill();
    c.stroke();

    if (detailed) {
      // Leather straps & brass buckle
      c.fillStyle = "#5b3b24";
      c.fillRect(x - w / 2 + 2.5, y - 3.2, 2.2, h + 2.6);
      c.fillRect(x + w / 2 - 4.7, y - 3.2, 2.2, h + 2.6);
      // Small glowing cyan relic compass clipped to center pocket
      c.fillStyle = "#67e8f9";
      c.beginPath();
      c.arc(x, y + h * 0.56, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }

  function renderPlayer() {
    const p = game.player;
    renderFootstepDust(p);

    const t = p.animTime;
    const w = p.strideWeight;
    const stride = Math.sin(p.walkPhase) * w;
    const bounce = Math.abs(Math.sin(p.walkPhase)) * 2.6 * w;
    const breathe = Math.sin(t * 2.9) * 1.1 * (1 - w);
    const bodyLift = bounce + breathe;
    const bodyTilt = stride * 0.045;
    const hatLag = Math.sin(p.walkPhase - 0.65) * 1.0 * w;
    const lanternSway = Math.sin(t * 3.1) * 0.08 + stride * 0.14;

    // Grounded contact shadow beneath the explorer
    const shadowScale = 1 - bounce * 0.045;
    ctx.fillStyle = "rgba(4, 7, 11, 0.52)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 10.5, 11.5 * shadowScale, 5.8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);

    const isSide = p.facing === "left" || p.facing === "right";
    if (p.facing === "left") {
      ctx.scale(-1, 1);
    }

    if (p.facing === "up") {
      // --- BACK VIEW (starting pose entering the ruins) ---
      const leftLift = Math.max(0, -stride) * 2.8;
      const rightLift = Math.max(0, stride) * 2.8;
      drawExplorerBoot(ctx, -4.4, 9.2 + stride * 3.0 - leftLift, 5.6, 5.8);
      drawExplorerBoot(ctx, 4.4, 9.2 - stride * 3.0 - rightLift, 5.6, 5.8);

      ctx.save();
      ctx.translate(0, -bodyLift);
      ctx.rotate(bodyTilt);

      // Swinging free left arm & lantern-holding right arm
      ctx.fillStyle = "#9c6b3b";
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = 1.2;
      drawRoundedRectPath(ctx, -11.4, -3.5 - stride * 2.4, 4.6, 8.8, 2.2);
      ctx.fill();
      ctx.stroke();

      drawRoundedRectPath(ctx, 6.8, -3.8 + stride * 1.4, 4.6, 8.4, 2.2);
      ctx.fill();
      ctx.stroke();
      drawExplorerLantern(ctx, 12, -1 + stride * 1.2, lanternSway);

      // Explorer tunic torso
      ctx.fillStyle = "#c08c52";
      drawRoundedRectPath(ctx, -8.2, -5.8, 16.4, 13.5, 4);
      ctx.fill();
      ctx.stroke();

      // Detailed expedition backpack on the back
      drawExplorerBackpack(ctx, 0, -4.2, 13.2, 11.4, true);

      // Flowing teal scarf tails waving behind shoulders
      drawExplorerScarfTail(ctx, -2.5, -5.8, -0.35, t, w);

      // Back of head / dark hair beneath hat
      ctx.fillStyle = "#3c281c";
      ctx.beginPath();
      ctx.arc(0, -10.8, 6.4, 0, Math.PI * 2);
      ctx.fill();

      // Wide-brimmed adventurer hat with slight follow-through tilt
      drawExplorerHat(ctx, -12.6 + hatLag * 0.4, bodyTilt * 0.8, "up");
      ctx.restore();
    } else if (p.facing === "down") {
      // --- FRONT VIEW ---
      const leftLift = Math.max(0, stride) * 2.8;
      const rightLift = Math.max(0, -stride) * 2.8;
      drawExplorerBoot(ctx, -4.5, 9.2 - stride * 3.0 - leftLift, 5.8, 6.0);
      drawExplorerBoot(ctx, 4.5, 9.2 + stride * 3.0 - rightLift, 5.8, 6.0);

      ctx.save();
      ctx.translate(0, -bodyLift);
      ctx.rotate(bodyTilt);

      // Flowing scarf tail peeking behind shoulder
      drawExplorerScarfTail(ctx, -5.8, -5.2, -0.65, t, w);

      // Backpack edges peeking behind shoulders
      drawExplorerBackpack(ctx, 0, -4.2, 17.6, 8.6, false);

      // Explorer tunic torso & leather belt
      const coatGrad = ctx.createLinearGradient(-8, -6, 8, 8);
      coatGrad.addColorStop(0, "#d4a064");
      coatGrad.addColorStop(1, "#9a6938");
      ctx.fillStyle = coatGrad;
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = 1.25;
      drawRoundedRectPath(ctx, -8.2, -5.8, 16.4, 13.6, 4);
      ctx.fill();
      ctx.stroke();

      // Backpack shoulder straps
      ctx.fillStyle = "#4d3522";
      ctx.fillRect(-5.6, -5.6, 2.2, 10.6);
      ctx.fillRect(3.4, -5.6, 2.2, 10.6);

      // Belt & brass buckle
      ctx.fillStyle = "#3a2518";
      ctx.fillRect(-8, 3.6, 16, 2.6);
      ctx.fillStyle = "#eab308";
      ctx.fillRect(-2, 3.2, 4, 3.4);

      // Teal scarf collar
      ctx.fillStyle = "#14b8a6";
      ctx.strokeStyle = "#0b524c";
      ctx.lineWidth = 1.1;
      drawRoundedRectPath(ctx, -7.2, -7.4, 14.4, 4.0, 2);
      ctx.fill();
      ctx.stroke();

      // Free left arm swinging
      ctx.fillStyle = "#b78349";
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = 1.2;
      drawRoundedRectPath(ctx, -11.4, -3.5 + stride * 2.5, 4.6, 8.8, 2.2);
      ctx.fill();
      ctx.stroke();

      // Lantern-holding right arm
      drawRoundedRectPath(ctx, 6.8, -3.2 - stride * 1.4, 4.6, 8.4, 2.2);
      ctx.fill();
      ctx.stroke();
      drawExplorerLantern(ctx, 12, 0.2 - stride * 1.2, lanternSway);

      // Head & expressive face
      ctx.fillStyle = "#f2c6a0";
      ctx.strokeStyle = "#4a2e1d";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, -10.6, 6.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Eyes (periodic idle blink)
      ctx.fillStyle = "#1e1612";
      if (p.isBlinking) {
        ctx.fillRect(-3.6, -10.6, 2.4, 0.9);
        ctx.fillRect(1.2, -10.6, 2.4, 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(-2.4, -10.4, 1.15, 0, Math.PI * 2);
        ctx.arc(2.4, -10.4, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hat
      drawExplorerHat(ctx, -13.0 + hatLag * 0.4, bodyTilt * 0.8, "down");
      ctx.restore();
    } else if (isSide) {
      // --- PROFILE VIEW (facing right; flipped cleanly for left) ---
      const backLift = Math.max(0, -stride) * 2.8;
      const frontLift = Math.max(0, stride) * 2.8;
      drawExplorerBoot(ctx, -2.5 - stride * 5.0, 9.2 - backLift, 6.4, 5.6);
      drawExplorerBoot(ctx, 2.5 + stride * 5.0, 9.2 - frontLift, 6.4, 5.6);

      ctx.save();
      ctx.translate(0, -bodyLift);
      ctx.rotate(bodyTilt * 1.2 + 0.04 * w);

      // Trailing teal scarf tail behind explorer
      drawExplorerScarfTail(ctx, -5.2, -5.4, -1.0, t, w);

      // Backpack mounted on rear
      drawExplorerBackpack(ctx, -7.8, -4.4, 7.6, 10.6, false);

      // Explorer coat profile
      const sideGrad = ctx.createLinearGradient(-6, -6, 6, 8);
      sideGrad.addColorStop(0, "#d4a064");
      sideGrad.addColorStop(1, "#9a6938");
      ctx.fillStyle = sideGrad;
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = 1.2;
      drawRoundedRectPath(ctx, -5.4, -5.8, 11.4, 13.4, 4);
      ctx.fill();
      ctx.stroke();

      // Belt & buckle
      ctx.fillStyle = "#3a2518";
      ctx.fillRect(-5.2, 3.6, 11, 2.5);
      ctx.fillStyle = "#eab308";
      ctx.fillRect(3.2, 3.2, 2.5, 3.2);

      // Scarf collar
      ctx.fillStyle = "#14b8a6";
      ctx.strokeStyle = "#0b524c";
      ctx.lineWidth = 1.1;
      drawRoundedRectPath(ctx, -5.2, -7.4, 10.6, 3.8, 2);
      ctx.fill();
      ctx.stroke();

      // Forward lantern-holding arm
      ctx.fillStyle = "#b78349";
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = 1.2;
      drawRoundedRectPath(ctx, 2.2 + stride * 1.4, -3.4, 8.2, 4.4, 2.2);
      ctx.fill();
      ctx.stroke();
      drawExplorerLantern(ctx, 12.6 + stride * 1.4, -0.4, lanternSway);

      // Profile head
      ctx.fillStyle = "#f2c6a0";
      ctx.strokeStyle = "#4a2e1d";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(1.2, -10.6, 6.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Side hair tuck
      ctx.fillStyle = "#3c281c";
      ctx.beginPath();
      ctx.arc(-1.8, -10.8, 4.2, Math.PI * 0.5, Math.PI * 1.5);
      ctx.fill();

      // Eye (with idle blink)
      ctx.fillStyle = "#1e1612";
      if (p.isBlinking) {
        ctx.fillRect(3.0, -10.7, 2.2, 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(4.2, -10.4, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hat angled slightly forward
      drawExplorerHat(ctx, -13.0 + hatLag * 0.4, 0.06 + bodyTilt * 0.7, "right");
      ctx.restore();
    }

    ctx.restore();
  }

  function renderDebugColliders() {
    ctx.save();
    ctx.lineWidth = 1.2;

    for (let i = 0; i < RUIN_COLLIDERS.length; i++) {
      const col = RUIN_COLLIDERS[i];
      if (col.category === "wall" || col.category === "monolith" || col.category === "vault") {
        ctx.strokeStyle = "rgba(248, 113, 113, 0.55)";
        ctx.fillStyle = "rgba(248, 113, 113, 0.08)";
      } else if (col.category === "pillar" || col.category === "drum") {
        ctx.strokeStyle = "rgba(251, 191, 36, 0.65)";
        ctx.fillStyle = "rgba(251, 191, 36, 0.1)";
      } else {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
      }

      if (col.shape === "rect") {
        ctx.fillRect(col.x, col.y, col.w, col.h);
        ctx.strokeRect(col.x + 0.5, col.y + 0.5, col.w - 1, col.h - 1);
      } else if (col.shape === "circle") {
        ctx.beginPath();
        ctx.arc(col.x, col.y, col.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (col.shape === "capsule") {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = col.r * 2;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.12)";
        ctx.beginPath();
        ctx.moveTo(col.ax, col.ay);
        ctx.lineTo(col.bx, col.by);
        ctx.stroke();

        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
        const ang = Math.atan2(col.by - col.ay, col.bx - col.ax);
        ctx.beginPath();
        ctx.arc(col.ax, col.ay, col.r, ang + Math.PI * 0.5, ang - Math.PI * 0.5);
        ctx.arc(col.bx, col.by, col.r, ang - Math.PI * 0.5, ang + Math.PI * 0.5);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Explorer foot collider circle (green clear, coral when contacting)
    const p = game.player;
    const isHit = p.contacts.length > 0;
    ctx.strokeStyle = isHit ? "rgba(251, 113, 133, 0.95)" : "rgba(74, 222, 128, 0.9)";
    ctx.fillStyle = isHit ? "rgba(251, 113, 133, 0.25)" : "rgba(74, 222, 128, 0.18)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y + CONFIG.PLAYER_FOOT_OFFSET_Y, CONFIG.PLAYER_COLLIDER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function renderDebugOverlay() {
    if (!game.debug) return;

    renderDebugColliders();

    const p = game.player;
    const axis = getMoveAxis();
    const speed = Math.hypot(p.vx, p.vy);
    const contactLabel = p.contacts.length > 0 ? p.contacts.join(", ") : "none";
    const lines = [
      `World: ${CONFIG.WIDTH}x${CONFIG.HEIGHT} @ ${game.dpr}x DPR`,
      `State: ${game.state}`,
      `FPS: ${Math.round(game.fps)}`,
      `Player: (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
      `Anim: ${p.animState} (${p.facing})`,
      `Input: (${axis.x.toFixed(2)}, ${axis.y.toFixed(2)})`,
      `Vel: (${p.vx.toFixed(1)}, ${p.vy.toFixed(1)}) | ${Math.round(speed)} px/s`,
      `Contacts: ${p.contacts.length} (${contactLabel})`,
      `Colliders: ${RUIN_COLLIDERS.length}`,
      `Spawn: (${RUIN.spawn.x}, ${RUIN.spawn.y})`,
      `Pointer: (${input.pointer.x.toFixed(0)}, ${input.pointer.y.toFixed(0)})`,
    ];

    ctx.save();
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    const lineHeight = 18;
    const boxWidth = 264;
    const boxHeight = lines.length * lineHeight + 16;
    const x = 14;
    const y = CONFIG.HEIGHT - boxHeight - 14;

    ctx.fillStyle = "rgba(7, 11, 17, 0.8)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.38)";
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, boxWidth, boxHeight);
    ctx.strokeRect(x + 0.5, y + 0.5, boxWidth - 1, boxHeight - 1);

    ctx.fillStyle = "#bae6fd";
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 10, y + 20 + idx * lineHeight);
    });
    ctx.restore();
  }

  function drawArtifactKey(c) {
    // Ornate golden key
    c.strokeStyle = "#fef3c7";
    c.fillStyle = "#fbbf24";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(-4.5, 0, 3.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.beginPath();
    c.moveTo(-0.5, 0);
    c.lineTo(8, 0);
    c.moveTo(4.5, 0);
    c.lineTo(4.5, 3.8);
    c.moveTo(7.5, 0);
    c.lineTo(7.5, 2.8);
    c.stroke();
  }

  function drawArtifactCrystal(c, r, g, b) {
    // Faceted crystal fragment
    c.fillStyle = `rgb(${r}, ${g}, ${b})`;
    c.strokeStyle = "#ecfeff";
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(0, -7.5);
    c.lineTo(5.2, 0);
    c.lineTo(0, 7.5);
    c.lineTo(-5.2, 0);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(0, -5);
    c.lineTo(2, -1);
    c.lineTo(0, 0.5);
    c.lineTo(-2, -1);
    c.closePath();
    c.fill();
  }

  function drawArtifactRelic(c, t) {
    // Mysterious arcane relic: rotating outer ring + glowing violet core
    c.save();
    c.rotate(t * 1.1);
    c.strokeStyle = "#e9d5ff";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(0, 0, 7, 0, Math.PI * 2);
    c.stroke();

    c.fillStyle = "#c084fc";
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      c.beginPath();
      c.arc(Math.cos(a) * 7, Math.sin(a) * 7, 1.7, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    c.fillStyle = "#f3e8ff";
    c.beginPath();
    c.arc(0, 0, 3.2, 0, Math.PI * 2);
    c.fill();
  }

  function renderArtifacts() {
    const t = game.ambientTime;

    game.artifacts.forEach((art, idx) => {
      if (art.collected) return;
      const bob = Math.sin(t * 2.8 + idx * 1.6) * 2.2;
      const [r, g, b] = art.color;

      ctx.save();
      ctx.translate(art.x, art.y + bob);

      // Soft pulsing aura
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.65)`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();

      if (art.kind === "key") {
        drawArtifactKey(ctx);
      } else if (art.kind === "relic") {
        drawArtifactRelic(ctx, t);
      } else {
        drawArtifactCrystal(ctx, r, g, b);
      }

      ctx.restore();
    });

    // Pickup burst sparkles
    game.pickupBursts.forEach((pt) => {
      const alpha = 1 - pt.life / pt.maxLife;
      const [r, g, b] = pt.color;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2 * alpha + 0.8, 0, Math.PI * 2);
      ctx.fill();
    });

    // Floating pickup score popups
    ctx.save();
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    game.floatingPopups.forEach((pop) => {
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      const [r, g, b] = pop.color;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      ctx.fillText(pop.text, pop.x, pop.y);
    });
    ctx.restore();
  }

  function drawClueSymbol(c, symbol, r) {
    c.beginPath();
    if (symbol === "compass") {
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.moveTo(0, -r * 1.25);
      c.lineTo(0, -r * 0.45);
      c.moveTo(0, r * 0.45);
      c.lineTo(0, r * 1.25);
      c.moveTo(-r * 1.25, 0);
      c.lineTo(-r * 0.45, 0);
      c.moveTo(r * 0.45, 0);
      c.lineTo(r * 1.25, 0);
    } else if (symbol === "monolith") {
      c.moveTo(-r * 0.6, r * 0.85);
      c.lineTo(-r * 0.6, -r * 0.45);
      c.lineTo(0, -r * 0.95);
      c.lineTo(r * 0.6, -r * 0.45);
      c.lineTo(r * 0.6, r * 0.85);
      c.closePath();
      c.moveTo(0, -r * 0.4);
      c.lineTo(0, r * 0.55);
      c.moveTo(-r * 0.32, r * 0.05);
      c.lineTo(r * 0.32, r * 0.05);
    } else if (symbol === "eye") {
      c.moveTo(-r * 1.05, 0);
      c.quadraticCurveTo(0, -r * 0.95, r * 1.05, 0);
      c.quadraticCurveTo(0, r * 0.95, -r * 1.05, 0);
      c.moveTo(r * 0.32, 0);
      c.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    } else if (symbol === "diamond") {
      c.moveTo(0, -r);
      c.lineTo(r * 0.88, 0);
      c.lineTo(0, r);
      c.lineTo(-r * 0.88, 0);
      c.closePath();
      c.moveTo(0, -r * 0.48);
      c.lineTo(r * 0.42, 0);
      c.lineTo(0, r * 0.48);
      c.lineTo(-r * 0.42, 0);
      c.closePath();
    } else if (symbol === "spiral") {
      for (let i = 0; i <= 26; i++) {
        const a = i * 0.42;
        const rr = (i / 26) * r;
        const sx = Math.cos(a) * rr;
        const sy = Math.sin(a) * rr;
        if (i === 0) c.moveTo(sx, sy);
        else c.lineTo(sx, sy);
      }
    } else {
      // key
      c.arc(-r * 0.42, 0, r * 0.42, 0, Math.PI * 2);
      c.moveTo(0, 0);
      c.lineTo(r * 1.02, 0);
      c.moveTo(r * 0.56, 0);
      c.lineTo(r * 0.56, r * 0.46);
      c.moveTo(r * 0.92, 0);
      c.lineTo(r * 0.92, r * 0.32);
    }
    c.stroke();
  }

  function renderClues() {
    const t = game.ambientTime;

    CLUES.forEach((clue, idx) => {
      const discovered = game.discoveredClues.has(clue.id);
      const isNearby = game.state === GAME_STATES.PLAYING && game.nearbyClueId === clue.id;
      const pulse = 0.68 + Math.sin(t * 2.2 + idx * 1.3) * 0.32;
      const radius = isNearby ? 20 : 15 + pulse * 1.5;

      ctx.save();
      ctx.translate(clue.x, clue.y);

      // Floor rune halo (warm amber when undiscovered/nearby, calm teal once logged)
      const rgb = isNearby || !discovered ? "251, 191, 36" : "94, 234, 212";
      const haloAlpha = isNearby ? 0.38 : discovered ? 0.14 : 0.22 * pulse;
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 1.7);
      glow.addColorStop(0, `rgba(${rgb}, ${haloAlpha})`);
      glow.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Etched stone plaque ring
      ctx.strokeStyle = isNearby
        ? "rgba(254, 240, 138, 0.95)"
        : discovered
        ? "rgba(94, 234, 212, 0.52)"
        : `rgba(251, 191, 36, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = isNearby ? 1.8 : 1.3;
      ctx.setLineDash(discovered ? [] : [4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner ancient geometric inscription symbol
      ctx.strokeStyle = isNearby
        ? "#fef08a"
        : discovered
        ? "rgba(153, 246, 228, 0.78)"
        : `rgba(253, 224, 71, ${0.65 + pulse * 0.28})`;
      ctx.lineWidth = 1.6;
      drawClueSymbol(ctx, clue.symbol, 7.5);

      ctx.restore();
    });
  }

  function renderCluePrompt() {
    if (game.state !== GAME_STATES.PLAYING || !game.nearbyClueId || game.activeClueId) return;
    const clue = findClueById(game.nearbyClueId);
    if (!clue) return;

    const discovered = game.discoveredClues.has(clue.id);
    const label = discovered ? "[E] Read Again" : "[E] Inspect";
    const bob = Math.sin(game.ambientTime * 4.2) * 2;
    const px = clue.x;
    const py = Math.max(54, clue.y - 34 + bob);

    ctx.save();
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    const textW = ctx.measureText(label).width;
    const boxW = textW + 16;
    const boxH = 22;

    ctx.fillStyle = "rgba(8, 13, 19, 0.88)";
    ctx.strokeStyle = discovered ? "rgba(94, 234, 212, 0.65)" : "rgba(251, 191, 36, 0.85)";
    ctx.lineWidth = 1.3;
    drawRoundedRectPath(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = discovered ? "#ccfbf1" : "#fef08a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px, py + 0.5);
    ctx.restore();
  }

  function renderAncientGates() {
    const t = game.ambientTime;
    game.gates.forEach((g) => {
      if (g.openProgress >= 1) return;
      const slide = g.openProgress * g.openProgress * (3 - 2 * g.openProgress);
      const [r, gr, b] = g.color;
      const ready = canUnlockGate(g);
      const pulse = 0.65 + Math.sin(t * 2.6) * 0.35;

      ctx.save();
      if (g.orientation === "horizontal") {
        const halfW = g.w / 2;
        const offset = slide * (halfW - 2);
        // Left & right sliding ancient iron-and-stone leaves
        ctx.fillStyle = "#2b3238";
        ctx.strokeStyle = ready ? `rgba(${r}, ${gr}, ${b}, 0.95)` : "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.6;
        ctx.fillRect(g.x - offset, g.y, halfW, g.h);
        ctx.strokeRect(g.x - offset + 0.5, g.y + 0.5, halfW - 1, g.h - 1);
        ctx.fillRect(g.x + halfW + offset, g.y, halfW, g.h);
        ctx.strokeRect(g.x + halfW + offset + 0.5, g.y + 0.5, halfW - 1, g.h - 1);
      } else {
        const halfH = g.h / 2;
        const offset = slide * (halfH - 2);
        ctx.fillStyle = "#2b3238";
        ctx.strokeStyle = ready ? `rgba(${r}, ${gr}, ${b}, 0.95)` : "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.6;
        ctx.fillRect(g.x, g.y - offset, g.w, halfH);
        ctx.strokeRect(g.x + 0.5, g.y - offset + 0.5, g.w - 1, halfH - 1);
        ctx.fillRect(g.x, g.y + halfH + offset, g.w, halfH);
        ctx.strokeRect(g.x + 0.5, g.y + halfH + offset + 0.5, g.w - 1, halfH - 1);
      }

      // Glowing lock emblem at center while locked
      if (!g.unlocked) {
        const cx = g.x + g.w / 2;
        const cy = g.y + g.h / 2;
        const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 16);
        glow.addColorStop(0, `rgba(${r}, ${gr}, ${b}, ${(ready ? 0.55 : 0.25) * pulse})`);
        glow.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = ready ? `rgb(${r}, ${gr}, ${b})` : "#64748b";
        ctx.beginPath();
        ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function renderGatePrompt() {
    if (game.state !== GAME_STATES.PLAYING || !game.nearbyGateId || game.activeClueId || game.nearbyClueId) {
      return;
    }
    const gate = game.gates.find((g) => g.id === game.nearbyGateId);
    if (!gate || gate.unlocked) return;

    const ready = canUnlockGate(gate);
    const label = ready ? `[E] Unlock ${gate.name}` : `Locked: ${gate.requirementLabel}`;
    const px = Math.max(120, Math.min(CONFIG.WIDTH - 120, gate.x + gate.w / 2));
    const py = Math.max(54, gate.y - 18 + Math.sin(game.ambientTime * 4) * 2);

    ctx.save();
    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    const textW = ctx.measureText(label).width;
    const boxW = textW + 16;
    const boxH = 22;

    ctx.fillStyle = "rgba(8, 13, 19, 0.9)";
    ctx.strokeStyle = ready ? "rgba(94, 234, 212, 0.9)" : "rgba(251, 113, 133, 0.78)";
    ctx.lineWidth = 1.3;
    drawRoundedRectPath(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ready ? "#ccfbf1" : "#fecdd3";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px, py + 0.5);
    ctx.restore();
  }

  function renderCipherTracker() {
    if (game.state !== GAME_STATES.PLAYING) return;
    const cipherClues = CLUES.filter((c) => c.cipherIndex).sort(
      (a, b) => a.cipherIndex - b.cipherIndex
    );
    const foundCount = cipherClues.filter((c) => game.discoveredClues.has(c.id)).length;
    if (foundCount === 0) return;

    const parts = cipherClues.map((c) =>
      game.discoveredClues.has(c.id) ? c.cipherLabel : "?"
    );
    const text = `ROUTE CIPHER:  ${parts.join("  →  ")}  (${foundCount}/4)`;

    ctx.save();
    ctx.font = "700 10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    const w = ctx.measureText(text).width + 20;
    const x = CONFIG.WIDTH / 2 - w / 2;
    const y = 44;

    ctx.fillStyle = "rgba(8, 13, 19, 0.8)";
    ctx.strokeStyle =
      foundCount === 4 ? "rgba(94, 234, 212, 0.82)" : "rgba(251, 191, 36, 0.48)";
    ctx.lineWidth = 1.2;
    drawRoundedRectPath(ctx, x, y, w, 22, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = foundCount === 4 ? "#99f6e4" : "#fde68a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, CONFIG.WIDTH / 2, y + 11.5);
    ctx.restore();
  }

  function renderSecretPathways() {
    const t = game.ambientTime;
    const pulse = 0.65 + Math.sin(t * 2.5) * 0.35;

    // Revealed glowing hidden pathway connecting the northern wing chambers (Echo Astrolabe)
    if (game.hiddenPathActive) {
      ctx.save();
      ctx.strokeStyle = `rgba(192, 132, 252, ${0.42 + 0.25 * pulse})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(150, 210);
      ctx.lineTo(480, 168);
      ctx.lineTo(806, 214);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Illuminated secret passage leading directly from the vault trail to the Exit Gate (Vault Signet)
    if (game.secretPassageOpen) {
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.48 + 0.28 * pulse})`;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(682, 468);
      ctx.quadraticCurveTo(640, 260, 480, 104);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function render() {
    // Blit pre-rendered ancient ruin architecture & stone textures
    ctx.drawImage(ruinCanvas, 0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Live environmental illumination underneath player
    renderChamberAtmosphere();
    renderBrazierLightPools();
    renderLevel2Environment();
    renderExplorerLanternGlow();
    renderSecretPathways();
    renderHazards();
    renderRoutePuzzle();
    renderExitGate();
    renderAncientGates();
    renderMovingMechanisms();
    renderClues();
    renderArtifacts();

    // Active explorer entity
    renderPlayer();

    // Foreground fire cores, moonlight shafts, floating motes, vignette
    renderBrazierFlames();
    renderMoonlightShaftsAndDust();

    renderCluePrompt();
    renderGatePrompt();
    renderCipherTracker();
    renderDebugOverlay();
  }

  // --- Main Game Loop ---

  function loop(now) {
    const rawDt = (now - game.lastFrameTime) / 1000;
    game.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), CONFIG.MAX_DT);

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

    // Keep subtle atmosphere breathing even on the title menu
    if (game.state !== GAME_STATES.PAUSED) {
      updateAtmosphere(dt);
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
      // Allow clicking directly on a nearby ancient inscription to inspect it
      if (game.state === GAME_STATES.PLAYING && game.nearbyClueId) {
        const clicked = findNearestClue(input.pointer.x, input.pointer.y, 28);
        if (clicked && clicked.id === game.nearbyClueId) {
          toggleInvestigateClue();
        }
      }
    });
    window.addEventListener("pointerup", () => {
      input.pointer.down = false;
    });

    ui.clueCloseBtn.addEventListener("click", () => {
      closeCluePanel();
      canvas.focus();
    });

    ui.inventoryBtn.addEventListener("click", () => {
      toggleInventory();
      if (!game.inventoryOpen) canvas.focus();
    });

    ui.inventoryCloseBtn.addEventListener("click", () => {
      setInventoryOpen(false);
      canvas.focus();
    });

    ui.tutorialDismissBtn.addEventListener("click", () => {
      game.tutorialDismissed = true;
      ui.tutorialBanner.hidden = true;
      canvas.focus();
    });

    ui.artifactsPill.addEventListener("click", () => {
      toggleInventory();
      if (!game.inventoryOpen) canvas.focus();
    });

    ui.startBtn.addEventListener("click", startGame);
    ui.resumeBtn.addEventListener("click", () => {
      setState(GAME_STATES.PLAYING);
      canvas.focus();
    });
    ui.pauseBtn.addEventListener("click", togglePause);
    ui.resetBtn.addEventListener("click", () => {
      if (game.level === 2) {
        startLevel2();
      } else {
        resetWorld();
        setState(GAME_STATES.PLAYING);
        canvas.focus();
      }
    });
    if (ui.pauseMenuBtn) {
      ui.pauseMenuBtn.addEventListener("click", () => {
        resetWorld();
        setState(GAME_STATES.MENU);
      });
    }
    if (ui.endMenuBtn) {
      ui.endMenuBtn.addEventListener("click", () => {
        resetWorld();
        setState(GAME_STATES.MENU);
      });
    }
    if (ui.nextLevelBtn) {
      ui.nextLevelBtn.addEventListener("click", startLevel2);
    }
    ui.playAgainBtn.addEventListener("click", () => {
      if (game.level === 2) {
        startLevel2();
      } else {
        resetWorld();
        setState(GAME_STATES.PLAYING);
        canvas.focus();
      }
    });
    ui.debugBtn.addEventListener("click", toggleDebug);
    if (ui.muteBtn) {
      ui.muteBtn.addEventListener("click", () => {
        toggleMute();
        canvas.focus();
      });
    }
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
