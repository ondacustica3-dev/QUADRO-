const { SR, Biquad, normalizza, creaRng, applicaSpazio, clamp } = require('./dsp');

const CATALOGO = {
  impatto_duro: { nome: 'Impatto duro', categoria: 'effetto' },
  impatto_morbido: { nome: 'Impatto morbido', categoria: 'effetto' },
  impatto_basso: { nome: 'Boom', categoria: 'effetto' },
  impatto_chiaro: { nome: 'Impatto chiaro', categoria: 'effetto' },
  impatto_metallo: { nome: 'Metallo', categoria: 'effetto' },
  whoosh: { nome: 'Whoosh', categoria: 'effetto' },
  whoosh_corto: { nome: 'Whoosh corto', categoria: 'effetto' },
  salita: { nome: 'Salita', categoria: 'effetto' },
  passo: { nome: 'Passo', categoria: 'effetto' },
  passo_leggero: { nome: 'Passo leggero', categoria: 'effetto' },
  ambiente_cupo: { nome: 'Ambiente cupo', categoria: 'ambiente', durata: 4 },
  ambiente_teso: { nome: 'Ambiente teso', categoria: 'ambiente', durata: 4 },
  ambiente_aria: { nome: 'Ambiente arioso', categoria: 'ambiente', durata: 4 },
  ambiente_moto: { nome: 'Ambiente in movimento', categoria: 'ambiente', durata: 4 },
  ambiente_stanza: { nome: 'Ambiente di stanza', categoria: 'ambiente', durata: 4 },
};

const PRESET_IMPATTO = {
  impatto_duro: {
    dur: 0.64, semi: 1.5,
    f0: 230, f1: 68, caduta: 15, decCorpo: 8.2, corpo: 0.7,
    sub0: 96, sub1: 44, decSub: 5.4, sub: 0.48,
    clickHp: 2600, clickLp: 8600, relClick: 0.0042, click: 0.9,
    crackHz: 1850, crackQ: 0.95, relCrack: 0.026, crack: 0.5,
    codaHz: 640, relCoda: 0.085, coda: 0.16,
    metallo: 0, rapporti: [], decMet: 4, decMetStep: 1.2,
    spazio: 0.15, fb: 0.4, damp: 0.46, apertura: 0.016, taglio: 240,
    picco: 0.76,
  },
  impatto_morbido: {
    dur: 0.52, semi: 1.3,
    f0: 150, f1: 78, caduta: 8, decCorpo: 5.2, corpo: 0.86,
    sub0: 74, sub1: 46, decSub: 3.6, sub: 0.28,
    clickHp: 700, clickLp: 3200, relClick: 0.011, click: 0.28,
    crackHz: 540, crackQ: 0.7, relCrack: 0.04, crack: 0.18,
    codaHz: 380, relCoda: 0.15, coda: 0.3,
    metallo: 0, rapporti: [], decMet: 4, decMetStep: 1.2,
    spazio: 0.2, fb: 0.5, damp: 0.58, apertura: 0.01, taglio: 180,
    picco: 0.54,
  },
  impatto_basso: {
    dur: 1.12, semi: 1.05,
    f0: 128, f1: 46, caduta: 9, decCorpo: 6.4, corpo: 0.66,
    sub0: 52, sub1: 30, decSub: 4.4, sub: 0.88,
    clickHp: 900, clickLp: 3800, relClick: 0.0055, click: 0.46,
    crackHz: 260, crackQ: 0.75, relCrack: 0.04, crack: 0.22,
    codaHz: 140, relCoda: 0.22, coda: 0.2,
    metallo: 0, rapporti: [], decMet: 4, decMetStep: 1.2,
    spazio: 0.16, fb: 0.52, damp: 0.66, apertura: 0.038, taglio: 160,
    picco: 0.78,
  },
  impatto_chiaro: {
    dur: 0.56, semi: 1.8,
    f0: 410, f1: 128, caduta: 17, decCorpo: 9, corpo: 0.58,
    sub0: 118, sub1: 72, decSub: 7, sub: 0.16,
    clickHp: 3800, clickLp: 12000, relClick: 0.003, click: 1,
    crackHz: 3100, crackQ: 1.15, relCrack: 0.018, crack: 0.46,
    codaHz: 1700, relCoda: 0.055, coda: 0.1,
    metallo: 0.28, rapporti: [1, 2.76, 5.4, 8.93], decMet: 7.2, decMetStep: 2.2,
    spazio: 0.13, fb: 0.36, damp: 0.28, apertura: 0.01, taglio: 500,
    picco: 0.68,
  },
  impatto_metallo: {
    dur: 1.2, semi: 1.6,
    f0: 320, f1: 190, caduta: 9, decCorpo: 6.5, corpo: 0.26,
    sub0: 130, sub1: 88, decSub: 6.5, sub: 0.14,
    clickHp: 4600, clickLp: 13000, relClick: 0.0026, click: 0.72,
    crackHz: 2500, crackQ: 2.4, relCrack: 0.045, crack: 0.34,
    codaHz: 2200, relCoda: 0.1, coda: 0.07,
    metallo: 1, rapporti: [1, 2.01, 2.76, 5.04, 7.65, 11.2], decMet: 2.9, decMetStep: 1.25,
    spazio: 0.2, fb: 0.48, damp: 0.22, apertura: 0.008, taglio: 420,
    picco: 0.64,
  },
};

