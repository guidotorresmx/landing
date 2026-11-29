import anime from "animejs/lib/anime.es.js";
import { getGridSize, updateGrid } from "./utils/gridHandler";
import {
  initSounds,
  unlockAudio,
  setSoundEnabled,
  isSoundEnabled,
  playHoverNote,
  playWaveSound,
  playStartSound,
  playHitSound,
  playBonusSound,
  playHazardSound,
  playMissSound,
  playCountdownTick,
  playChainSound,
  playNovaSound,
  playFeverSound,
  playMemoryCue,
  playGameOverSound,
} from "./utils/soundHandler";

const gridProps = {
  msSpeed: 48,
  pxSize: 112,
  toggled: false,
};

initSounds();

const onFirstGesture = () => {
  unlockAudio();
  window.removeEventListener("pointerdown", onFirstGesture);
  window.removeEventListener("keydown", onFirstGesture);
};
window.addEventListener("pointerdown", onFirstGesture, { passive: true });
window.addEventListener("keydown", onFirstGesture, { passive: true });

// ============================================================================
// DOM References
// ============================================================================
const stageEl = document.getElementById("hero-stage");
const statusEl = document.getElementById("grid-status");
const hudEl = document.getElementById("game-hud");
const hudPrimaryLabel = document.getElementById("hud-primary-label");
const hudSecondaryLabel = document.getElementById("hud-secondary-label");
const hudScore = document.getElementById("hud-score");
const hudCombo = document.getElementById("hud-combo");
const hudTimeWrap = document.getElementById("hud-time-wrap");
const hudTime = document.getElementById("hud-time");
const hudBest = document.getElementById("hud-best");
const feverWrap = document.getElementById("fever-wrap");
const feverLabel = document.getElementById("fever-label");
const feverFill = document.getElementById("fever-fill");
const gameToggleBtn = document.getElementById("game-toggle");
const waveBtn = document.getElementById("trigger-wave");
const soundToggleBtn = document.getElementById("sound-toggle");
const modeRushBtn = document.getElementById("mode-rush");
const modeMemoryBtn = document.getElementById("mode-memory");
const heroDock = document.getElementById("hero-dock");
const heroDockClose = document.getElementById("hero-dock-close");
const heroDockReopen = document.getElementById("hero-dock-reopen");

// ============================================================================
// Game State (Rush Mode + Musical Memory Mode)
// ============================================================================
const BEST_RUSH_KEY = "guidotorres_tile_rush_best";
const BEST_MEM_KEY = "guidotorres_tile_mem_best";
const ROUND_SECONDS = 30;
const FEVER_TARGET = 8;
const FEVER_DURATION_MS = 6000;

const state = {
  mode: "rush", // "rush" | "memory"
  active: false,
  // Rush stats
  score: 0,
  combo: 1,
  maxCombo: 1,
  hits: 0,
  timeLeft: ROUND_SECONDS,
  feverCharge: 0,
  feverActive: false,
  feverTimeout: null,
  bestRush: Number(localStorage.getItem(BEST_RUSH_KEY) || 0),
  activeTiles: new Map(), // index -> { type, timeoutId, spawnedAt, lifetime, chainId, chainStep }
  activeChain: null, // { id, indices: [i1,i2,i3], nextStep: 1 }
  spawnTimer: null,
  countdownTimer: null,
  // Memory stats
  memRound: 0,
  memBest: Number(localStorage.getItem(BEST_MEM_KEY) || 0),
  memSeq: [],
  memInputIdx: 0,
  memShowing: false,
  memTimers: [],
};

const setStatus = (text) => {
  if (statusEl) statusEl.textContent = text;
};

const shakeStage = () => {
  if (!stageEl) return;
  stageEl.classList.remove("is-shake");
  void stageEl.offsetWidth;
  stageEl.classList.add("is-shake");
};

const showPop = (tile, label, modifier = "") => {
  if (!tile) return;
  const pop = document.createElement("span");
  pop.className = `tile-pop ${modifier}`;
  pop.textContent = label;
  tile.appendChild(pop);
  setTimeout(() => pop.remove(), 700);
};

