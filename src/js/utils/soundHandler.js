// ============================================================================
// Warm Kalimba / Rhodes & Ambient Chime Sound Engine (Web Audio API)
// Scale: D Major 9 Pentatonic — every note harmonizes softly together.
// ============================================================================

const SCALE = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
];

let audioCtx = null;
let masterGain = null;
let dryBus = null;
let reverbSend = null;
let enabled = true;
let lastHoverTs = 0;

function ensureAudioGraph() {
  if (!enabled) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();

      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.65;
      masterGain.connect(audioCtx.destination);

      // Warm low-pass master bus keeps every tone silky and non-fatiguing
      dryBus = audioCtx.createBiquadFilter();
      dryBus.type = "lowpass";
      dryBus.frequency.value = 2600;
      dryBus.Q.value = 0.5;
      dryBus.connect(masterGain);

      // Gentle ambient delay/reverb tail (filtered warm echo)
      reverbSend = audioCtx.createGain();
      reverbSend.gain.value = 0.28;

      const delayA = audioCtx.createDelay(1.0);
      delayA.delayTime.value = 0.24;
      const delayB = audioCtx.createDelay(1.0);
      delayB.delayTime.value = 0.37;

      const feedbackA = audioCtx.createGain();
      feedbackA.gain.value = 0.32;
      const feedbackB = audioCtx.createGain();
      feedbackB.gain.value = 0.28;

      const wetFilter = audioCtx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 1450;

      reverbSend.connect(delayA);
      reverbSend.connect(delayB);

      delayA.connect(wetFilter);
      delayB.connect(wetFilter);

      delayA.connect(feedbackA);
      feedbackA.connect(delayB);
      delayB.connect(feedbackB);
      feedbackB.connect(delayA);

      wetFilter.connect(masterGain);
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  } catch (_) {
    return null;
  }
}

/**
 * Plays a warm kalimba / electric-piano bell note (pure sine + subtle octave overtone)
 */
function playWarmTone({
  freq,
  duration = 0.85,
  gain = 0.16,
  delay = 0,
  overtone = 0.14,
  attack = 0.018,
  sendToReverb = true,
}) {
  const ctx = ensureAudioGraph();
  if (!ctx) return;

  const start = ctx.currentTime + delay;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  // Fundamental sine
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.setValueAtTime(freq, start);
  osc1.connect(env);

  // Subtle warm 2nd harmonic that fades twice as fast (Rhodes / kalimba warmth)
  let osc2 = null;
  if (overtone > 0) {
    const ovGain = ctx.createGain();
    ovGain.gain.setValueAtTime(overtone, start);
    ovGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.45);
    osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, start);
    osc2.connect(ovGain);
    ovGain.connect(env);
  }

  env.connect(dryBus);
  if (sendToReverb && reverbSend) {
    env.connect(reverbSend);
  }

  osc1.start(start);
  osc1.stop(start + duration + 0.05);
  if (osc2) {
    osc2.start(start);
    osc2.stop(start + duration * 0.5 + 0.05);
  }
}

/**
 * Plays a soft muted wooden marimba knock (non-jarring miss / tick cue)
 */
function playSoftWood({ freq = 196, duration = 0.14, gain = 0.12, delay = 0 }) {
  const ctx = ensureAudioGraph();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + duration);

  filter.type = "lowpass";
  filter.frequency.value = 520;

  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(filter);
  filter.connect(env);
  env.connect(masterGain);

  osc.start(start);
  osc.stop(start + duration + 0.03);
}

export function initSounds() {
  // Audio graph initializes lazily on first user gesture
}

export function unlockAudio() {
  ensureAudioGraph();
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(enabled ? 0.65 : 0.0001, audioCtx.currentTime, 0.04);
  }
  if (enabled) {
    unlockAudio();
    playWarmTone({ freq: 587.33, duration: 0.45, gain: 0.12 });
  }
}

export function isSoundEnabled() {
  return enabled;
}