const PROFILO_AMBIENTE = {
  cupo: {
    rumbleHz: 85, rumble: 0.7, taglio: 180, livello: 0.08,
    ariaHz: 6800, aria: 0.012, fascia: 0, fasciaHz: 900,
    drone: 46, quinto: 1.498, droneLiv: 0.15, lfo: 0.055,
    spazio: 0.12, fb: 0.46, damp: 0.72, picco: 0.28,
  },
  teso: {
    rumbleHz: 100, rumble: 0.26, taglio: 460, livello: 0.07,
    ariaHz: 5200, aria: 0.05, fascia: 0.045, fasciaHz: 1500,
    drone: 58, quinto: 1.414, droneLiv: 0.08, lfo: 0.12,
    spazio: 0.11, fb: 0.38, damp: 0.44, picco: 0.26,
  },
  aria: {
    rumbleHz: 150, rumble: 0.05, taglio: 480, livello: 0.035,
    ariaHz: 2600, aria: 0.24, fascia: 0.028, fasciaHz: 2500,
    drone: 196, quinto: 1.5, droneLiv: 0.028, lfo: 0.08,
    spazio: 0.16, fb: 0.34, damp: 0.24, picco: 0.22,
  },
  moto: {
    rumbleHz: 90, rumble: 0.62, taglio: 420, livello: 0.07,
    ariaHz: 4200, aria: 0.028, fascia: 0.018, fasciaHz: 880,
    drone: 73, quinto: 1.5, droneLiv: 0.032, lfo: 0.16,
    spazio: 0.12, fb: 0.4, damp: 0.42, picco: 0.26,
  },
  stanza: {
    rumbleHz: 78, rumble: 0.24, taglio: 400, livello: 0.11,
    ariaHz: 4500, aria: 0.055, fascia: 0.02, fasciaHz: 720,
    drone: 98, quinto: 1.5, droneLiv: 0.042, lfo: 0.05,
    spazio: 0.22, fb: 0.56, damp: 0.5, picco: 0.23,
  },
};

function genera(tipo, opzioni = {}) {
  const rng = opzioni.rng || creaRng(1);
  if (!CATALOGO[tipo]) throw new Error(`Suono sconosciuto: ${tipo}`);
  // La musica legge lo stesso generatore dopo gli effetti. Questa passata
  // ripete le estrazioni della sintesi precedente, così le note non si spostano.
  consumaRngPrecedente(tipo, opzioni, rng);
  const locale = creaRng(typeof rng.seme === 'function' ? rng.seme() : 1);
  if (tipo.startsWith('ambiente_')) {
    const kind = tipo.slice('ambiente_'.length);
    const dur = opzioni.durata || (CATALOGO[tipo] && CATALOGO[tipo].durata) || 4;
    return ambiente(kind, dur, locale);
  }
  if (tipo.startsWith('impatto_')) return impatto(tipo, locale);
  if (tipo === 'whoosh') return whoosh(opzioni.durata || 0.5, locale, 0.84);
  if (tipo === 'whoosh_corto') return whoosh(opzioni.durata || 0.28, locale, 0.8);
  if (tipo === 'salita') return salita(opzioni.durata || 0.72, locale);
  if (tipo === 'passo') return passo(false, locale);
  if (tipo === 'passo_leggero') return passo(true, locale);
  throw new Error(`Suono sconosciuto: ${tipo}`);
}

