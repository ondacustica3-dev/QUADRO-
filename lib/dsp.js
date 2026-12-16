const SR = 44100;

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

function creaRng(seed) {
  let a = seed >>> 0;
  function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  rng.seme = () => a >>> 0;
  return rng;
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

const COMB_L = [1116, 1188, 1277, 1356];
const COMB_R = [1139, 1211, 1300, 1379];
const AP_L = [225, 341];
const AP_R = [241, 357];
const MEM_SPAZIO = 2048;
const TAP_L = [347, 613, 919, 1361];
const TAP_R = [421, 701, 1051, 1489];
const TAP_G = [0.36, 0.24, 0.16, 0.1];

class Pettine {
  constructor(delay, feedback, damp) {
    this.buf = new Float32Array(delay);
    this.i = 0;
    this.fb = feedback;
    this.d1 = damp;
    this.d2 = 1 - damp;
    this.filtro = 0;
  }

  process(x) {
    const y = this.buf[this.i];
    this.filtro = y * this.d2 + this.filtro * this.d1;
    if (this.filtro < 1e-12 && this.filtro > -1e-12) this.filtro = 0;
    let store = x + this.filtro * this.fb;
    if (store > 4) store = 4;
    else if (store < -4) store = -4;
    this.buf[this.i] = store;
    this.i += 1;
    if (this.i >= this.buf.length) this.i = 0;
    return y;
  }
}

class PassaTutto {
  constructor(delay, feedback) {
    this.buf = new Float32Array(delay);
    this.i = 0;
    this.fb = feedback;
  }

  process(x) {
    const d = this.buf[this.i];
    const y = -x + d;
    let store = x + d * this.fb;
    if (store > 4) store = 4;
    else if (store < -4) store = -4;
    this.buf[this.i] = store;
    this.i += 1;
    if (this.i >= this.buf.length) this.i = 0;
    return y;
  }
}

// Stanza corta: prime riflessioni e una coda filtrata. `apertura` tiene
// l'attacco asciutto; `taglio` toglie il sub dalla mandata.
function applicaSpazio(L, R, opts = {}) {
  const n = Math.min(L.length, R.length);
  const mix = clamp(opts.mix == null ? 0.18 : opts.mix, 0, 0.55);
  if (n < 16 || mix < 0.001) return;
  const fb = clamp(opts.feedback == null ? 0.48 : opts.feedback, 0.05, 0.75);
  const damp = clamp(opts.damp == null ? 0.4 : opts.damp, 0.02, 0.92);
  const apertura = Math.max(0, opts.apertura || 0);
  const openN = Math.max(1, Math.floor(SR * apertura));
  const taglio = opts.taglio || 0;
  const hpL = taglio ? new Biquad() : null;
  const hpR = taglio ? new Biquad() : null;
  if (hpL) {
    hpL.setHighpass(taglio, 0.7);
    hpR.setHighpass(Math.min(taglio * 1.05, SR * 0.45), 0.7);
  }
  const combL = COMB_L.map((d) => new Pettine(d, fb, damp));
  const combR = COMB_R.map((d) => new Pettine(d, fb, damp));
  const apL = AP_L.map((d) => new PassaTutto(d, 0.5));
  const apR = AP_R.map((d) => new PassaTutto(d, 0.5));
  const memL = new Float32Array(MEM_SPAZIO);
  const memR = new Float32Array(MEM_SPAZIO);
  let w = 0;
  const wetGain = mix * 0.28;
  const earlyGain = mix * 0.7;
  for (let i = 0; i < n; i++) {
    const inL = L[i];
    const inR = R[i];
    memL[w] = inL;
    memR[w] = inR;
    let eL = 0;
    let eR = 0;
    for (let k = 0; k < TAP_L.length; k++) {
      eL += memL[(w - TAP_L[k] + MEM_SPAZIO) & (MEM_SPAZIO - 1)] * TAP_G[k];
      eR += memR[(w - TAP_R[k] + MEM_SPAZIO) & (MEM_SPAZIO - 1)] * TAP_G[k];
    }
    w = (w + 1) & (MEM_SPAZIO - 1);
    const sL = hpL ? hpL.process(inL) : inL;
    const sR = hpR ? hpR.process(inR) : inR;
    let cL = 0;
    let cR = 0;
    for (let k = 0; k < combL.length; k++) {
      cL += combL[k].process(sL);
      cR += combR[k].process(sR);
    }
    cL *= 0.25;
    cR *= 0.25;
    for (let k = 0; k < apL.length; k++) {
      cL = apL[k].process(cL);
      cR = apR[k].process(cR);
    }
    const open = apertura > 0 ? Math.min(1, i / openN) : 1;
    L[i] = inL + (eL * earlyGain + cL * wetGain) * open;
    R[i] = inR + (eR * earlyGain + cR * wetGain) * open;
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
  applicaSpazio,
};
