const { SR, clamp, Biquad, limita } = require('./dsp');

function generaMusica(analisi, rng) {
  const durata = analisi.durata;
  const bpm = analisi.bpm;
  const beat = 60 / bpm;
  const n = Math.max(1, Math.floor(durata * SR));
  const harmL = new Float32Array(n);
  const harmR = new Float32Array(n);
  const drumL = new Float32Array(n);
  const drumR = new Float32Array(n);
  const scala = scalaDi(analisi.umore);
  const radice = radiceDi(analisi.umore);
  const prog = progressione(analisi.umore);
  const kickBuf = kick();
  const hatChiuso = hat(false, rng);
  const hatAperto = hat(true, rng);
  const rullo = rullante(rng);
  const scattoBuf = scatto(rng);
  const kickTempi = [];

  function scenaA(t) {
    for (const s of analisi.scene) {
      if (t >= s.inizio && t < s.fine) return s;
    }
    return analisi.scene[analisi.scene.length - 1];
  }

  function energia(sc) {
    const locale = clamp(sc.movimento * 8 + (sc.fine - sc.inizio < 1 ? 0.35 : 0), 0, 1);
    return clamp(Math.max(locale, analisi.energia * 0.4), 0, 1);
  }

  function accordo(sc) {
    const idx = Math.max(0, analisi.scene.indexOf(sc));
    let nAcc = idx;
    if (sc.luminosita > analisi.luminosita + 0.22) nAcc += 1;
    if (sc.luminosita < analisi.luminosita - 0.18) nAcc += 2;
    return prog[((nAcc % prog.length) + prog.length) % prog.length];
  }

  function freq(grado, ottava) {
    const g = grado + ottava * 7;
    const ott = Math.floor(g / 7);
    const idx = ((g % 7) + 7) % 7;
    const semi = scala[idx] + ott * 12;
    return radice * 2 ** (semi / 12);
  }

  function somma(L, R, start, mono, gain, pan) {
    if (!mono || gain <= 0) return;
    const i0 = Math.floor(start * SR);
    const gL = (pan <= 0 ? 1 : 1 - pan) * gain;
    const gR = (pan >= 0 ? 1 : 1 + pan) * gain;
    const fino = Math.min(mono.length, n - i0);
    for (let i = Math.max(0, -i0); i < fino; i++) {
      L[i0 + i] += mono[i] * gL;
      R[i0 + i] += mono[i] * gR;
    }
  }

  for (let i = 0, t = 0; t < durata - 0.02; i++, t = i * beat) {
    const sc = scenaA(Math.min(t, durata - 0.001));
    const e = energia(sc);
    const nelBattuta = i % 4;
    if (nelBattuta === 0 || (e > 0.34 && nelBattuta === 2) || e > 0.72) {
      const vel = nelBattuta === 0 ? 0.42 + e * 0.28 : 0.28 + e * 0.22;
      somma(drumL, drumR, t, kickBuf, vel, 0);
      kickTempi.push(t);
    }
    if (e > 0.38 && (nelBattuta === 1 || nelBattuta === 3)) {
      somma(drumL, drumR, t, rullo, 0.18 + e * 0.16 + sc.luminosita * 0.08, 0.05);
    }
    if (e > 0.42) {
      somma(drumL, drumR, t + beat * 0.5, e > 0.7 ? hatAperto : hatChiuso, 0.12 + sc.luminosita * 0.1, 0.15);
    }
    if (e > 0.62) {
      somma(drumL, drumR, t, hatChiuso, 0.08, -0.1);
    }
  }

  for (const taglio of analisi.tagli) {
    const guadagno = 0.12 + Math.min(0.22, taglio.punteggio * 0.2);
    somma(drumL, drumR, taglio.tempo, scattoBuf, guadagno, 0);
  }

  for (const sc of analisi.scene) {
    const len = sc.fine - sc.inizio;
    const e = energia(sc);
    const chord = accordo(sc);
    if (len < 0.85) {
      chord.forEach((grado, k) => {
        somma(harmL, harmR, sc.inizio, stab(freq(grado, 1)), 0.16 + sc.luminosita * 0.08, (k - 1) * 0.35);
      });
    } else {
      chord.forEach((grado, k) => {
        const voce = pad(freq(grado, 1), len, rng);
        somma(harmL, harmR, sc.inizio, voce, 0.11 + (1 - e) * 0.05, (k - 1) * 0.4);
      });
    }

    const passoBasso = e > 0.55 ? beat : beat * 2;
    for (let t = 0; t < durata - 0.05; t += passoBasso) {
      if (t < sc.inizio || t >= sc.fine) continue;
      const indice = Math.round(t / passoBasso);
      const grado = indice % 2 === 0 ? chord[0] : chord[2] ?? chord[0];
      const nd = Math.min(passoBasso * 0.92, e > 0.6 ? beat * 0.7 : beat * 1.5);
      somma(harmL, harmR, t, basso(freq(grado, 0), nd), 0.34 + e * 0.08, 0);
    }

    const abbastanzaViva = sc.luminosita > 0.18 || sc.movimento > 0.025;
    if (abbastanzaViva && len > 0.45) {
      const ottavi = beat / 2;
      const densita = sc.luminosita > 0.55 || e > 0.55 ? 1 : 2;
      const motivo = [0, 2, 4, 2, 7, 4, 5, 2];
      const ottava = sc.luminosita > 0.62 ? 2 : 1;
      let passo = 0;
      for (let t = sc.inizio + ottavi * 0.5; t < sc.fine - 0.06; t += ottavi * densita) {
        const grado = passo === 0 ? chord[0] : motivo[passo % motivo.length];
        const pan = passo % 2 === 0 ? -0.22 : 0.22;
        const vel = 0.1 + sc.luminosita * 0.08;
        somma(harmL, harmR, t, nota(freq(grado, ottava), ottavi * densita * 0.86), vel, pan);
        passo += 1;
      }
    }
  }

  sidechain(harmL, harmR, kickTempi);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = harmL[i] * 0.95 + drumL[i] * 0.9;
    R[i] = harmR[i] * 0.95 + drumR[i] * 0.9;
  }
  let picco = 0;
  for (let i = 0; i < n; i++) picco = Math.max(picco, Math.abs(L[i]), Math.abs(R[i]));
  if (picco > 0.95) {
    const g = 0.95 / picco;
    for (let i = 0; i < n; i++) {
      L[i] *= g;
      R[i] *= g;
    }
  }
  limita(L, R, 1.05);
  return { L, R };
}

