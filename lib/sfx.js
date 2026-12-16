const { SR, Biquad, normalizza, creaRng } = require('./dsp');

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

function genera(tipo, opzioni = {}) {
  const rng = opzioni.rng || creaRng(1);
  if (tipo.startsWith('ambiente_')) {
    const kind = tipo.slice('ambiente_'.length);
    const dur = opzioni.durata || (CATALOGO[tipo] && CATALOGO[tipo].durata) || 4;
    return ambiente(kind, dur, rng);
  }
  if (tipo.startsWith('impatto_')) return impatto(tipo, rng);
  if (tipo === 'whoosh') return whoosh(opzioni.durata || 0.5, rng, 0.84);
  if (tipo === 'whoosh_corto') return whoosh(opzioni.durata || 0.28, rng, 0.8);
  if (tipo === 'salita') return salita(opzioni.durata || 0.72, rng);
  if (tipo === 'passo') return passo(false, rng);
  if (tipo === 'passo_leggero') return passo(true, rng);
  throw new Error(`Suono sconosciuto: ${tipo}`);
}

function impatto(tipo, rng) {
  const preset = {
    impatto_duro: { dur: 0.5, f0: 200, f1: 48, rumore: 0.5, brillante: 0, metallo: 0, picco: 0.9 },
    impatto_morbido: { dur: 0.38, f0: 150, f1: 68, rumore: 0.16, brillante: 0, metallo: 0, picco: 0.62 },
    impatto_basso: { dur: 0.78, f0: 100, f1: 32, rumore: 0.32, brillante: 0, metallo: 0, picco: 0.9 },
    impatto_chiaro: { dur: 0.42, f0: 360, f1: 96, rumore: 0.38, brillante: 1, metallo: 0.25, picco: 0.78 },
    impatto_metallo: { dur: 0.85, f0: 260, f1: 150, rumore: 0.12, brillante: 1, metallo: 1, picco: 0.7 },
  }[tipo];
  const n = Math.floor(SR * preset.dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const lp = new Biquad();
  lp.setLowpass(preset.brillante ? 2400 : 850, 0.7);
  const rapporti = [1, 2.27, 3.86, 5.63, 8.15];
  const fasi = rapporti.map(() => rng() * Math.PI * 2);
  let fase = rng() * 0.2;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = preset.f1 + (preset.f0 - preset.f1) * Math.exp(-t * (preset.brillante ? 16 : 11));
    fase += (2 * Math.PI * f) / SR;
    const corpo = Math.sin(fase) * Math.exp(-t * (preset.brillante ? 6.2 : 3.6));
    const grana = lp.process(rng() * 2 - 1) * Math.exp(-t * (preset.brillante ? 36 : 55)) * preset.rumore;
    let met = 0;
    if (preset.metallo) {
      for (let k = 0; k < rapporti.length; k++) {
        fasi[k] += (2 * Math.PI * preset.f0 * rapporti[k]) / SR;
        met += Math.sin(fasi[k]) * Math.exp(-t * (2 + k * 1.15)) / (k + 1);
      }
      met *= preset.metallo;
    }
    const s = corpo * 0.78 + grana + met * 0.34;
    L[i] = s;
    R[i] = s;
  }
  const ritardo = Math.floor(SR * 0.011);
  for (let i = n - 1; i >= ritardo; i--) {
    R[i] = R[i] * 0.72 + L[i - ritardo] * 0.28;
  }
  normalizza(L, R, preset.picco);
  return { L, R };
}

function whoosh(dur, rng, atterraggio) {
  const n = Math.max(8, Math.floor(SR * dur));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bpL = new Biquad();
  const bpR = new Biquad();
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const curva = Math.pow(p, 0.72);
    const inv = Math.abs(p - atterraggio) / Math.max(atterraggio, 1 - atterraggio);
    const env = Math.pow(Math.max(0, 1 - inv), 1.35) * (0.35 + 0.65 * curva);
    const freq = 220 * Math.pow(18, curva);
    bpL.setBandpass(freq, 1.35);
    bpR.setBandpass(freq * 1.07, 1.15);
    L[i] = bpL.process(rng() * 2 - 1) * env;
    R[i] = bpR.process(rng() * 2 - 1) * env;
  }
  normalizza(L, R, 0.72);
  return { L, R };
}

function salita(dur, rng) {
  const n = Math.max(8, Math.floor(SR * dur));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bp = new Biquad();
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const env = Math.pow(p, 1.7);
    const freq = 180 * Math.pow(12, p);
    bp.setBandpass(freq, 1.5);
    fase += (2 * Math.PI * (140 * Math.pow(4, p))) / SR;
    const tono = Math.sin(fase) * env * 0.22;
    const soffio = bp.process(rng() * 2 - 1) * env;
    L[i] = soffio + tono;
    R[i] = soffio * 0.85 + tono;
  }
  normalizza(L, R, 0.62);
  return { L, R };
}