function consumaRngPrecedente(tipo, opzioni, rng) {
  if (tipo.startsWith('ambiente_')) {
    const kind = tipo.slice('ambiente_'.length);
    const dur = opzioni.durata || (CATALOGO[tipo] && CATALOGO[tipo].durata) || 4;
    const lunghezza = Math.max(0.25, dur);
    const n = Math.floor(SR * lunghezza);
    rng();
    rng();
    const colpi = [];
    if (kind === 'moto') {
      for (let t = 0.35; t < lunghezza - 0.2; t += 0.55 + rng() * 0.9) colpi.push(t);
    }
    let prossimo = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      rng();
      rng();
      if (prossimo < colpi.length && t >= colpi[prossimo]) {
        const dt = t - colpi[prossimo];
        if (dt < 0.12) rng();
        else prossimo += 1;
      }
    }
    return;
  }
  if (tipo.startsWith('impatto_')) {
    const dur = {
      impatto_duro: 0.5,
      impatto_morbido: 0.38,
      impatto_basso: 0.78,
      impatto_chiaro: 0.42,
      impatto_metallo: 0.85,
    }[tipo];
    const n = Math.floor(SR * dur);
    for (let k = 0; k < 6; k++) rng();
    for (let i = 0; i < n; i++) rng();
    return;
  }
  if (tipo === 'whoosh' || tipo === 'whoosh_corto') {
    const dur = opzioni.durata || (tipo === 'whoosh' ? 0.5 : 0.28);
    const n = Math.max(8, Math.floor(SR * dur));
    for (let i = 0; i < n; i++) {
      rng();
      rng();
    }
    return;
  }
  if (tipo === 'salita') {
    const dur = opzioni.durata || 0.72;
    const n = Math.max(8, Math.floor(SR * dur));
    for (let i = 0; i < n; i++) rng();
    return;
  }
  if (tipo === 'passo' || tipo === 'passo_leggero') {
    const n = Math.floor(SR * (tipo === 'passo_leggero' ? 0.16 : 0.22));
    rng();
    rng();
    for (let i = 0; i < n; i++) {
      rng();
      rng();
    }
  }
}

function intorno(rng, spread) {
  return 1 + (rng() * 2 - 1) * spread;
}

function semi(rng, st) {
  return 2 ** (((rng() * 2 - 1) * st) / 12);
}

function bipolare(rng) {
  return rng() * 2 - 1;
}

function ariaSat(rng) {
  return Math.tanh(bipolare(rng) * 1.55);
}

function fadeOut(L, R, secondi) {
  const n = Math.min(L.length, Math.max(2, Math.floor(SR * secondi)));
  const i0 = L.length - n;
  for (let i = i0; i < L.length; i++) {
    const g = (L.length - 1 - i) / n;
    L[i] *= g;
    R[i] *= g;
  }
}

function assicuraAttacco(L, R, finestraSec) {
  const limite = Math.max(8, Math.floor(SR * finestraSec));
  let testa = 1e-8;
  let coda = 0;
  for (let i = 0; i < L.length; i++) {
    const m = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (i < limite) testa = Math.max(testa, m);
    else coda = Math.max(coda, m);
  }
  if (coda <= testa * 0.92) return;
  const g = (testa * 0.88) / coda;
  const trans = Math.max(1, Math.floor(SR * 0.01));
  for (let i = limite; i < L.length; i++) {
    const k = Math.min(1, (i - limite) / trans);
    const gg = (1 - k) + g * k;
    L[i] *= gg;
    R[i] *= gg;
  }
}