function scalaDi(umore) {
  if (umore === 'luminoso') return [0, 2, 4, 5, 7, 9, 11];
  if (umore === 'scuro') return [0, 2, 3, 5, 7, 8, 10];
  return [0, 2, 3, 5, 7, 9, 10];
}

function radiceDi(umore) {
  if (umore === 'luminoso') return 130.81;
  if (umore === 'scuro') return 110;
  return 116.54;
}

function progressione(umore) {
  if (umore === 'luminoso') return [[0, 2, 4], [4, 6, 1], [3, 5, 0], [0, 2, 4]];
  if (umore === 'scuro') return [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]];
  return [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]];
}

function kick() {
  const n = Math.floor(SR * 0.28);
  const o = new Float32Array(n);
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 48 + 140 * Math.exp(-t * 26);
    fase += (2 * Math.PI * f) / SR;
    const click = Math.exp(-t * 200) * 0.25;
    o[i] = Math.sin(fase) * Math.exp(-t * 9) * 0.95 + (i % 2 === 0 ? click : -click * 0.3);
  }
  return o;
}

function hat(aperto, rng) {
  const dur = aperto ? 0.16 : 0.045;
  const n = Math.floor(SR * dur);
  const o = new Float32Array(n);
  const hp = new Biquad();
  hp.setHighpass(6500, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = aperto ? Math.exp(-t * 16) : Math.exp(-t * 80);
    o[i] = hp.process(rng() * 2 - 1) * env * 0.55;
  }
  return o;
}

function rullante(rng) {
  const n = Math.floor(SR * 0.18);
  const o = new Float32Array(n);
  const bp = new Biquad();
  bp.setBandpass(1900, 0.9);
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * 186) / SR;
    const corpo = Math.sin(fase) * Math.exp(-t * 22) * 0.45;
    const sabbia = bp.process(rng() * 2 - 1) * Math.exp(-t * 14);
    o[i] = corpo + sabbia * 0.55;
  }
  return o;
}

function scatto(rng) {
  const n = Math.floor(SR * 0.08);
  const o = new Float32Array(n);
  const bp = new Biquad();
  bp.setBandpass(2400, 1.3);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    o[i] = bp.process(rng() * 2 - 1) * Math.exp(-t * 46) * 0.8;
  }
  return o;
}

function nota(freq, dur) {
  const n = Math.max(1, Math.floor(SR * dur));
  const o = new Float32Array(n);
  let fase = 0;
  const att = Math.min(0.015, dur * 0.25);
  const rel = Math.min(0.05, dur * 0.35);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * freq) / SR;
    const x = (fase / (2 * Math.PI)) % 1;
    const tri = 1 - 4 * Math.abs(x - 0.5);
    let env = 1;
    if (t < att) env = t / att;
    else if (t > dur - rel) env = Math.max(0, (dur - t) / rel);
    o[i] = (Math.sin(fase) * 0.65 + tri * 0.35) * env;
  }
  return o;
}

function basso(freq, dur) {
  const n = Math.max(1, Math.floor(SR * dur));
  const o = new Float32Array(n);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += (2 * Math.PI * freq) / SR;
    p2 += (2 * Math.PI * freq * 2) / SR;
    const saw = ((p2 / Math.PI) % 2) - 1;
    const env = Math.exp(-t * 2.6) * (t < 0.008 ? t / 0.008 : 1);
    o[i] = (Math.sin(p1) * 0.82 + saw * 0.1) * env;
  }
  return o;
}

function pad(freq, dur, rng) {
  const coda = 0.12;
  const n = Math.max(1, Math.floor(SR * (dur + coda)));
  const o = new Float32Array(n);
  let p1 = rng() * 6;
  let p2 = rng() * 6;
  const f2 = freq * 1.0045;
  const att = 0.11;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += (2 * Math.PI * freq) / SR;
    p2 += (2 * Math.PI * f2) / SR;
    let env = 1;
    if (t < att) env = t / att;
    if (t > dur) env = Math.max(0, 1 - (t - dur) / coda);
    env *= 0.9 + 0.1 * Math.sin(2 * Math.PI * 0.12 * t);
    o[i] = (Math.sin(p1) + Math.sin(p2)) * 0.5 * env;
  }
  return o;
}

function stab(freq) {
  const dur = 0.34;
  const n = Math.floor(SR * dur);
  const o = new Float32Array(n);
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 7.5) * (t < 0.008 ? t / 0.008 : 1);
    o[i] = Math.sin(fase) * env;
  }
  return o;
}

function sidechain(L, R, tempi) {
  const hits = [...tempi].sort((a, b) => a - b);
  let e = 0;
  let k = 0;
  const decay = Math.exp(-1 / (SR * 0.15));
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    while (k < hits.length && hits[k] <= t) {
      e = 1;
      k += 1;
    }
    const g = 1 - 0.4 * e;
    L[i] *= g;
    R[i] *= g;
    e *= decay;
  }
}

module.exports = { generaMusica };
