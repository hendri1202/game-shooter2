let ctx = null;
let master = null;
let enabled = true;

function ensure() {
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    try { ctx = new Ctor(); } catch { ctx = null; }
    if (ctx) {
      master = ctx.createGain();
      master.gain.value = 0.2;
      master.connect(ctx.destination);
    }
  }
}

export function setAudioEnabled(on) {
  enabled = !!on;
  if (enabled) ensure();
  if (master) master.gain.value = enabled ? 0.2 : 0.0;
}

export function resume() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function blip({ freq = 440, type = 'sine', dur = 0.08, gain = 0.4, attack = 0.005, decay = 0.05, slide = 0 }) {
  if (!enabled) return;
  ensure(); if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ctx.currentTime + dur);
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + attack + decay + dur);
  o.connect(g); g.connect(master);
  o.start();
  o.stop(ctx.currentTime + dur + decay + 0.02);
}

export const SFX = {
  shoot() { blip({ freq: 620, type: 'square', dur: 0.06, gain: 0.35, slide: -180 }); },
  explode() { blip({ freq: 120, type: 'triangle', dur: 0.24, gain: 0.5, slide: -80 }); },
  hit() { blip({ freq: 340, type: 'sawtooth', dur: 0.05, gain: 0.35 }); },
  power() { blip({ freq: 880, type: 'sine', dur: 0.12, gain: 0.35 }); },
  start() { blip({ freq: 520, type: 'triangle', dur: 0.18, gain: 0.4, slide: 120 }); }
};