const syncHud = () => {
  if (state.mode === "rush") {
    if (hudPrimaryLabel) hudPrimaryLabel.textContent = "Score";
    if (hudSecondaryLabel) hudSecondaryLabel.textContent = "Combo";
    if (hudScore) hudScore.textContent = String(state.score);
    if (hudCombo)
      hudCombo.textContent = state.feverActive
        ? `x${state.combo * 2}!`
        : `x${state.combo}`;
    if (hudTimeWrap) hudTimeWrap.hidden = false;
    if (hudTime) hudTime.textContent = `${state.timeLeft}s`;
    if (hudBest) hudBest.textContent = String(state.bestRush);
    if (feverWrap) {
      feverWrap.hidden = false;
      feverWrap.classList.toggle("is-active", state.feverActive);
    }
    if (feverLabel)
      feverLabel.textContent = state.feverActive ? "2× FEVER!" : "FEVER";
    if (feverFill) {
      const pct = state.feverActive
        ? 100
        : Math.min(100, Math.round((state.feverCharge / FEVER_TARGET) * 100));
      feverFill.style.width = `${pct}%`;
    }
  } else {
    if (hudPrimaryLabel) hudPrimaryLabel.textContent = "Round";
    if (hudSecondaryLabel) hudSecondaryLabel.textContent = "Step";
    if (hudScore) hudScore.textContent = String(state.memRound);
    if (hudCombo)
      hudCombo.textContent = `${state.memInputIdx}/${state.memSeq.length}`;
    if (hudTimeWrap) hudTimeWrap.hidden = true;
    if (hudBest) hudBest.textContent = String(state.memBest);
    if (feverWrap) feverWrap.hidden = true;
  }
};

// ============================================================================
// Grid Utilities & Effects
// ============================================================================
const getTileEl = (index) =>
  document.querySelector(`.tile[data-index="${index}"]`);

const clearActiveTile = (index) => {
  const entry = state.activeTiles.get(index);
  if (!entry) return;
  clearTimeout(entry.timeoutId);
  state.activeTiles.delete(index);
  const el = getTileEl(index);
  if (el) {
    el.classList.remove(
      "tile--target",
      "tile--bonus",
      "tile--hazard",
      "tile--nova",
      "tile--chain"
    );
    delete el.dataset.chainStep;
    el.querySelectorAll(".tile-timer").forEach((bar) => bar.remove());
  }
};

const clearAllActiveTiles = () => {
  Array.from(state.activeTiles.keys()).forEach(clearActiveTile);
  state.activeChain = null;
};

const clearMemoryTimers = () => {
  state.memTimers.forEach((id) => clearTimeout(id));
  state.memTimers = [];
  document
    .querySelectorAll(".tile--memory-lit, .tile--memory-ok")
    .forEach((el) => el.classList.remove("tile--memory-lit", "tile--memory-ok"));
};

const pulseLocalRipple = (index, columns, rows, radius = 2) => {
  const cx = index % columns;
  const cy = Math.floor(index / columns);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist === 0 || dist > radius) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && nx < columns && ny >= 0 && ny < rows) {
        const el = getTileEl(ny * columns + nx);
        if (el) {
          anime({
            targets: el,
            scale: [1, radius > 2 ? 0.55 : 0.74, 1],
            opacity: [0.94, radius > 2 ? 0.18 : 0.36, 0.94],
            duration: 360,
            delay: dist * 38,
            easing: "easeOutQuad",
          });
        }
      }
    }
  }
};

const triggerFullWave = (originIndex, reveal) => {
  const [columns, rows] = getGridSize(gridProps);
  gridProps.toggled = reveal;
  anime({
    targets: ".tile",
    opacity: reveal ? 0.14 : 0.94,
    scale: [
      { value: 0.22, easing: "easeOutSine", duration: 60 },
      { value: 1, easing: "easeInOutQuad", duration: 110 },
    ],
    delay: anime.stagger(gridProps.msSpeed, {
      grid: [columns, rows],
      from: Number(originIndex),
    }),
  });
};

