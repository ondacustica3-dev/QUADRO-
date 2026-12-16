const { round3, clamp } = require('./dsp');
const { run } = require('./proc');

async function analizza(videoPath) {
  const info = await probe(videoPath);
  const tagli = await rilevaTagli(videoPath, info.durata);
  const campioni = await campiona(videoPath, info.durata);
  const scene = costruisciScene(info.durata, tagli, campioni);
  const luminosita = mediaPesata(scene, 'luminosita');
  const movimento = mediaPesata(scene, 'movimento');
  const bpm = calcolaBpm(tagli, info.durata);
  let umore = 'sospeso';
  if (luminosita < 0.32) umore = 'scuro';
  else if (luminosita > 0.55) umore = 'luminoso';
  const densitaTagli = tagli.length / Math.max(info.durata, 0.5);
  const energia = round3(clamp(movimento * 6 + Math.min(0.35, densitaTagli * 0.45), 0, 1));
  return {
    ...info,
    tagli,
    campioni,
    scene,
    bpm,
    umore,
    energia,
    luminosita: round3(luminosita),
    movimento: round3(movimento),
  };
}

async function probe(videoPath) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    videoPath,
  ]);
  let json;
  try {
    json = JSON.parse(stdout.toString());
  } catch {
    throw new Error('ffprobe non ha restituito i dati del video.');
  }
  const video = (json.streams || []).find((s) => s.codec_type === 'video');
  if (!video) throw new Error('Il file non contiene una traccia video.');
  const audio = (json.streams || []).find((s) => s.codec_type === 'audio');
  const durata = parseFloat(json.format && json.format.duration);
  if (!Number.isFinite(durata) || durata <= 0.05) {
    throw new Error('Durata del video non leggibile.');
  }
  if (durata > 15 * 60) {
    throw new Error('Questa versione accetta video fino a 15 minuti.');
  }
  return {
    durata,
    fps: round3(parseFps(video.avg_frame_rate || video.r_frame_rate)),
    larghezza: video.width || 0,
    altezza: video.height || 0,
    haAudio: Boolean(audio),
  };
}

function parseFps(s) {
  if (!s || s === '0/0') return 25;
  const [a, b] = String(s).split('/').map(Number);
  if (!b) return a || 25;
  return a / b;
}

async function rilevaTagli(videoPath, durata) {
  const { stderr } = await run('ffmpeg', [
    '-hide_banner',
    '-nostdin',
    '-i', videoPath,
    '-filter:v', "select='gt(scene,0.30)',metadata=print",
    '-an',
    '-f', 'null',
    '-',
  ]);
  const tagli = [];
  let ultimoTempo = null;
  const righe = stderr.split(/\r?\n|\r/);
  for (const riga of righe) {
    const tm = riga.match(/pts_time:([0-9.]+)/);
    if (tm) ultimoTempo = parseFloat(tm[1]);
    const sm = riga.match(/lavfi\.scene_score=([0-9.]+)/);
    if (sm && ultimoTempo != null) {
      const punteggio = parseFloat(sm[1]);
      if (ultimoTempo > 0.12 && ultimoTempo < durata - 0.05 && punteggio >= 0.3) {
        tagli.push({ tempo: round3(ultimoTempo), punteggio: round3(punteggio) });
      }
      ultimoTempo = null;
    }
  }
  tagli.sort((a, b) => a.tempo - b.tempo);
  const fusi = [];
  for (const t of tagli) {
    const prev = fusi[fusi.length - 1];
    if (prev && t.tempo - prev.tempo < 0.12) {
      if (t.punteggio > prev.punteggio) fusi[fusi.length - 1] = t;
    } else {
      fusi.push(t);
    }
  }
  if (fusi.length > 24) {
    const migliori = [...fusi].sort((a, b) => b.punteggio - a.punteggio).slice(0, 24);
    migliori.sort((a, b) => a.tempo - b.tempo);
    return migliori;
  }
  return fusi;
}

async function campiona(videoPath, durata) {
  const fps = durata > 180 ? 4 : durata > 60 ? 6 : 8;
  const w = 64;
  const h = 36;
  const { stdout } = await run('ffmpeg', [
    '-hide_banner',
    '-loglevel', 'error',
    '-nostdin',
    '-i', videoPath,
    '-vf', `fps=${fps},scale=${w}:${h}:flags=area,format=gray`,
    '-f', 'rawvideo',
    '-pix_fmt', 'gray',
    'pipe:1',
  ]);
  const frame = w * h;
  const n = Math.floor(stdout.length / frame);
  const campioni = [];
  let prev = null;
  for (let i = 0; i < n; i++) {
    const off = i * frame;
    let somma = 0;
    let diff = 0;
    const cur = Buffer.from(stdout.subarray(off, off + frame));
    for (let p = 0; p < frame; p++) {
      somma += cur[p];
      if (prev) diff += Math.abs(cur[p] - prev[p]);
    }
    campioni.push({
      tempo: round3(i / fps),
      luminosita: somma / frame / 255,
      movimento: prev ? diff / frame / 255 : 0,
    });
    prev = cur;
  }
  return campioni;
}

function costruisciScene(durata, tagli, campioni) {
  const punti = [0, ...tagli.map((t) => t.tempo), durata];
  const scene = [];
  for (let i = 0; i < punti.length - 1; i++) {
    const inizio = punti[i];
    const fine = punti[i + 1];
    if (fine - inizio < 0.05) continue;
    let uso = campioni.filter((c) => c.tempo >= inizio + 0.12 && c.tempo < fine - 0.08);
    if (!uso.length) uso = campioni.filter((c) => c.tempo >= inizio && c.tempo < fine);
    scene.push({
      inizio: round3(inizio),
      fine: round3(fine),
      luminosita: round3(media(uso.map((c) => c.luminosita))),
      movimento: round3(media(uso.map((c) => c.movimento))),
    });
  }
  if (!scene.length) {
    scene.push({ inizio: 0, fine: round3(durata), luminosita: 0.4, movimento: 0 });
  }
  return scene;
}

function calcolaBpm(tagli, durata) {
  const tempi = [0, ...tagli.map((t) => t.tempo), durata];
  const intervalli = [];
  for (let i = 1; i < tempi.length; i++) {
    const g = tempi[i] - tempi[i - 1];
    if (g >= 0.4) intervalli.push(g);
  }
  if (!intervalli.length) return 92;
  intervalli.sort((a, b) => a - b);
  const mediana = intervalli[Math.floor(intervalli.length / 2)];
  let bpm = 60 / mediana;
  while (bpm < 74) bpm *= 2;
  while (bpm > 148) bpm /= 2;
  return Math.round(bpm);
}

function mediaPesata(scene, campo) {
  let s = 0;
  let w = 0;
  for (const sc of scene) {
    const len = Math.max(0, sc.fine - sc.inizio);
    s += sc[campo] * len;
    w += len;
  }
  return w ? s / w : 0;
}

function media(vals) {
  if (!vals.length) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

module.exports = { analizza };
