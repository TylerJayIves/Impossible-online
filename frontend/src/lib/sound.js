import { session } from "./socket";

// Tiny synthesised sound effects: no audio files needed.
let ctx = null;
let muted = session.muted();

function audio() {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, { at = 0, dur = 0.15, type = "sine", vol = 0.12, slide = null } = {}) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export const sfx = {
  click: () => tone(660, { dur: 0.06, type: "triangle", vol: 0.08 }),
  lock: () => {
    tone(520, { dur: 0.08, type: "square", vol: 0.06 });
    tone(780, { at: 0.07, dur: 0.1, type: "square", vol: 0.06 });
  },
  tick: () => tone(1200, { dur: 0.04, type: "square", vol: 0.04 }),
  correct: () => [523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.22, type: "triangle", vol: 0.12 })),
  wrong: () => tone(300, { dur: 0.35, type: "sawtooth", vol: 0.07, slide: 180 }),
  impossible: () => {
    tone(140, { dur: 0.6, type: "sawtooth", vol: 0.14, slide: 70 });
    tone(147, { dur: 0.6, type: "square", vol: 0.08, slide: 72 });
  },
  cash: () => [988, 1319].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.18, type: "triangle", vol: 0.1 })),
  whoosh: () => tone(200, { dur: 0.4, type: "sine", vol: 0.08, slide: 900 }),
  sting: () => [392, 523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.3, type: "sawtooth", vol: 0.06 })),
  fanfare: () =>
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      tone(f, { at: i * 0.13, dur: i === 5 ? 0.7 : 0.18, type: "triangle", vol: 0.13 })
    ),
};

export function isMuted() {
  return muted;
}

export function setMuted(m) {
  muted = m;
  session.setMuted(m);
}