const pickPlayableIndex = (excludeSet = new Set()) => {
  const [columns, rows] = getGridSize(gridProps);
  const minRow = rows > 4 ? 1 : 0;
  const dockVisible = heroDock && !heroDock.classList.contains("is-closed");
  const maxRow = rows > 4 && dockVisible ? rows - 2 : rows - 1;
  const safeMaxRow = Math.max(minRow, maxRow);

  for (let attempt = 0; attempt < 40; attempt++) {
    const r = minRow + Math.floor(Math.random() * (safeMaxRow - minRow + 1));
    const c = Math.floor(Math.random() * columns);
    const idx = r * columns + c;
    if (!state.activeTiles.has(idx) && !excludeSet.has(idx)) return idx;
  }
  return null;
};

// ============================================================================
// Fever / Overdrive Mode
// ============================================================================
const endFever = () => {
  state.feverActive = false;
  state.feverCharge = 0;
  clearTimeout(state.feverTimeout);
  if (stageEl) stageEl.classList.remove("is-fever");
  syncHud();
};

const startFever = () => {
  state.feverActive = true;
  state.feverCharge = FEVER_TARGET;
  if (stageEl) stageEl.classList.add("is-fever");
  shakeStage();
  playFeverSound();
  setStatus("🔥 FEVER MODE! 2× Points for 6 seconds!");
  syncHud();

  clearTimeout(state.feverTimeout);
  state.feverTimeout = setTimeout(() => {
    endFever();
    if (state.active && state.mode === "rush") {
      setStatus("Hit glowing tiles · Chain 1→2→3 · Detonate ✦ Nova!");
    }
  }, FEVER_DURATION_MS);
};

// ============================================================================
// Rush Mode Spawning (Energy, Gold ★, Nova ✦, 1→2→3 Chain, Hazard ×)
// ============================================================================
const attachTimerBar = (el, lifetime) => {
  const bar = document.createElement("span");
  bar.className = "tile-timer";
  bar.style.setProperty("--life", `${lifetime}ms`);
  el.appendChild(bar);
};

const spawnChain = () => {
  if (state.activeChain) return false;
  const picked = [];
  const used = new Set();
  for (let s = 0; s < 3; s++) {
    const idx = pickPlayableIndex(used);
    if (idx === null) return false;
    used.add(idx);
    picked.push(idx);
  }

  const chainId = Date.now();
  const lifetime = 4400;
  state.activeChain = { id: chainId, indices: picked, nextStep: 1 };

  picked.forEach((idx, i) => {
    const step = i + 1;
    const el = getTileEl(idx);
    if (!el) return;
    el.classList.add("tile--chain");
    el.dataset.chainStep = String(step);
    attachTimerBar(el, lifetime);
    anime({
      targets: el,
      scale: [0.45, 1],
      duration: 200,
      delay: i * 65,
      easing: "easeOutBack",
    });

    const timeoutId = setTimeout(() => {
      clearActiveTile(idx);
      if (state.activeChain && state.activeChain.id === chainId) {
        state.activeChain.indices.forEach(clearActiveTile);
        state.activeChain = null;
      }
    }, lifetime);

    state.activeTiles.set(idx, {
      type: "chain",
      timeoutId,
      spawnedAt: performance.now(),
      lifetime,
      chainId,
      chainStep: step,
    });
  });

  return true;
};

const spawnRushTile = () => {
  if (!state.active || state.mode !== "rush") return;

  const maxSimultaneous = state.feverActive
    ? 6
    : Math.min(5, 2 + Math.floor(state.score / 240));
  if (state.activeTiles.size >= maxSimultaneous) return;

  // Occasionally spawn a 1→2→3 numbered chain for big combo rewards
  if (!state.activeChain && state.hits >= 4 && Math.random() < 0.14) {
    if (spawnChain()) return;
  }

  const idx = pickPlayableIndex();
  if (idx === null) return;
  const el = getTileEl(idx);
  if (!el) return;

  const roll = Math.random();
  let type = "target";
  let lifetime = Math.max(1350, 2400 - state.hits * 14);

  if (roll < 0.09 && state.hits >= 2) {
    type = "nova";
    lifetime = 2100;
  } else if (roll < 0.2) {
    type = "bonus";
    lifetime = Math.max(1250, 1950 - state.hits * 10);
  } else if (roll > 0.87 && state.hits >= 4 && !state.feverActive) {
    type = "hazard";
    lifetime = 1850;
  }

  el.classList.add(`tile--${type}`);
  if (type !== "hazard") {
    attachTimerBar(el, lifetime);
  }
  anime({
    targets: el,
    scale: [0.5, 1],
    duration: 180,
    easing: "easeOutBack",
  });

  const timeoutId = setTimeout(() => {
    const expired = state.activeTiles.get(idx);
    if (!expired) return;
    clearActiveTile(idx);
    if (expired.type === "target" && state.active && !state.feverActive) {
      state.combo = 1;
      state.feverCharge = Math.max(0, state.feverCharge - 2);
      syncHud();
    }
  }, lifetime);

  state.activeTiles.set(idx, {
    type,
    timeoutId,
    spawnedAt: performance.now(),
    lifetime,
  });
};

