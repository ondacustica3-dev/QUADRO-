const SR = 44100;

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

function creaRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function omega(freq, sr) {
  const f = clamp(freq, 28, sr * 0.45);
  return (2 * Math.PI * f) / sr;
}

class Biquad {
  constructor() {
    this.b0 = 1;
    this.b1 = 0;
    this.b2 = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.x1 = 0;
    this.x2 = 0;
    this.y1 = 0;
    this.y2 = 0;
  }

  set(b0, b1, b2, a0, a1, a2) {
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  setLowpass(freq, q, sr = SR) {
    const w0 = omega(freq, sr);
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * clamp(q, 0.2, 12));
    const b0 = (1 - cos) / 2;
    const b1 = 1 - cos;
    const b2 = (1 - cos) / 2;
    this.set(b0, b1, b2, 1 + alpha, -2 * cos, 1 - alpha);
  }

  setHighpass(freq, q, sr = SR) {
    const w0 = omega(freq, sr);
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * clamp(q, 0.2, 12));
    const b0 = (1 + cos) / 2;
    const b1 = -(1 + cos);
    const b2 = (1 + cos) / 2;
    this.set(b0, b1, b2, 1 + alpha, -2 * cos, 1 - alpha);
  }

  setBandpass(freq, q, sr = SR) {
    const w0 = omega(freq, sr);
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * clamp(q, 0.2, 12));
    this.set(alpha, 0, -alpha, 1 + alpha, -2 * cos, 1 - alpha);
  }

  process(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function normalizza(L, R, picco) {
  let m = 0;
  for (let i = 0; i < L.length; i++) {
    const a = Math.abs(L[i]);
    const b = Math.abs(R[i]);
    if (a > m) m = a;
    if (b > m) m = b;
  }
  if (m < 1e-5) return;
  const g = picco / m;
  for (let i = 0; i < L.length; i++) {
    L[i] *= g;
    R[i] *= g;
  }
}

function limita(L, R, drive) {
  const d = drive || 1;
  for (let i = 0; i < L.length; i++) {
    L[i] = Math.tanh(L[i] * d);
    R[i] = Math.tanh(R[i] * d);
  }
}

module.exports = {
  SR,
  clamp,
  round3,
  creaRng,
  Biquad,
  normalizza,
  limita,
};
