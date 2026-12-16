const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SR, creaRng, round3, clamp } = require('./dsp');
const { analizza } = require('./analisi');
const { genera, CATALOGO } = require('./sfx');
const { generaMusica } = require('./musica');
const { scriviWav, calcolaPicchi, picchiDaFile } = require('./wav');
const { run } = require('./proc');

async function creaProgetto({ videoPath, dir }) {
  fs.mkdirSync(dir, { recursive: true });
  console.log('Quadro: analisi del video');
  const analisi = await analizza(videoPath);
  const originale = path.join(dir, 'originale.wav');
  const haAudio = await estraiOriginale(videoPath, originale, analisi.durata, analisi.haAudio);
  const rng = creaRng(hashSeed(analisi));
  const rngSpazio = creaRng((hashSeed(analisi) ^ 0x9e3779b9) >>> 0);
  let fileN = 1;
  let tracciaN = 1;
  const ambienti = [];
  const effetti = [];
  const conteggi = { impatti: 0, whoosh: 0, salite: 0, passi: 0, ambienti: 0 };

  function scriviSuono(tipo, opzioni) {
    const buf = genera(tipo, { ...opzioni, rng });
    const file = `suono-${String(fileN).padStart(2, '0')}.wav`;
    fileN += 1;
    const durata = scriviWav(path.join(dir, file), buf.L, buf.R);
    return { file, durata, picchi: calcolaPicchi(buf.L, buf.R) };
  }

  function nuovaTraccia(partial) {
    tracciaN += 1;
    return {
      id: partial.id || `tr-${tracciaN}`,
      nome: partial.nome,
      tipo: partial.tipo,
      sottotipo: partial.sottotipo || '',
      volume: partial.volume,
      pan: partial.pan || 0,
      muto: false,
      solo: false,
      clips: partial.clips,
    };
  }

  function piazzaEffetto(tipo, ancora, volume, pan) {
    const vol = round3(clamp(volume * (0.96 + rngSpazio() * 0.08), 0.12, 0.58));
    const p = clamp(pan + (rngSpazio() * 2 - 1) * 0.04, -0.8, 0.8);
    const suono = scriviSuono(tipo, {});
    const atterra = tipo.startsWith('whoosh') ? 0.84 : tipo === 'salita' ? 0.97 : 0.015;
    let inizio = ancora - suono.durata * atterra;
    let trimIn = 0;
    if (inizio < 0) {
      trimIn = -inizio;
      inizio = 0;
    }
    if (trimIn >= suono.durata - 0.04) return;
    const nome = CATALOGO[tipo].nome;
    effetti.push(nuovaTraccia({
      nome: `${nome} · ${formatta(ancora)}`,
      tipo: 'effetto',
      sottotipo: tipo,
      volume: vol,
      pan: round3(p),
      clips: [creaClip({
        nome,
        inizio,
        trimIn,
        trimOut: suono.durata,
        sorgente: suono.file,
        durata: suono.durata,
        picchi: suono.picchi,
        ancora,
      })],
    }));
  }

  const infoOrig = picchiDaFile(originale);
  const tracciaOriginale = nuovaTraccia({
    id: 'originale',
    nome: 'Audio originale',
    tipo: 'originale',
    volume: 0.8,
    clips: [creaClip({
      id: 'clip-originale',
      nome: haAudio ? 'Audio originale' : 'Silenzio: il video non ha audio',
      inizio: 0,
      sorgente: 'originale.wav',
      durata: infoOrig.durata,
      trimOut: Math.min(infoOrig.durata, analisi.durata),
      picchi: infoOrig.picchi,
      ancora: 0,
    })],
  });

  for (const sc of analisi.scene) {
    const len = sc.fine - sc.inizio;
    if (len < 0.4 || conteggi.ambienti >= 8) continue;
    const tipo = `ambiente_${scegliAmbiente(sc)}`;
    const suono = scriviSuono(tipo, { durata: len });
    const nome = CATALOGO[tipo].nome;
    ambienti.push(nuovaTraccia({
      nome: `${nome} · ${formatta(sc.inizio)}`,
      tipo: 'ambiente',
      sottotipo: tipo,
      volume: volumeAmbiente(tipo, rngSpazio),
      clips: [creaClip({
        nome,
        inizio: sc.inizio,
        sorgente: suono.file,
        durata: suono.durata,
        picchi: suono.picchi,
        ancora: sc.inizio,
      })],
    }));
    conteggi.ambienti += 1;
  }

  const taglioForte = analisi.tagli.reduce((best, t) => (!best || t.punteggio > best.punteggio ? t : best), null);
  const taglioWhoosh = analisi.tagli.find((t) => {
    const dopo = analisi.scene.find((s) => s.inizio >= t.tempo - 0.08);
    return dopo && dopo.movimento > 0.04;
  }) || taglioForte;

  for (const taglio of analisi.tagli) {
    const prima = campioneVicino(analisi.campioni, taglio.tempo, -1);
    const dopo = campioneVicino(analisi.campioni, taglio.tempo, 1);
    const salto = (dopo ? dopo.luminosita : 0.4) - (prima ? prima.luminosita : 0.4);
    const moto = Math.max(prima ? prima.movimento : 0, dopo ? dopo.movimento : 0);
    let tipo = 'impatto_morbido';
    if (salto < -0.18) tipo = 'impatto_basso';
    else if (salto > 0.18) tipo = 'impatto_chiaro';
    else if (moto > 0.2 && Math.abs(salto) < 0.12) tipo = 'whoosh';
    else if (taglio.punteggio > 0.65) tipo = 'impatto_duro';
    const pan = conteggi.impatti % 2 === 0 ? -0.24 : 0.26;
    const vicino = analisi.tagli.some((t) => t !== taglio && Math.abs(t.tempo - taglio.tempo) < 0.45);
    const vicinanza = vicino ? 0.82 : 1;
    if (tipo === 'whoosh') {
      piazzaEffetto(tipo, taglio.tempo, 0.38 * vicinanza, pan);
      conteggi.whoosh += 1;
    } else {
      const base = tipo === 'impatto_basso' ? 0.5 : 0.46;
      piazzaEffetto(tipo, taglio.tempo, base * vicinanza, pan);
      conteggi.impatti += 1;
    }
    if (taglioWhoosh && taglio === taglioWhoosh && tipo !== 'whoosh') {
      piazzaEffetto('whoosh', taglio.tempo, 0.3 * vicinanza, -0.38);
      conteggi.whoosh += 1;
    }
    if (taglioForte && taglio === taglioForte && taglio.tempo > 0.5) {
      piazzaEffetto('salita', taglio.tempo, 0.32, 0);
      conteggi.salite += 1;
    }
  }

  const passi = [];
  for (const sc of analisi.scene) {
    const len = sc.fine - sc.inizio;
    const tempi = [];
    if (sc.movimento > 0.045 && len > 0.5) {
      const passo = clamp(0.46 - sc.movimento * 1.2, 0.24, 0.5);
      for (let t = sc.inizio + 0.22; t < sc.fine - 0.16; t += passo) tempi.push(t);
    } else if (sc.movimento > 0.008 && len > 0.8) {
      tempi.push(sc.inizio + Math.min(0.45, len * 0.35), sc.inizio + len * 0.68);
    }
    for (const t of tempi) {
      if (passi.length >= 14) break;
      if (analisi.tagli.some((x) => Math.abs(x.tempo - t) < 0.16)) continue;
      if (passi.some((c) => Math.abs(c.ancora - t) < 0.12)) continue;
      const tipo = sc.movimento > 0.05 ? 'passo' : 'passo_leggero';
      const suono = scriviSuono(tipo, {});
      passi.push(creaClip({
        nome: `${CATALOGO[tipo].nome} · ${formatta(t)}`,
        inizio: t,
        sorgente: suono.file,
        durata: suono.durata,
        picchi: suono.picchi,
        ancora: t,
      }));
    }
  }
  conteggi.passi = passi.length;
  const tracciaPassi = passi.length
    ? [nuovaTraccia({
      nome: 'Passi',
      tipo: 'effetto',
      sottotipo: 'passo',
      volume: 0.46,
      clips: passi,
    })]
    : [];

  console.log(`Quadro: musica a ${analisi.bpm} BPM, umore ${analisi.umore}`);
  const musicaBuf = generaMusica(analisi, rng);
  const durMusica = scriviWav(path.join(dir, 'musica.wav'), musicaBuf.L, musicaBuf.R);
  const tracciaMusica = nuovaTraccia({
    id: 'musica',
    nome: 'Musica',
    tipo: 'musica',
    sottotipo: 'musica',
    volume: 0.58,
    clips: [creaClip({
      id: 'clip-musica',
      nome: `Musica · ${analisi.bpm} BPM`,
      inizio: 0,
      sorgente: 'musica.wav',
      durata: durMusica,
      picchi: calcolaPicchi(musicaBuf.L, musicaBuf.R, 200),
      ancora: 0,
    })],
  });

  const sintesi = testoSintesi(analisi, conteggi, haAudio);
  return {
    master: 0.9,
    analisi: {
      durata: round3(analisi.durata),
      fps: analisi.fps,
      larghezza: analisi.larghezza,
      altezza: analisi.altezza,
      haAudio,
      tagli: analisi.tagli,
      scene: analisi.scene,
      bpm: analisi.bpm,
      umore: analisi.umore,
      energia: analisi.energia,
      luminosita: analisi.luminosita,
      sintesi,
    },
    tracce: [tracciaOriginale, tracciaMusica, ...ambienti, ...effetti, ...tracciaPassi],
  };
}