const scheduleNextSpawn = () => {
  if (!state.active || state.mode !== "rush") return;
  const baseInterval = state.feverActive
    ? 380
    : Math.max(440, 840 - state.hits * 8);
  state.spawnTimer = setTimeout(() => {
    spawnRushTile();
    scheduleNextSpawn();
  }, baseInterval);
};

// ============================================================================
// Memory Mode (Musical Simon Grid)
// ============================================================================
const playMemoryRound = () => {
  state.memRound += 1;
  state.memInputIdx = 0;
  state.memShowing = true;

  const [columns, rows] = getGridSize(gridProps);
  const minR = rows > 4 ? 1 : 0;
  const maxR = rows > 4 ? rows - 2 : rows - 1;
  const minC = columns > 5 ? 1 : 0;
  const maxC = columns > 5 ? columns - 2 : columns - 1;

  const r = minR + Math.floor(Math.random() * Math.max(1, maxR - minR + 1));
  const c = minC + Math.floor(Math.random() * Math.max(1, maxC - minC + 1));
  state.memSeq.push(r * columns + c);
  syncHud();
  setStatus(`Round ${state.memRound} — Watch & listen closely...`);

  const stepDelay = Math.max(420, 620 - state.memRound * 18);
  state.memSeq.forEach((tileIdx, step) => {
    const t1 = setTimeout(() => {
      const el = getTileEl(tileIdx);
      if (el) {
        el.classList.add("tile--memory-lit");
        playMemoryCue(step);
        const t2 = setTimeout(() => {
          el.classList.remove("tile--memory-lit");
        }, Math.floor(stepDelay * 0.65));
        state.memTimers.push(t2);
      }
    }, 520 + step * stepDelay);
    state.memTimers.push(t1);
  });

  const tDone = setTimeout(() => {
    state.memShowing = false;
    setStatus(`Your turn! Repeat ${state.memSeq.length} tiles in order`);
  }, 560 + state.memSeq.length * stepDelay);
  state.memTimers.push(tDone);
};

// ============================================================================
// Start / Stop Lifecycle
// ============================================================================
const getRank = (score) => {
  if (score >= 1600) return "S";
  if (score >= 950) return "A";
  if (score >= 450) return "B";
  return "C";
};

const stopGame = (completed = false) => {
  state.active = false;
  clearTimeout(state.spawnTimer);
  clearInterval(state.countdownTimer);
  clearAllActiveTiles();
  clearMemoryTimers();
  endFever();

  if (state.mode === "rush") {
    const isNewBest = completed && state.score > state.bestRush && state.score > 0;
    if (state.score > state.bestRush) {
      state.bestRush = state.score;
      localStorage.setItem(BEST_RUSH_KEY, String(state.bestRush));
    }
    syncHud();
    if (gameToggleBtn) gameToggleBtn.textContent = completed ? "Play Again" : "Play";

    if (completed) {
      const [columns, rows] = getGridSize(gridProps);
      triggerFullWave(Math.floor((columns * rows) / 2), true);
      playGameOverSound(isNewBest);
      const rank = getRank(state.score);
      setStatus(
        isNewBest
          ? `Rank ${rank} · NEW BEST ${state.score}! (Max x${state.maxCombo})`
          : `Rank ${rank} · Score ${state.score} · Max x${state.maxCombo} · Best ${state.bestRush}`
      );
    } else {
      setStatus("Hit Play (or Space) — Chains, Nova bombs & Fever mode!");
    }
  } else {
    const reached = Math.max(0, state.memRound - 1);
    const isNewBest = completed && reached > state.memBest && reached > 0;
    if (reached > state.memBest) {
      state.memBest = reached;
      localStorage.setItem(BEST_MEM_KEY, String(state.memBest));
    }
    syncHud();
    if (gameToggleBtn) gameToggleBtn.textContent = completed ? "Play Again" : "Play";

    if (completed) {
      playGameOverSound(isNewBest);
      setStatus(
        isNewBest
          ? `New Memory Best: ${reached} rounds!`
          : `Memory complete — Cleared ${reached} rounds · Best ${state.memBest}`
      );
    } else {
      setStatus("Memory mode — Watch the musical tile pattern, then repeat it");
    }
  }
};

