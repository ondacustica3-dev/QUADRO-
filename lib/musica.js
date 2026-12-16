const { SR, clamp, Biquad, limita, creaRng } = require('./dsp');

function generaMusica(analisi, rng) {
  const durata = Math.max(0.05, analisi.durata || 1);
  const bpm = analisi.bpm || 92;
  const beat = 60 / bpm;
  const n = Math.max(1, Math.floor(durata * SR));
  const harmL = new Float32Array(n);
  const harmR = new Float32Array(n);
  const drumL = new Float32Array(n);
  const drumR = new Float32Array(n);
  const scene = analisi.scene && analisi.scene.length
    ? analisi.scene
    : [{ inizio: 0, fine: durata, luminosita: analisi.luminosita || 0.4, movimento: analisi.movimento || 0 }];
  const tagli = analisi.tagli || [];
  const umore = analisi.umore || 'sospeso';
  const luceMedia = analisi.luminosita != null ? analisi.luminosita : 0.4;
  const scelta = creaRng(semeVideo(analisi));
  const scala = scalaDi(umore);
  const radice = radiceDi(umore, scelta);
  const prog = progressione(umore, scelta);
  const motivo = motivoDi(umore, scelta);
  const giro = Math.floor(scelta() * prog.length);
  const grave = luceMedia < 0.34;
  const kickBuf = kick(grave);
  const hatChiuso = hat(false, rng);
  const hatAperto = hat(true, rng);
  const rullo = rullante(rng, luceMedia);
  const scattoBuf = scatto(rng);
  const kickTempi = [];
  const tendeChiaro = scene[scene.length - 1].luminosita - scene[0].luminosita;

  function scenaA(t) {
    for (const s of scene) {
      if (t >= s.inizio && t < s.fine) return s;
    }
    return scene[scene.length - 1];
  }

  function vivace(sc) {
    const len = sc.fine - sc.inizio;
    const moto = clamp((sc.movimento || 0) * 12, 0, 1);
    const luce = clamp(sc.luminosita || 0, 0, 1);
    const breve = len < 0.75 ? 0.28 : 0;
    return clamp(moto * 0.64 + luce * 0.26 + breve, 0, 1);
  }

  function respiro(sc) {
    const posto = durata > 0.2 ? sc.inizio / durata : 0;
    const curva = tendeChiaro >= 0 ? posto : 1 - posto;
    return 0.82 + 0.28 * curva;
  }

  function accordoDi(sc, t) {
    const idx = Math.max(0, scene.indexOf(sc));
    const battute = Math.floor(Math.max(0, t - sc.inizio) / (beat * 4));
    let nAcc = idx + giro + battute;
    if (sc.luminosita > luceMedia + 0.16) nAcc += 1;
    if (sc.luminosita < luceMedia - 0.14) nAcc += 2;
    if ((sc.movimento || 0) > 0.06) nAcc += 1;
    return prog[((nAcc % prog.length) + prog.length) % prog.length];
  }

  function freq(grado, ottava) {
    const g = grado + ottava * 7;
    const ott = Math.floor(g / 7);
    const idx = ((g % 7) + 7) % 7;
    return radice * 2 ** ((scala[idx] + ott * 12) / 12);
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
    const e = vivace(sc);
    const nel = i % 4;
    const g = respiro(sc);
    if (e < 0.12) {
      if (nel === 0 && i % 8 === 0) {
        somma(drumL, drumR, t, kickBuf, 0.14 * g, 0);
        kickTempi.push(t);
      }
      continue;
    }
    if (e < 0.24) {
      if (nel === 0 && i % 4 === 0) {
        somma(drumL, drumR, t, kickBuf, (0.2 + e * 0.2) * g, 0);
        kickTempi.push(t);
      }
      continue;
    }
    if (nel === 0 || (e > 0.48 && nel === 2) || e > 0.82) {
      const vel = (nel === 0 ? 0.36 + e * 0.32 : 0.22 + e * 0.24) * g;
      somma(drumL, drumR, t, kickBuf, vel, 0);
      kickTempi.push(t);
    }
    if (e > 0.36 && (nel === 1 || nel === 3)) {
      somma(drumL, drumR, t, rullo, (0.14 + e * 0.2 + sc.luminosita * 0.08) * g, 0.06);
    }
    if (e > 0.46) {
      const aperto = e > 0.74 && sc.luminosita > 0.4;
      somma(drumL, drumR, t + beat * 0.5, aperto ? hatAperto : hatChiuso, (0.1 + sc.luminosita * 0.12) * g, 0.18);
    }
    if (e > 0.68) somma(drumL, drumR, t, hatChiuso, 0.07 * g, -0.12);
  }

  for (const taglio of tagli) {
    const sc = scenaA(Math.min(taglio.tempo, durata - 0.001));
    const guadagno = (0.1 + Math.min(0.34, (taglio.punteggio || 0.4) * 0.28)) * respiro(sc);
    somma(drumL, drumR, taglio.tempo, scattoBuf, guadagno, 0);
    if (vivace(sc) > 0.4) somma(drumL, drumR, taglio.tempo, kickBuf, 0.16 * guadagno, 0);
  }

  for (const sc of scene) {
    const len = sc.fine - sc.inizio;
    const e = vivace(sc);
    const g = respiro(sc);
    const cupo = sc.luminosita < 0.26 && (sc.movimento || 0) < 0.02;
    const chord0 = accordoDi(sc, sc.inizio);

    if (len < 0.85) {
      chord0.forEach((grado, k) => {
        somma(harmL, harmR, sc.inizio, stab(freq(grado, 1)), (0.12 + sc.luminosita * 0.12) * g, (k - 1) * 0.35);
      });
    } else if (cupo || e < 0.16) {
      const voce = pad(freq(chord0[0], 0), len, rng, true);
      const quinta = pad(freq(chord0[2] ?? chord0[0], 0), len, rng, true);
      somma(harmL, harmR, sc.inizio, voce, 0.2 * g, -0.15);
      somma(harmL, harmR, sc.inizio, quinta, 0.1 * g, 0.2);
      for (let tb = sc.inizio; tb < sc.fine - 0.05; tb += beat * 4) {
        somma(harmL, harmR, tb, basso(freq(chord0[0], 0), Math.min(beat * 3.2, sc.fine - tb)), 0.24 * g, 0);
      }
    } else {
      const passoAccordo = e > 0.62 ? beat * 4 : Math.max(len, beat * 4);
      for (let t = sc.inizio; t < sc.fine - 0.05; t += passoAccordo) {
        const resta = Math.min(passoAccordo, sc.fine - t);
        const chord = accordoDi(sc, t);
        if (e < 0.58) {
          chord.forEach((grado, k) => {
            const voce = pad(freq(grado, 1), resta, rng, sc.luminosita < 0.4);
            somma(harmL, harmR, t, voce, (0.07 + (1 - e) * 0.06) * g, (k - 1) * 0.38);
          });
        }
        const passoBasso = e > 0.58 ? beat : beat * 2;
        for (let tb = t; tb < Math.min(sc.fine, t + passoAccordo) - 0.04; tb += passoBasso) {
          const indice = Math.round(tb / passoBasso);
          const grado = indice % 2 === 0 ? chord[0] : (chord[2] ?? chord[0]);
          const ottavaBasso = sc.luminosita > 0.72 && indice % 4 === 2 ? 1 : 0;
          const nd = Math.min(passoBasso * 0.9, e > 0.65 ? beat * 0.65 : beat * 1.4);
          somma(harmL, harmR, tb, basso(freq(grado, ottavaBasso), nd), (0.28 + e * 0.12) * g, 0);
        }
      }
    }

    const canta = sc.luminosita > 0.22 || (sc.movimento || 0) > 0.02;
    if (canta && len > 0.4 && e >= 0.16) {
      const ottavi = beat / 2;
      const densita = e > 0.58 || sc.luminosita > 0.62 ? 1 : 2;
      const ottava = sc.luminosita > 0.68 ? 2 : 1;
      let passo = 0;
      for (let t = sc.inizio + ottavi * 0.5; t < sc.fine - 0.05; t += ottavi * densita) {
        const chord = accordoDi(sc, t);
        const grado = passo % 4 === 0 ? chord[0] : motivo[passo % motivo.length];
        const pan = passo % 2 === 0 ? -0.28 : 0.28;
        const vel = (0.06 + sc.luminosita * 0.12 + e * 0.06) * g;
        somma(harmL, harmR, t, nota(freq(grado, ottava), ottavi * densita * 0.82), vel, pan);
        passo += 1;
      }
    }
  }

  sidechain(harmL, harmR, kickTempi, kickTempi.length > durata * 0.7 ? 0.46 : 0.2);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = harmL[i] * 0.95 + drumL[i] * 0.9;
    R[i] = harmR[i] * 0.95 + drumR[i] * 0.9;
  }
  let picco = 0;
  for (let i = 0; i < n; i++) picco = Math.max(picco, Math.abs(L[i]), Math.abs(R[i]));
  if (picco > 0.95) {
    const guadagno = 0.95 / picco;
    for (let i = 0; i < n; i++) {
      L[i] *= guadagno;
      R[i] *= guadagno;
    }
  }
  limita(L, R, 1.05);
  return { L, R };
}