function assicuraPiccoIntorno(L, R, frazione, raggio) {
  const n = L.length;
  const c = Math.floor(clamp(frazione, 0, 1) * (n - 1));
  const r = Math.max(16, Math.floor(raggio * n));
  const a = Math.max(0, c - r);
  const b = Math.min(n - 1, c + r);
  let dentro = 1e-8;
  let fuori = 0;
  for (let i = 0; i < n; i++) {
    const m = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (i >= a && i <= b) dentro = Math.max(dentro, m);
    else fuori = Math.max(fuori, m);
  }
  if (fuori <= dentro * 0.84) return;
  const g = (dentro * 0.82) / fuori;
  const trans = Math.max(1, Math.floor(SR * 0.008));
  for (let i = 0; i < n; i++) {
    let gg = 1;
    if (i < a) {
      const k = Math.min(1, (a - i) / trans);
      gg = (1 - k) + g * k;
    } else if (i > b) {
      const k = Math.min(1, (i - b) / trans);
      gg = (1 - k) + g * k;
    }
    L[i] *= gg;
    R[i] *= gg;
  }
}

function chiudi(L, R, picco, mode) {
  fadeOut(L, R, 0.008);
  if (mode === 'attacco') assicuraAttacco(L, R, 0.03);
  else if (mode) assicuraPiccoIntorno(L, R, mode.frazione, mode.raggio || 0.035);
  for (let i = 0; i < L.length; i++) {
    if (!Number.isFinite(L[i])) L[i] = 0;
    if (!Number.isFinite(R[i])) R[i] = 0;
  }
  normalizza(L, R, picco);
  return { L, R };
}

function impatto(tipo, rng) {
  const base = PRESET_IMPATTO[tipo];
  const tono = semi(rng, base.semi);
  const dur = Math.max(0.2, base.dur * intorno(rng, 0.12));
  const bilCorpo = intorno(rng, 0.16);
  const bilRumore = intorno(rng, 0.22);
  const bilCoda = intorno(rng, 0.2);
  const decMul = intorno(rng, 0.12);
  const spazioMix = base.spazio * intorno(rng, 0.15);
  const detune = 1 + bipolare(rng) * 0.0016;
  const crackHz = base.crackHz * semi(rng, 1.4);
  const rapporti = base.rapporti;
  const bilMet = base.metallo > 0 ? intorno(rng, 0.2) : 1;
  const accento = rapporti.length ? Math.floor(rng() * rapporti.length) : 0;
  const detRap = rapporti.map((r) => r * (1 + bipolare(rng) * 0.012));
  const fasiL = rapporti.map(() => rng() * Math.PI * 2);
  const fasiR = fasiL.map((f) => f + 0.12);
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const hpL = new Biquad();
  const hpR = new Biquad();
  const lpCL = new Biquad();
  const lpCR = new Biquad();
  const bpL = new Biquad();
  const bpR = new Biquad();
  const lpTailL = new Biquad();
  const lpTailR = new Biquad();
  hpL.setHighpass(base.clickHp, 0.7);
  hpR.setHighpass(base.clickHp * 1.04, 0.7);
  lpCL.setLowpass(base.clickLp, 0.7);
  lpCR.setLowpass(base.clickLp * 0.97, 0.7);
  bpL.setBandpass(crackHz, base.crackQ);
  bpR.setBandpass(crackHz * 1.05, base.crackQ);
  lpTailL.setLowpass(base.codaHz, 0.7);
  lpTailR.setLowpass(base.codaHz * 1.06, 0.7);
  const f0 = base.f0 * tono;
  const f1 = base.f1 * tono;
  let faseL = 0;
  let faseR = 0;
  let faseSub = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * base.caduta);
    faseL += (2 * Math.PI * f) / SR;
    faseR += (2 * Math.PI * f * detune) / SR;
    const envCorpo = Math.exp(-t * base.decCorpo * decMul);
    const knock = Math.sin(2 * faseL) * Math.exp(-t * base.decCorpo * decMul * 1.7);
    const corpoL = (Math.sin(faseL) * 0.8 + knock * 0.2) * envCorpo;
    const corpoR = (Math.sin(faseR) * 0.8 + knock * 0.2) * envCorpo;
    const fSub = (base.sub1 + (base.sub0 - base.sub1) * Math.exp(-t * base.caduta * 0.65)) * tono;
    faseSub += (2 * Math.PI * fSub) / SR;
    const sub = Math.sin(faseSub) * Math.exp(-t * base.decSub * decMul) * base.sub;
    const bassaL = Math.tanh((corpoL * base.corpo * bilCorpo + sub) * 1.2);
    const bassaR = Math.tanh((corpoR * base.corpo * bilCorpo + sub) * 1.2);
    const nC = bipolare(rng);
    const nS = bipolare(rng) * 0.32;
    const nL = nC + nS;
    const nR = nC - nS;
    const att = 0.00035;
    const envClick = t < att ? t / att : Math.exp(-(t - att) / (base.relClick * decMul));
    const clickL = lpCL.process(hpL.process(nL)) * envClick * base.click;
    const clickR = lpCR.process(hpR.process(nR)) * envClick * base.click;
    const crackL = bpL.process(nL) * Math.exp(-t / (base.relCrack * decMul)) * base.crack * bilRumore;
    const crackR = bpR.process(nR) * Math.exp(-t / (base.relCrack * decMul)) * base.crack * bilRumore;
    const codaL = lpTailL.process(nL) * Math.exp(-t / (base.relCoda * decMul)) * base.coda * bilCoda;
    const codaR = lpTailR.process(nR) * Math.exp(-t / (base.relCoda * decMul)) * base.coda * bilCoda;
    let metL = 0;
    let metR = 0;
    if (base.metallo > 0) {
      for (let k = 0; k < detRap.length; k++) {
        const dec = Math.exp(-t * (base.decMet + k * base.decMetStep) * decMul);
        fasiL[k] += (2 * Math.PI * f0 * detRap[k]) / SR;
        fasiR[k] += (2 * Math.PI * f0 * detRap[k] * 1.0015) / SR;
        const amp = (dec / (1 + k * 0.62)) * (k === accento ? 1.28 : 1);
        metL += Math.sin(fasiL[k]) * amp;
        metR += Math.sin(fasiR[k]) * amp;
      }
      metL *= base.metallo * bilMet;
      metR *= base.metallo * bilMet;
    }
    L[i] = bassaL + clickL + crackL + codaL + metL;
    R[i] = bassaR + clickR + crackR + codaR + metR;
  }
  applicaSpazio(L, R, {
    mix: spazioMix,
    feedback: base.fb,
    damp: base.damp,
    apertura: base.apertura,
    taglio: base.taglio,
  });
  return chiudi(L, R, base.picco, 'attacco');
}