const startGame = () => {
  clearTimeout(state.spawnTimer);
  clearInterval(state.countdownTimer);
  clearAllActiveTiles();
  clearMemoryTimers();
  endFever();

  state.active = true;
  gridProps.toggled = false;
  if (hudEl) hudEl.hidden = false;
  if (gameToggleBtn) gameToggleBtn.textContent = "Stop";

  anime({
    targets: ".tile",
    opacity: 0.94,
    scale: 1,
    duration: 240,
    easing: "easeOutQuad",
  });

  playStartSound();

  if (state.mode === "rush") {
    state.score = 0;
    state.combo = 1;
    state.maxCombo = 1;
    state.hits = 0;
    state.timeLeft = ROUND_SECONDS;
    state.feverCharge = 0;
    syncHud();
    setStatus("Hit glowing tiles · Chain 1→2→3 · Detonate ✦ Nova · Grab ★ +3s!");

    setTimeout(() => {
      spawnRushTile();
      spawnRushTile();
      scheduleNextSpawn();
    }, 200);

    state.countdownTimer = setInterval(() => {
      if (!state.active) return;
      state.timeLeft -= 1;
      syncHud();
      if (state.timeLeft > 0 && state.timeLeft <= 5) {
        playCountdownTick(state.timeLeft);
      }
      if (state.timeLeft <= 0) {
        stopGame(true);
      }
    }, 1000);
  } else {
    state.memRound = 0;
    state.memSeq = [];
    state.memInputIdx = 0;
    syncHud();
    playMemoryRound();
  }
};

// ============================================================================
// Tile Interaction Handler
// ============================================================================
const addScoreAndCombo = (basePts, addFever = 1) => {
  const mult = state.feverActive ? state.combo * 2 : state.combo;
  const earned = basePts * mult;
  state.score += earned;
  state.hits += 1;
  state.combo = Math.min(8, state.combo + 1);
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;

  if (!state.feverActive) {
    state.feverCharge = Math.min(FEVER_TARGET, state.feverCharge + addFever);
    if (state.feverCharge >= FEVER_TARGET) {
      startFever();
    }
  }

  if (state.score > state.bestRush) {
    state.bestRush = state.score;
    localStorage.setItem(BEST_RUSH_KEY, String(state.bestRush));
  }
  syncHud();
  return earned;
};

