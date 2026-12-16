const fs = require('fs');
const path = require('path');
const { run } = require('./proc');

async function esporta({ progetto, dir, libreriaDir, formato }) {
  const durata = Number(progetto.analisi && progetto.analisi.durata);
  if (!Number.isFinite(durata) || durata <= 0) throw new Error('Durata del progetto non valida.');
  const master = num(progetto.master, 0.9, 0, 1.5);
  const tracce = progetto.tracce || [];
  const qualcheSolo = tracce.some((t) => t.solo);
  const attivi = [];
  for (const tr of tracce) {
    if (tr.muto) continue;
    if (qualcheSolo && !tr.solo) continue;
    const vol = num(tr.volume, 1, 0, 1.5) * master;
    if (vol <= 0.0001) continue;
    const pan = num(tr.pan, 0, -1, 1);
    for (const c of tr.clips || []) {
      const trimIn = num(c.trimIn, 0, 0, 24 * 3600);
      let trimOut = num(c.trimOut, trimIn + 0.05, 0, 24 * 3600);
      if (trimOut < trimIn + 0.02) trimOut = trimIn + 0.02;
      attivi.push({
        sorgente: risolvi(dir, libreriaDir, c),
        trimIn,
        trimOut,
        inizio: num(c.inizio, 0, 0, 24 * 3600),
        vol,
        pan,
      });
    }
  }

  const wav = path.join(dir, 'export-mix.wav');
  if (!attivi.length) await silenzio(wav, durata);
  else await mixWav(attivi, wav, durata);

  if (formato === 'mp4') {
    const video = path.join(dir, progetto.videoFile);
    if (!fs.existsSync(video)) throw new Error('Video originale non trovato.');
    const out = path.join(dir, 'export.mp4');
    await mux(video, wav, out);
    return { file: out, mime: 'video/mp4', nome: 'quadro-video.mp4' };
  }
  return { file: wav, mime: 'audio/wav', nome: 'quadro-mix.wav' };
}

function risolvi(dir, libreriaDir, clip) {
  const base = path.basename(String(clip.sorgente || ''));
  if (!/^[a-zA-Z0-9._-]+$/.test(base)) throw new Error('Nome del file audio non valido.');
  const cartella = clip.origine === 'libreria' ? libreriaDir : dir;
  const full = path.resolve(cartella, base);
  const root = path.resolve(cartella);
  if (!full.startsWith(root + path.sep)) throw new Error('Percorso audio non consentito.');
  if (!fs.existsSync(full)) throw new Error(`Manca il file audio «${base}».`);
  return full;
}

async function mixWav(clips, out, durata) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin'];
  for (const c of clips) args.push('-i', c.sorgente);
  const filtri = [];
  const etichette = [];
  clips.forEach((c, i) => {
    const ms = Math.max(0, Math.round(c.inizio * 1000));
    const gL = c.pan <= 0 ? 1 : 1 - c.pan;
    const gR = c.pan >= 0 ? 1 : 1 + c.pan;
    const delay = ms > 0 ? `,adelay=${ms}|${ms}` : '';
    filtri.push(
      `[${i}:a]aformat=sample_fmts=s16:sample_rates=44100:channel_layouts=stereo,atrim=start=${fmt(c.trimIn)}:end=${fmt(c.trimOut)},asetpts=PTS-STARTPTS${delay},volume=${fmt(c.vol)},pan=stereo|c0=${coeff(gL, 'c0')}|c1=${coeff(gR, 'c1')}[a${i}]`,
    );
    etichette.push(`[a${i}]`);
  });
  let mix = etichette[0];
  if (clips.length > 1) {
    filtri.push(`${etichette.join('')}amix=inputs=${clips.length}:normalize=0:duration=longest:dropout_transition=0[mix]`);
    mix = '[mix]';
  }
  filtri.push(`${mix}alimiter=limit=0.97:level=false:attack=1:latency=1,apad=whole_dur=${fmt(durata)},atrim=0:${fmt(durata)}[out]`);
  args.push('-filter_complex', filtri.join(';'), '-map', '[out]', '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', out);
  await run('ffmpeg', args);
}

async function silenzio(out, durata) {
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    '-t', fmt(durata), '-c:a', 'pcm_s16le', out,
  ]);
}

async function mux(video, wav, out) {
  const base = [
    '-y', '-hide_banner', '-loglevel', 'error', '-nostdin',
    '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0',
  ];
  try {
    await run('ffmpeg', [...base, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
  } catch (err) {
    console.error('Copia del video non riuscita, ricodifico:', err.message);
    await run('ffmpeg', [
      ...base,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out,
    ]);
  }
}

async function convertiInWav(input, dest) {
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error', '-nostdin',
    '-i', input, '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', dest,
  ]);
}

function coeff(gain, canale) {
  if (Math.abs(gain - 1) < 1e-6) return canale;
  return `${fmt(gain)}*${canale}`;
}

function fmt(n) {
  return (Math.round(n * 1e6) / 1e6).toString();
}

function num(n, def, min, max) {
  const x = Number(n);
  if (!Number.isFinite(x)) return def;
  return Math.min(max, Math.max(min, x));
}

module.exports = { esporta, convertiInWav, num };