function creaClip(c) {
  const durata = c.durata;
  const trimOut = c.trimOut != null ? c.trimOut : durata;
  return {
    id: c.id || `c-${crypto.randomBytes(4).toString('hex')}`,
    nome: c.nome,
    inizio: round3(Math.max(0, c.inizio || 0)),
    trimIn: round3(Math.max(0, c.trimIn || 0)),
    trimOut: round3(trimOut),
    durataSorgente: round3(durata),
    sorgente: c.sorgente,
    origine: 'progetto',
    picchi: c.picchi,
    ancora: round3(c.ancora != null ? c.ancora : c.inizio || 0),
  };
}

function volumeAmbiente(tipo, rngSpazio) {
  let base = 0.26;
  if (tipo === 'ambiente_moto') base = 0.18;
  else if (tipo === 'ambiente_aria' || tipo === 'ambiente_teso') base = 0.2;
  else if (tipo === 'ambiente_cupo') base = 0.24;
  return round3(clamp(base * (0.96 + rngSpazio() * 0.08), 0.1, 0.32));
}

function scegliAmbiente(sc) {
  if (sc.luminosita < 0.22 && sc.movimento < 0.03) return 'cupo';
  if (sc.luminosita < 0.38 && sc.movimento >= 0.03) return 'teso';
  if (sc.movimento > 0.05) return 'moto';
  if (sc.luminosita > 0.55) return 'aria';
  return 'stanza';
}