function passo(leggero, rng) {
  const dur = leggero ? 0.16 : 0.22;
  const n = Math.floor(SR * dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const f0 = leggero ? 150 + rng() * 50 : 78 + rng() * 28;
  let fase = 0;
  const lp = new Biquad();
  const hp = new Biquad();
  lp.setLowpass(leggero ? 1600 : 640, 0.8);
  hp.setHighpass(leggero ? 900 : 350, 0.7);
  const lato = rng() * 0.4 - 0.2;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * (f0 * Math.exp(-t * 32))) / SR;
    const colpo = Math.sin(fase) * Math.exp(-t * (leggero ? 30 : 18));
    const terra = lp.process(rng() * 2 - 1) * Math.exp(-t * 42) * 0.45;
    const grana = hp.process(rng() * 2 - 1) * Math.exp(-t * (leggero ? 48 : 30)) * (leggero ? 0.4 : 0.25);
    const s = colpo * 0.75 + terra + grana;
    const gL = lato <= 0 ? 1 : 1 - lato;
    const gR = lato >= 0 ? 1 : 1 + lato;
    L[i] = s * gL;
    R[i] = s * gR;
  }
  normalizza(L, R, leggero ? 0.48 : 0.7);
  return { L, R };
}

function ambiente(kind, dur, rng) {
  const lunghezza = Math.max(0.25, dur);
  const n = Math.floor(SR * lunghezza);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const profilo = {
    cupo: { taglio: 240, livello: 0.34, drone: 46, droneLiv: 0.16, picco: 0.38 },
    teso: { taglio: 520, livello: 0.26, drone: 58, droneLiv: 0.09, picco: 0.32 },
    aria: { taglio: 700, livello: 0.12, drone: 196, droneLiv: 0.035, picco: 0.26, aria: true },
    moto: { taglio: 980, livello: 0.22, drone: 73, droneLiv: 0.04, picco: 0.3 },
    stanza: { taglio: 640, livello: 0.18, drone: 98, droneLiv: 0.05, picco: 0.26 },
  }[kind] || { taglio: 600, livello: 0.18, drone: 90, droneLiv: 0.05, picco: 0.26 };
  const lpL = new Biquad();
  const lpR = new Biquad();
  lpL.setLowpass(profilo.taglio, 0.7);
  lpR.setLowpass(profilo.taglio * 1.08, 0.7);
  const hpL = new Biquad();
  const hpR = new Biquad();
  hpL.setHighpass(900, 0.7);
  hpR.setHighpass(1100, 0.7);
  let p1 = rng() * 6;
  let p2 = rng() * 6;
  const f2 = profilo.drone * (kind === 'cupo' ? 1.498 : 1.5);
  const fade = Math.min(0.12, lunghezza / 6);
  const colpi = [];
  if (kind === 'moto') {
    for (let t = 0.35; t < lunghezza - 0.2; t += 0.55 + rng() * 0.9) colpi.push(t);
  }
  let prossimo = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const n1 = rng() * 2 - 1;
    const n2 = rng() * 2 - 1;
    let a = lpL.process(n1) * profilo.livello;
    let b = lpR.process(n2) * profilo.livello;
    if (profilo.aria) {
      a += hpL.process(n1) * 0.18;
      b += hpR.process(n2) * 0.18;
    }
    p1 += (2 * Math.PI * profilo.drone) / SR;
    p2 += (2 * Math.PI * f2) / SR;
    const drone = (Math.sin(p1) * 0.72 + Math.sin(p2) * 0.28) * profilo.droneLiv;
    const lfo = 0.86 + 0.14 * Math.sin(2 * Math.PI * 0.08 * t);
    let bordo = 1;
    if (t < fade) bordo = t / fade;
    else if (t > lunghezza - fade) bordo = Math.max(0, (lunghezza - t) / fade);
    let colpo = 0;
    if (prossimo < colpi.length && t >= colpi[prossimo]) {
      const dt = t - colpi[prossimo];
      if (dt < 0.12) colpo = (rng() * 2 - 1) * Math.exp(-dt * 28) * 0.18;
      else prossimo += 1;
    }
    L[i] = (a * lfo + drone + colpo) * bordo;
    R[i] = (b * lfo + drone * 0.82) * bordo;
  }
  normalizza(L, R, profilo.picco);
  return { L, R };
}

module.exports = { CATALOGO, genera };