function whoosh(durBase, rng, atterraggio) {
  const tono = semi(rng, 1.4);
  const dur = Math.max(0.16, durBase * intorno(rng, 0.14));
  const bilLow = intorno(rng, 0.22);
  const bilMid = intorno(rng, 0.16);
  const bilAir = intorno(rng, 0.28);
  const direzione = rng() < 0.5 ? -1 : 1;
  const larghezza = 0.22 + rng() * 0.28;
  const n = Math.max(32, Math.floor(SR * dur));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bande = [
    { f0: 80 * tono, f1: 460 * tono, q: 0.82, gain: 0.52 * bilLow },
    { f0: 260 * tono, f1: 3600 * tono, q: 1.15, gain: 0.82 * bilMid },
    { f0: 1500 * tono, f1: 7200 * tono, q: 0.72, gain: 0.34 * bilAir },
  ].map((b) => ({ ...b, L: new Biquad(), R: new Biquad() }));
  let fase = rng() * 0.4;
  let fase2 = rng() * 0.4;
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const prima = p <= atterraggio;
    const dist = prima
      ? 1 - p / Math.max(0.001, atterraggio)
      : (p - atterraggio) / Math.max(0.001, 1 - atterraggio);
    const baseEnv = Math.max(0, 1 - dist);
    const env = prima ? baseEnv ** 1.65 : baseEnv ** 2.15;
    const curva = p ** 0.82;
    const pan = direzione * larghezza * (p * 2 - 1);
    const gL = pan <= 0 ? 1 : 1 - pan * 0.8;
    const gR = pan >= 0 ? 1 : 1 + pan * 0.8;
    const nL = ariaSat(rng);
    const nR = ariaSat(rng);
    let l = 0;
    let r = 0;
    for (const b of bande) {
      const freq = b.f0 * (b.f1 / b.f0) ** curva;
      b.L.setBandpass(freq, b.q);
      b.R.setBandpass(freq * 1.055, b.q * 0.96);
      l += Math.tanh(b.L.process(nL)) * b.gain;
      r += Math.tanh(b.R.process(nR)) * b.gain;
    }
    const fTon = 170 * tono * 7 ** curva;
    fase += (2 * Math.PI * fTon) / SR;
    fase2 += (2 * Math.PI * fTon * 2.005) / SR;
    const soffio = (Math.sin(fase) * 0.65 + Math.sin(fase2) * 0.2) * 0.065;
    const puff = Math.exp(-(((p - atterraggio) * 16) ** 2));
    const colpo = (nL * 0.65 + nR * 0.35) * puff * 0.18;
    L[i] = (l + soffio + colpo) * env * gL;
    R[i] = (r + soffio * 0.9 + colpo) * env * gR;
  }
  applicaSpazio(L, R, { mix: 0.1, feedback: 0.32, damp: 0.38, apertura: 0.02, taglio: 180 });
  return chiudi(L, R, 0.62, { frazione: atterraggio, raggio: 0.04 });
}