const handleTileInteract = (index) => {
  const [columns, rows] = getGridSize(gridProps);

  // Idle mode -> musical gradient ripple toy
  if (!state.active) {
    const nextReveal = !gridProps.toggled;
    triggerFullWave(index, nextReveal);
    playWaveSound(nextReveal);
    setStatus(
      nextReveal
        ? "Gradient revealed — tap to restore, or hit Play!"
        : "Hit Play (or Space) — Chains, Nova bombs & Fever mode!"
    );
    return;
  }

  const tile = getTileEl(index);

  // Memory mode input handling
  if (state.mode === "memory") {
    if (state.memShowing) return;
    const expected = state.memSeq[state.memInputIdx];
    if (index === expected) {
      playMemoryCue(state.memInputIdx);
      state.memInputIdx += 1;
      syncHud();
      if (tile) {
        tile.classList.add("tile--memory-ok");
        setTimeout(() => tile.classList.remove("tile--memory-ok"), 280);
      }
      pulseLocalRipple(index, columns, rows, 1);

      if (state.memInputIdx >= state.memSeq.length) {
        state.memShowing = true;
        playBonusSound();
        setStatus(`Nice! Round ${state.memRound} cleared!`);
        const nextT = setTimeout(() => {
          if (state.active) playMemoryRound();
        }, 720);
        state.memTimers.push(nextT);
      }
    } else {
      shakeStage();
      playHazardSound();
      if (tile) {
        tile.classList.add("tile--miss");
        showPop(tile, "Wrong!", "tile-pop--hazard");
        setTimeout(() => tile.classList.remove("tile--miss"), 320);
      }
      stopGame(true);
    }
    return;
  }

  // Rush mode input handling
  const active = state.activeTiles.get(index);
  if (!active) {
    if (state.combo > 1 && !state.feverActive) {
      state.combo = 1;
      state.feverCharge = Math.max(0, state.feverCharge - 1);
      syncHud();
    }
    if (tile) {
      tile.classList.add("tile--miss");
      setTimeout(() => tile.classList.remove("tile--miss"), 180);
    }
    playMissSound();
    return;
  }

  // Handle ordered 1→2→3 Chain tiles
  if (active.type === "chain") {
    if (state.activeChain && active.chainStep === state.activeChain.nextStep) {
      clearActiveTile(index);
      const step = active.chainStep;
      playChainSound(step);
      state.activeChain.nextStep += 1;

      if (step === 3) {
        const earned = addScoreAndCombo(100, 3);
        state.activeChain = null;
        showPop(tile, `CHAIN! +${earned}`, "tile-pop--chain");
        pulseLocalRipple(index, columns, rows, 3);
      } else {
        const earned = addScoreAndCombo(20, 1);
        showPop(tile, `#${step} +${earned}`, "tile-pop--chain");
        pulseLocalRipple(index, columns, rows, 1);
      }
    } else {
      // Out-of-order tap breaks the chain
      playMissSound();
      if (tile) {
        tile.classList.add("tile--miss");
        showPop(tile, `Tap #${state.activeChain ? state.activeChain.nextStep : 1}!`, "tile-pop--hazard");
        setTimeout(() => tile.classList.remove("tile--miss"), 220);
      }
    }
    return;
  }

  clearActiveTile(index);

  // Hazard tile
  if (active.type === "hazard") {
    state.score = Math.max(0, state.score - 15);
    state.combo = 1;
    state.feverCharge = 0;
    syncHud();
    shakeStage();
    playHazardSound();
    if (tile) {
      tile.classList.add("tile--miss");
      showPop(tile, "-15", "tile-pop--hazard");
      setTimeout(() => tile.classList.remove("tile--miss"), 260);
    }
    return;
  }

  // Nova shockwave bomb -> clears EVERY active tile on the board for huge bonus!
  if (active.type === "nova") {
    let swept = 0;
    Array.from(state.activeTiles.entries()).forEach(([otherIdx, other]) => {
      const otherEl = getTileEl(otherIdx);
      clearActiveTile(otherIdx);
      swept += 1;
      if (otherEl) {
        otherEl.classList.add("tile--hit");
        showPop(otherEl, other.type === "hazard" ? "ZAP!" : "+30", "tile-pop--nova");
        setTimeout(() => otherEl.classList.remove("tile--hit"), 240);
      }
    });
    const earned = addScoreAndCombo(40 + swept * 25, 3);
    shakeStage();
    playNovaSound();
    if (tile) {
      tile.classList.add("tile--hit");
      showPop(tile, `NOVA! +${earned}`, "tile-pop--nova");
      setTimeout(() => tile.classList.remove("tile--hit"), 260);
    }
    pulseLocalRipple(index, columns, rows, 4);
    setTimeout(() => spawnRushTile(), 180);
    return;
  }

  // Check for last-moment "Clutch" bonus (last 25% of tile lifetime)
  const age = performance.now() - active.spawnedAt;
  const isClutch = age > active.lifetime * 0.72;
  const basePts = active.type === "bonus" ? 50 : isClutch ? 20 : 10;
  const earned = addScoreAndCombo(basePts, active.type === "bonus" ? 2 : 1);

  if (active.type === "bonus") {
    state.timeLeft = Math.min(45, state.timeLeft + 3);
    syncHud();
    playBonusSound();
  } else {
    playHitSound(state.combo);
  }

  if (tile) {
    tile.classList.add("tile--hit");
    const label =
      active.type === "bonus"
        ? `+${earned} · +3s`
        : isClutch
          ? `CLUTCH +${earned}`
          : `+${earned}`;
    showPop(
      tile,
      label,
      active.type === "bonus" || isClutch ? "tile-pop--bonus" : ""
    );
    setTimeout(() => tile.classList.remove("tile--hit"), 200);
  }

  pulseLocalRipple(index, columns, rows, state.feverActive ? 3 : 2);

  if (state.activeTiles.size === 0) {
    spawnRushTile();
  }
};