function semeVideo(analisi) {
  const scene = analisi.scene || [];
  const tagli = analisi.tagli || [];
  const testo = [
    Number(analisi.durata || 0).toFixed(2),
    analisi.bpm || 0,
    analisi.umore || '',
    Number(analisi.luminosita || 0).toFixed(3),
    Number(analisi.movimento || 0).toFixed(3),
    Number(analisi.energia || 0).toFixed(3),
    tagli.map((t) => `${t.tempo.toFixed(2)}:${Number(t.punteggio || 0).toFixed(2)}`).join(','),
    scene.map((s) => `${s.inizio.toFixed(2)}:${Number(s.luminosita).toFixed(2)}:${Number(s.movimento).toFixed(2)}`).join(','),
  ].join('|');
  let h = 2166136261;
  for (let i = 0; i < testo.length; i++) {
    h ^= testo.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function scalaDi(umore) {
  if (umore === 'luminoso') return [0, 2, 4, 5, 7, 9, 11];
  if (umore === 'scuro') return [0, 2, 3, 5, 7, 8, 10];
  return [0, 2, 3, 5, 7, 9, 10];
}

function radiceDi(umore, rng) {
  const scelte = umore === 'luminoso'
    ? [130.81, 146.83, 164.81, 174.61, 196]
    : umore === 'scuro'
      ? [87.31, 98, 110, 116.54, 123.47]
      : [110, 116.54, 130.81, 138.59, 146.83];
  return scelte[Math.floor(rng() * scelte.length)];
}

function progressione(umore, rng) {
  const tutte = umore === 'luminoso'
    ? [
      [[0, 2, 4], [4, 6, 1], [5, 0, 2], [3, 5, 0]],
      [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]],
      [[0, 2, 4], [5, 0, 2], [1, 3, 5], [4, 6, 1]],
    ]
    : umore === 'scuro'
      ? [
        [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]],
        [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]],
        [[0, 2, 4], [6, 1, 3], [5, 0, 2], [4, 6, 1]],
      ]
      : [
        [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4]],
        [[0, 2, 4], [4, 6, 1], [5, 0, 2], [3, 5, 0]],
        [[0, 2, 4], [6, 1, 3], [3, 5, 0], [4, 6, 1]],
      ];
  return tutte[Math.floor(rng() * tutte.length)];
}