function salita(durBase, rng) {
  const tono = semi(rng, 1.2);
  const dur = Math.max(0.28, durBase * intorno(rng, 0.1));
  const bilNoise = intorno(rng, 0.16);
  const bilTono = intorno(rng, 0.2);
  const n = Math.max(32, Math.floor(SR * dur));
  const atterra = 0.97;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bpL = new Biquad();
  const bpR = new Biquad();
  const hpL = new Biquad();
  const hpR = new Biquad();
  const parziali = [1, 1.498, 2];
  const fasi = parziali.map(() => rng() * 0.5);
  let faseSub = 0;
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const env = p < atterra
      ? (p / atterra) ** 1.7
      : Math.max(0, 1 - (p - atterra) / (1 - atterra));
    const freqN = 150 * tono * 18 ** p;
    const freqT = 92 * tono * 5.5 ** p;
    bpL.setBandpass(freqN, 1.15);
    bpR.setBandpass(freqN * 1.06, 1.05);
    hpL.setHighpass(Math.min(9000, 380 * 7 ** p), 0.7);
    hpR.setHighpass(Math.min(9000, 460 * 7 ** p), 0.7);
    const nL = ariaSat(rng);
    const nR = ariaSat(rng);
    const soffioL = bpL.process(nL) * 0.78 + hpL.process(nL) * 0.24;
    const soffioR = bpR.process(nR) * 0.78 + hpR.process(nR) * 0.24;
    let tonoS = 0;
    for (let k = 0; k < parziali.length; k++) {
      fasi[k] += (2 * Math.PI * freqT * parziali[k]) / SR;
      tonoS += Math.sin(fasi[k]) * (0.46 / (k + 1));
    }
    faseSub += (2 * Math.PI * (46 * tono * 2 ** p)) / SR;
    const sub = Math.sin(faseSub) * p ** 3.1 * 0.32;
    L[i] = (soffioL * bilNoise + tonoS * 0.14 * bilTono + sub) * env;
    R[i] = (soffioR * bilNoise + tonoS * 0.14 * bilTono + sub) * env;
  }
  applicaSpazio(L, R, { mix: 0.11, feedback: 0.36, damp: 0.34, apertura: 0.04, taglio: 140 });
  return chiudi(L, R, 0.56, { frazione: atterra, raggio: 0.035 });
}