// ============================================================================
// Hover Notes & Mode Switching
// ============================================================================
const attachHoverNotes = () => {
  const tilesEl = document.getElementById("tiles");
  if (!tilesEl) return;
  tilesEl.onmouseover = (e) => {
    if (state.active) return;
    const tile = e.target.closest(".tile");
    if (tile && tile.dataset.index !== undefined) {
      playHoverNote(Number(tile.dataset.index));
    }
  };
};

const switchMode = (newMode) => {
  if (state.active) stopGame(false);
  state.mode = newMode;
  if (modeRushBtn) modeRushBtn.classList.toggle("is-active", newMode === "rush");
  if (modeMemoryBtn)
    modeMemoryBtn.classList.toggle("is-active", newMode === "memory");
  syncHud();
  setStatus(
    newMode === "rush"
      ? "Hit Play (or Space) — Chains, Nova bombs & Fever mode!"
      : "Memory mode — Watch the musical tile pattern, then repeat it"
  );
};

// ============================================================================
// Init & Controls
// ============================================================================
const handleOnLoad = () => {
  const [columns, rows] = getGridSize(gridProps);
  anime({
    targets: ".tile",
    scale: [
      { value: 0.18, easing: "easeOutSine", duration: 55 },
      { value: 1, easing: "easeInOutQuad", duration: 95 },
    ],
    delay: anime.stagger(gridProps.msSpeed, {
      grid: [columns, rows],
      from: "center",
    }),
  });
};

updateGrid(gridProps, handleTileInteract);
attachHoverNotes();
syncHud();

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (state.active) stopGame(false);
    updateGrid(gridProps, handleTileInteract);
    attachHoverNotes();
  }, 150);
});

window.addEventListener("load", handleOnLoad);

if (modeRushBtn)
  modeRushBtn.addEventListener("click", () => switchMode("rush"));
if (modeMemoryBtn)
  modeMemoryBtn.addEventListener("click", () => switchMode("memory"));

if (gameToggleBtn) {
  gameToggleBtn.addEventListener("click", () => {
    if (state.active) {
      stopGame(false);
    } else {
      startGame();
    }
  });
}

if (waveBtn) {
  waveBtn.addEventListener("click", () => {
    if (state.active) stopGame(false);
    const [columns, rows] = getGridSize(gridProps);
    handleTileInteract(Math.floor((columns * rows) / 2));
  });
}

if (soundToggleBtn) {
  soundToggleBtn.addEventListener("click", () => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    soundToggleBtn.textContent = next ? "🔊" : "🔇";
    soundToggleBtn.title = next ? "Sound on" : "Sound muted";
  });
}

if (heroDock && heroDockClose && heroDockReopen) {
  heroDockClose.addEventListener("click", () => {
    heroDock.classList.add("is-closed");
    heroDockReopen.hidden = false;
  });
  heroDockReopen.addEventListener("click", () => {
    heroDock.classList.remove("is-closed");
    heroDockReopen.hidden = true;
  });
}

document.addEventListener("keydown", (event) => {
  if (event.code === "Space" && event.target === document.body) {
    event.preventDefault();
    if (!state.active) startGame();
  }
});