export function playHoverNote(tileIndex) {
  if (!enabled) return;
  const now = performance.now();
  if (now - lastHoverTs < 135) return;
  lastHoverTs = now;
  const freq = SCALE[tileIndex % SCALE.length];
  playWarmTone({
    freq,
    duration: 0.45,
    gain: 0.045,
    overtone: 0.08,
    attack: 0.025,
  });
}

export function playWaveSound(reveal) {
  if (!enabled) return;
  unlockAudio();
  const notes = reveal
    ? [293.66, 369.99, 440.0, 587.33] // D4 F#4 A4 D5
    : [587.33, 440.0, 369.99, 293.66];
  notes.forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.1,
      gain: 0.1,
      delay: i * 0.075,
      attack: 0.03,
    });
  });
}

export function playStartSound() {
  if (!enabled) return;
  unlockAudio();
  [293.66, 440.0, 587.33, 739.99].forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.0,
      gain: 0.11,
      delay: i * 0.085,
      attack: 0.024,
    });
  });
}

export function playHitSound(combo) {
  if (!enabled) return;
  const idx = Math.min(Math.max(0, combo - 1), SCALE.length - 1);
  playWarmTone({
    freq: SCALE[idx],
    duration: 0.72,
    gain: 0.17,
    overtone: 0.16,
    attack: 0.015,
  });
}

export function playBonusSound() {
  if (!enabled) return;
  // Dreamy harp shimmer
  [440.0, 587.33, 739.99, 880.0].forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.15,
      gain: 0.12,
      delay: i * 0.065,
      overtone: 0.2,
      attack: 0.02,
    });
  });
}

export function playChainSound(step) {
  if (!enabled) return;
  const chainNotes = [493.88, 659.25, 880.0];
  playWarmTone({
    freq: chainNotes[Math.min(step - 1, chainNotes.length - 1)],
    duration: step === 3 ? 1.3 : 0.75,
    gain: 0.16,
    overtone: 0.18,
  });
  if (step === 3) {
    playWarmTone({
      freq: 587.33,
      duration: 1.25,
      gain: 0.11,
      delay: 0.06,
    });
  }
}

export function playNovaSound() {
  if (!enabled) return;
  // Singing-bowl bloom chord (warm low root + shimmering upper fifth/ninth)
  [146.83, 220.0, 369.99, 587.33, 659.25].forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.65,
      gain: i === 0 ? 0.16 : 0.095,
      delay: i * 0.045,
      attack: 0.045,
      overtone: 0.12,
    });
  });
}

export function playFeverSound() {
  if (!enabled) return;
  // Lush ambient Dmaj9 swell
  [220.0, 293.66, 369.99, 554.37, 659.25].forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.8,
      gain: 0.09,
      delay: i * 0.06,
      attack: 0.09,
      overtone: 0.1,
    });
  });
}

export function playHazardSound() {
  if (!enabled) return;
  // Gentle low cello-like drop — clear cue without harsh buzzing
  playSoftWood({ freq: 164.81, duration: 0.22, gain: 0.16, delay: 0 });
  playSoftWood({ freq: 130.81, duration: 0.28, gain: 0.14, delay: 0.09 });
}

export function playMissSound() {
  if (!enabled) return;
  playSoftWood({ freq: 185, duration: 0.12, gain: 0.1 });
}

export function playCountdownTick(secondsLeft) {
  if (!enabled) return;
  const freq = 392 + (5 - secondsLeft) * 24;
  playSoftWood({ freq, duration: 0.09, gain: 0.08 });
}

export function playMemoryCue(stepIndex) {
  if (!enabled) return;
  const freq = SCALE[stepIndex % SCALE.length];
  playWarmTone({
    freq,
    duration: 0.85,
    gain: 0.17,
    overtone: 0.15,
    attack: 0.018,
  });
}

export function playGameOverSound(isNewBest) {
  if (!enabled) return;
  const chord = isNewBest
    ? [293.66, 369.99, 440.0, 554.37, 659.25, 880.0]
    : [293.66, 369.99, 440.0, 587.33];
  chord.forEach((freq, i) => {
    playWarmTone({
      freq,
      duration: 1.75,
      gain: 0.1,
      delay: i * 0.08,
      attack: 0.04,
      overtone: 0.12,
    });
  });
}

export default { initSounds };
