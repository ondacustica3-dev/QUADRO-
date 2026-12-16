const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { istantePicco } = require('../lib/wav');
const { run } = require('../lib/proc');

const ROOT = path.join(__dirname, '..');
const PORT = 4291;
const BASE = `http://127.0.0.1:${PORT}`;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function attendiServer(child) {
  const inizio = Date.now();
  let log = '';
  child.stdout.on('data', (d) => { log += d.toString(); });
  child.stderr.on('data', (d) => { log += d.toString(); });
  while (Date.now() - inizio < 30000) {
    if (child.exitCode != null) throw new Error(`Il server è uscito\n${log}`);
    try {
      const res = await fetch(`${BASE}/api/salute`);
      if (res.ok) return;
    } catch { /* non ancora in ascolto */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timeout avvio server\n${log}`);
}

async function main() {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  try {
    await attendiServer(child);
    const videoRes = await fetch(`${BASE}/api/video-prova`);
    assert(videoRes.ok, 'video di prova non generato');
    const videoBuf = Buffer.from(await videoRes.arrayBuffer());
    const fd = new FormData();
    fd.set('video', new File([videoBuf], 'video-di-prova.mp4', { type: 'video/mp4' }));
    const res = await fetch(`${BASE}/api/progetti`, {
      method: 'POST',
      body: fd,
      signal: AbortSignal.timeout(120000),
    });
    const progetto = await res.json();
    if (!res.ok) throw new Error(progetto.errore || 'generazione fallita');

    const { analisi, tracce } = progetto;
    console.log(JSON.stringify({
      durata: analisi.durata,
      bpm: analisi.bpm,
      umore: analisi.umore,
      energia: analisi.energia,
      tagli: analisi.tagli,
      scene: analisi.scene,
      tracce: tracce.map((t) => ({
        nome: t.nome,
        tipo: t.tipo,
        sottotipo: t.sottotipo,
        clips: t.clips.map((c) => ({ inizio: c.inizio, ancora: c.ancora, dur: c.durataSorgente })),
      })),
    }, null, 2));

    assert(analisi.tagli.length >= 4, `tagli attesi >= 4, trovati ${analisi.tagli.length}`);
    assert(analisi.scene.length >= 4, `scene attese >= 4, trovate ${analisi.scene.length}`);
    assert(analisi.bpm >= 80 && analisi.bpm <= 120, `BPM inatteso: ${analisi.bpm}`);
    assert(tracce.some((t) => t.tipo === 'originale'), 'manca l’audio originale');
    assert(tracce.some((t) => t.tipo === 'musica'), 'manca la musica');
    assert(tracce.some((t) => t.tipo === 'ambiente'), 'manca un ambiente');
    const passi = tracce.find((t) => t.sottotipo === 'passo');
    assert(passi && passi.clips.length >= 2, 'i passi non sono stati piazzati sul movimento');
    for (const taglio of analisi.tagli) {
      const colpito = tracce.some((t) => t.tipo === 'effetto' && t.sottotipo !== 'passo'
        && t.clips.some((c) => Math.abs(c.ancora - taglio.tempo) < 0.35));
      assert(colpito, `nessun effetto sul taglio a ${taglio.tempo}s`);
    }
    const musica = tracce.find((t) => t.tipo === 'musica');
    assert(Math.abs(musica.clips[0].durataSorgente - analisi.durata) < 0.2, 'la musica non copre il video');
    assert(musica.clips[0].picchi.length > 20, 'manca la forma d’onda della musica');

    const pieno = await esporta(progetto, 'wav');
    const statPieno = istantePicco(pieno);
    assert(Math.abs(statPieno.durata - analisi.durata) < 0.15, `durata WAV ${statPieno.durata}`);
    assert(statPieno.media > 0.01, `il mix è troppo debole (${statPieno.media})`);

    const impatto = tracce.find((t) => t.tipo === 'effetto' && String(t.sottotipo).startsWith('impatto'));
    assert(impatto, 'manca un impatto');
    const solo = structuredClone(progetto);
    for (const t of solo.tracce) {
      t.solo = t.id === impatto.id;
      t.muto = false;
      t.volume = t.id === impatto.id ? 1 : t.volume;
    }
    solo.master = 1;
    solo.tracce.find((t) => t.id === impatto.id).clips[0].inizio = 1;
    solo.tracce.find((t) => t.id === impatto.id).clips[0].trimIn = 0;
    const soloWav = await esporta(solo, 'wav');
    const picco = istantePicco(soloWav);
    console.log('Picco dell’impatto spostato a 1.0s:', picco);
    assert(Math.abs(picco.tempo - 1) < 0.25, `l’impatto non è a 1s (picco a ${picco.tempo.toFixed(3)})`);

    const muto = structuredClone(progetto);
    for (const t of muto.tracce) t.muto = true;
    const mutoWav = await esporta(muto, 'wav');
    const silenzio = istantePicco(mutoWav);
    assert(silenzio.media < 0.002, `il muto non è silenzio (${silenzio.media})`);

    const clip = impatto.clips[0];
    const fdSost = new FormData();
    fdSost.set('traccia', impatto.id);
    fdSost.set('clip', clip.id);
    fdSost.set('libreria', 'impatto_metallo');
    const sost = await fetch(`${BASE}/api/progetti/${progetto.id}/sostituisci`, { method: 'POST', body: fdSost });
    const dopo = await sost.json();
    if (!sost.ok) throw new Error(dopo.errore || 'sostituzione fallita');
    const nuova = dopo.tracce.find((t) => t.id === impatto.id).clips.find((c) => c.id === clip.id);
    assert(nuova.origine === 'libreria' && nuova.sorgente === 'impatto_metallo.wav', 'sostituzione libreria non applicata');

    const mp4 = await esporta(progetto, 'mp4');
    const probe = await run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', mp4]);
    const streams = JSON.parse(probe.stdout.toString()).streams;
    assert(streams.some((s) => s.codec_type === 'video'), 'l’mp4 non ha video');
    assert(streams.some((s) => s.codec_type === 'audio'), 'l’mp4 non ha audio');
    console.log('Prova end-to-end superata.');
  } finally {
    child.kill('SIGTERM');
    if (stderr.trim()) console.error(stderr.slice(-2000));
  }
}

async function esporta(progetto, formato) {
  const res = await fetch(`${BASE}/api/progetti/${progetto.id}/esporta`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ formato, master: progetto.master, tracce: progetto.tracce }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.errore || `export ${formato} fallito`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const file = path.join(ROOT, 'data', progetto.id, formato === 'mp4' ? 'verifica.mp4' : `verifica-${Date.now()}.wav`);
  fs.writeFileSync(file, buf);
  return file;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