function campioneVicino(campioni, tempo, direzione) {
  let best = null;
  for (const c of campioni) {
    if (direzione < 0 && c.tempo <= tempo - 0.05 && c.tempo >= tempo - 0.55) {
      if (!best || c.tempo > best.tempo) best = c;
    }
    if (direzione > 0 && c.tempo >= tempo + 0.05 && c.tempo <= tempo + 0.55) {
      if (!best || c.tempo < best.tempo) best = c;
    }
  }
  return best;
}

function testoSintesi(analisi, conteggi, haAudio) {
  const frase = {
    scuro: 'L’umore è scuro: la musica sta in minore, con bordoni lunghi e poca melodia nelle scene ferme.',
    luminoso: 'L’umore è luminoso: la musica sta in maggiore, più aperta e ritmica.',
    sospeso: 'L’umore è sospeso: un modo dorico, più pieno dove la scena è luminosa o in movimento e più raro dove è buia.',
  }[analisi.umore];
  const audio = haAudio
    ? 'L’audio originale del video è conservato sulla sua traccia.'
    : 'Il video non aveva audio: la traccia originale è silenzio.';
  return `Trovati ${analisi.tagli.length} tagli e ${analisi.scene.length} scene. Il tempo di ${analisi.bpm} BPM segue l’intervallo mediano tra i tagli, riportato tra 74 e 148. ${frase} Effetti piazzati: ${conteggi.impatti} impatti, ${conteggi.whoosh} whoosh, ${conteggi.salite} salite, ${conteggi.passi} passi, ${conteggi.ambienti} ambienti. ${audio}`;
}

function formatta(t) {
  return `${t.toFixed(1)}s`;
}

function hashSeed(analisi) {
  const s = `${analisi.durata.toFixed(3)}|${analisi.tagli.map((t) => t.tempo).join(',')}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

async function estraiOriginale(video, dest, durata, haAudio) {
  if (haAudio) {
    try {
      await run('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-i', video, '-vn', '-ac', '2', '-ar', String(SR), '-c:a', 'pcm_s16le', dest,
      ]);
      return true;
    } catch (err) {
      console.error('Estrazione audio fallita, uso il silenzio:', err.message);
    }
  }
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `anullsrc=r=${SR}:cl=stereo`,
    '-t', durata.toFixed(3),
    '-c:a', 'pcm_s16le', dest,
  ]);
  return false;
}

module.exports = { creaProgetto };
