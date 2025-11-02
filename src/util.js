export const TAU = Math.PI * 2;

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => a * (1 - t) + b * t;
export const rnd = (min, max) => Math.random() * (max - min) + min;
export const rndi = (min, max) => Math.floor(rnd(min, max + 1));
export const dist2 = (x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy;
};
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
export const angle = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);
export const fromAngle = (a, mag = 1) => ({ x: Math.cos(a) * mag, y: Math.sin(a) * mag });
export const len = (x, y) => Math.hypot(x, y);
export const norm = (x, y) => { const l = len(x, y) || 1; return { x: x / l, y: y / l }; };
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeInCubic = t => t * t * t;

export const withProb = (p) => Math.random() < p;
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export function drawNeonCircle(ctx, x, y, r, color, glow = 8) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.restore();
}

export function drawNeonPolygon(ctx, x, y, r, sides, rotation, color, glow = 8) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * TAU;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

export function seedRandom(seed) {
  // Mulberry32 PRNG
  let t = seed >>> 0;
  return function() {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