function passo(leggero, rng) {
  const tono = semi(rng, leggero ? 2.2 : 1.6);
  const peso = intorno(rng, 0.22);
  const grana = intorno(rng, 0.28);
  const lato = bipolare(rng) * (leggero ? 0.32 : 0.24);
  const ritardo = Math.floor(SR * (0.008 + rng() * 0.012));
  const punta = leggero ? 0 : 0.012 + rng() * 0.01;
  const dur = (leggero ? 0.2 : 0.28) * intorno(rng, 0.1);
  const n = Math.max(16, Math.floor(SR * dur));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const mono = new Float32Array(n);
  const f0 = (leggero ? 168 : 84) * tono;
  const superficie = (leggero ? 2100 : 860) * semi(rng, 1.8);
  let fase = 0;
  const lp = new Biquad();
  const hp = new Biquad();
  const bp = new Biquad();
  const hpPunta = new Biquad();
  lp.setLowpass(leggero ? 1300 : 480, 0.75);
  hp.setHighpass(leggero ? 1700 : 650, 0.7);
  bp.setBandpass(superficie, leggero ? 1.15 : 0.9);
  hpPunta.setHighpass(1400, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * (f0 * Math.exp(-t * (leggero ? 34 : 20)))) / SR;
    const nz = bipolare(rng);
    const thump = Math.sin(fase) * Math.exp(-t / (leggero ? 0.026 : 0.042));
    const att = 0.0003;
    const envHeel = t < att ? t / att : Math.exp(-(t - att) / (leggero ? 0.0055 : 0.0075));
    const heel = hp.process(nz) * envHeel;
    const scuff = bp.process(nz) * Math.exp(-t / (leggero ? 0.055 : 0.032));
    const terra = lp.process(nz) * Math.exp(-t / 0.018);
    let toe = 0;
    if (!leggero) {
      const dt = t - punta;
      if (dt > 0) {
        const env = dt < 0.00035 ? dt / 0.00035 : Math.exp(-(dt - 0.00035) / 0.007);
        toe = hpPunta.process(nz) * env * 0.45;
      }
    }
    let s = thump * peso * (leggero ? 0.5 : 0.78)
      + heel * (leggero ? 0.42 : 0.62)
      + scuff * grana * (leggero ? 0.7 : 0.38)
      + terra * (leggero ? 0.22 : 0.4)
      + toe;
    if (i >= ritardo) {
      const dt = (i - ritardo) / SR;
      s += mono[i - ritardo] * 0.18 * Math.exp(-dt / 0.012);
    }
    mono[i] = s;
    const gL = lato <= 0 ? 1 : 1 - lato;
    const gR = lato >= 0 ? 1 : 1 + lato;
    L[i] = s * gL;
    R[i] = s * gR;
  }
  return chiudi(L, R, leggero ? 0.4 : 0.56, 'attacco');
}