function motivoDi(umore, rng) {
  const passi = umore === 'scuro'
    ? [0, 1, 2, 3, -1, 2, 0, 4]
    : umore === 'luminoso'
      ? [0, 2, 4, 7, 4, 5, 2, 9]
      : [0, 2, 3, 5, 4, 2, 7, 3];
  const start = Math.floor(rng() * 4);
  const out = [];
  for (let i = 0; i < 8; i++) out.push(passi[(start + i) % passi.length]);
  if (rng() < 0.5) out.reverse();
  return out;
}

function kick(grave) {
  const n = Math.floor(SR * 0.28);
  const o = new Float32Array(n);
  let fase = 0;
  const picco = grave ? 96 : 140;
  const fondo = grave ? 40 : 48;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = fondo + picco * Math.exp(-t * 26);
    fase += (2 * Math.PI * f) / SR;
    const click = Math.exp(-t * 200) * 0.25;
    o[i] = Math.sin(fase) * Math.exp(-t * (grave ? 7 : 9)) * 0.95 + (i % 2 === 0 ? click : -click * 0.3);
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

function rullante(rng, luce) {
  const n = Math.floor(SR * 0.18);
  const o = new Float32Array(n);
  const bp = new Biquad();
  const freq = luce > 0.55 ? 2400 : luce < 0.3 ? 1400 : 1900;
  bp.setBandpass(freq, 0.9);
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    fase += (2 * Math.PI * (luce < 0.3 ? 160 : 186)) / SR;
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

function pad(freq, dur, rng, cupo) {
  const coda = 0.12;
  const n = Math.max(1, Math.floor(SR * (dur + coda)));
  const o = new Float32Array(n);
  let p1 = rng() * 6;
  let p2 = rng() * 6;
  const f2 = freq * (cupo ? 1.0025 : 1.006);
  const att = cupo ? 0.2 : 0.11;
  const lp = cupo ? new Biquad() : null;
  if (lp) lp.setLowpass(Math.max(220, freq * 3), 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += (2 * Math.PI * freq) / SR;
    p2 += (2 * Math.PI * f2) / SR;
    let env = 1;
    if (t < att) env = t / att;
    if (t > dur) env = Math.max(0, 1 - (t - dur) / coda);
    env *= 0.9 + 0.1 * Math.sin(2 * Math.PI * (cupo ? 0.06 : 0.12) * t);
    let s = (Math.sin(p1) + Math.sin(p2)) * 0.5 * env;
    if (lp) s = lp.process(s);
    o[i] = s;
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

function sidechain(L, R, tempi, profondita) {
  const hits = [...tempi].sort((a, b) => a - b);
  let e = 0;
  let k = 0;
  const decay = Math.exp(-1 / (SR * 0.15));
  const prof = profondita == null ? 0.4 : profondita;
  for (let i = 0; i < L.length; i++) {
    const t = i / SR;
    while (k < hits.length && hits[k] <= t) {
      e = 1;
      k += 1;
    }
    const g = 1 - prof * e;
    L[i] *= g;
    R[i] *= g;
    e *= decay;
  }
}

module.exports = { generaMusica };