function ambiente(kind, dur, rng) {
  const profilo = PROFILO_AMBIENTE[kind] || PROFILO_AMBIENTE.stanza;
  const lunghezza = Math.max(0.25, dur);
  const n = Math.floor(SR * lunghezza);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const detune = 1 + bipolare(rng) * 0.008;
  const bilRumble = intorno(rng, 0.14);
  const bilAria = intorno(rng, 0.2);
  const bilDrone = intorno(rng, 0.16);
  const lfoRate = profilo.lfo * intorno(rng, 0.18);
  const lfoRate2 = lfoRate * (1.25 + rng() * 0.5);
  const fA = profilo.drone * detune;
  const fB = profilo.drone * profilo.quinto * (1 + bipolare(rng) * 0.004);
  const fC = profilo.drone * 2.01 * (1 + bipolare(rng) * 0.005);
  let p1 = rng() * Math.PI * 2;
  let p2 = rng() * Math.PI * 2;
  let p3 = rng() * Math.PI * 2;
  const lpL = new Biquad();
  const lpR = new Biquad();
  const hpL = new Biquad();
  const hpR = new Biquad();
  const bpL = new Biquad();
  const bpR = new Biquad();
  const sweep = new Biquad();
  const rumA = 1 - Math.exp((-2 * Math.PI * profilo.rumbleHz) / SR);
  let rumL = 0;
  let rumR = 0;
  const eventi = [];
  if (kind === 'moto') {
    for (let t = 0.45; t < lunghezza - 0.35; t += 0.75 + rng() * 1.05) {
      eventi.push({ t, tipo: rng() < 0.5 ? 'passaggio' : 'colpo', g: 0.045 + rng() * 0.04 });
    }
  } else if (kind === 'teso') {
    for (let t = 0.7; t < lunghezza - 0.3; t += 1.1 + rng() * 1.3) {
      eventi.push({ t, tipo: 'tick', g: 0.035 + rng() * 0.03 });
    }
  }
  const fade = Math.min(0.12, lunghezza / 6);
  let ev = 0;
  let taglioL = profilo.taglio;
  let taglioR = profilo.taglio * 1.07;
  lpL.setLowpass(taglioL, 0.7);
  lpR.setLowpass(taglioR, 0.7);
  hpL.setHighpass(profilo.ariaHz, 0.7);
  hpR.setHighpass(profilo.ariaHz * 1.08, 0.7);
  if (profilo.fascia > 0) {
    bpL.setBandpass(profilo.fasciaHz, 1.3);
    bpR.setBandpass(profilo.fasciaHz * 1.04, 1.3);
  }
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 63) === 0) {
      const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * lfoRate * t);
      const lfoB = 0.5 + 0.5 * Math.sin(2 * Math.PI * lfoRate2 * t);
      taglioL = profilo.taglio * (0.78 + 0.32 * lfo);
      taglioR = profilo.taglio * 1.07 * (0.78 + 0.32 * lfoB);
      lpL.setLowpass(taglioL, 0.7);
      lpR.setLowpass(taglioR, 0.7);
    }
    const n1 = ariaSat(rng);
    const n2 = ariaSat(rng);
    rumL += rumA * (n1 - rumL);
    rumR += rumA * (n2 - rumR);
    const corpoL = lpL.process(n1) * profilo.livello;
    const corpoR = lpR.process(n2) * profilo.livello;
    const ariaL = hpL.process(n1) * profilo.aria * bilAria;
    const ariaR = hpR.process(n2) * profilo.aria * bilAria;
    let fasciaL = 0;
    let fasciaR = 0;
    if (profilo.fascia > 0) {
      fasciaL = bpL.process(n1) * profilo.fascia;
      fasciaR = bpR.process(n2) * profilo.fascia;
    }
    p1 += (2 * Math.PI * fA) / SR;
    p2 += (2 * Math.PI * fB) / SR;
    p3 += (2 * Math.PI * fC) / SR;
    const vib = 1 + 0.015 * Math.sin(2 * Math.PI * 0.07 * t);
    const drone = (Math.sin(p1) * 0.6 + Math.sin(p2) * 0.28 + Math.sin(p3) * 0.12)
      * profilo.droneLiv * bilDrone * vib;
    let evento = 0;
    if (ev < eventi.length) {
      const e = eventi[ev];
      const dt = t - e.t;
      if (dt >= 0 && dt < 0.5) {
        if (e.tipo === 'passaggio') {
          const p = dt / 0.5;
          sweep.setBandpass(160 * 12 ** p, 1.15);
          evento = sweep.process(n1) * Math.sin(Math.PI * p) ** 1.15 * e.g;
        } else if (e.tipo === 'colpo') {
          evento = n1 * Math.exp(-dt * 24) * e.g;
        } else {
          evento = n1 * Math.exp(-dt * 90) * e.g;
        }
      } else if (dt >= 0.5) ev += 1;
    }
    let bordo = 1;
    if (t < fade) bordo = t / fade;
    else if (t > lunghezza - fade) bordo = Math.max(0, (lunghezza - t) / fade);
    const respiro = 0.92 + 0.08 * Math.sin(2 * Math.PI * lfoRate * t + 0.8);
    const basso = (kind === 'aria' ? rumL * 0.35 : rumL) * profilo.rumble * bilRumble;
    const bassoR = (kind === 'aria' ? rumR * 0.35 : rumR) * profilo.rumble * bilRumble;
    L[i] = Math.tanh((basso + corpoL + ariaL + fasciaL + drone + evento) * 1.25) * bordo * respiro;
    R[i] = Math.tanh((bassoR + corpoR + ariaR + fasciaR + drone * 0.84 + evento * 0.65) * 1.25) * bordo * respiro;
  }
  applicaSpazio(L, R, {
    mix: profilo.spazio,
    feedback: profilo.fb,
    damp: profilo.damp,
    apertura: 0,
    taglio: kind === 'cupo' ? 90 : 140,
  });
  const bordoN = Math.min(n >> 1, Math.floor(SR * Math.min(0.05, lunghezza / 12)));
  for (let i = 0; i < bordoN; i++) {
    const g = i / Math.max(1, bordoN);
    L[i] *= g;
    R[i] *= g;
    L[n - 1 - i] *= g;
    R[n - 1 - i] *= g;
  }
  return chiudi(L, R, profilo.picco, null);
}

module.exports = { CATALOGO, genera };
