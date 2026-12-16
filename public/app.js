const RIGA = 118;
const RIGHELLO = 32;

const el = (id) => document.getElementById(id);
const vistaCarica = el('vista-carica');
const vistaMixer = el('vista-mixer');
const anteprima = el('anteprima');
const video = el('video-mixer');
const colTempo = el('col-tempo');
const colNomi = el('col-nomi');
const listaTracce = el('lista-tracce');
const corsie = el('corsie');
const righello = el('righello');
const testina = el('testina');
const nastro = el('nastro');

let fileScelto = null;
let urlLocale = null;
let progetto = null;
let libreria = [];
let audioCtx = null;
let playing = false;
let playStartCtx = 0;
let playStartTime = 0;
let voci = [];
let raf = 0;
let tokenPlay = 0;
let pps = 100;
let selezione = null;
let bersaglio = null;
let timerSalva = 0;
let cacheBuf = new Map();

el('file').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) impostaFile(f);
});

const zona = el('zona');
['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => {
  e.preventDefault();
  zona.classList.add('sopra');
}));
['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => {
  e.preventDefault();
  zona.classList.remove('sopra');
}));
zona.addEventListener('drop', (e) => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) impostaFile(f);
});

el('prova').addEventListener('click', caricaProva);
el('genera').addEventListener('click', genera);
el('nuovo').addEventListener('click', tornaAllInizio);
el('play').addEventListener('click', togglePlay);
el('vai-inizio').addEventListener('click', () => cerca(0, playing));
el('zoom').addEventListener('input', (e) => {
  pps = Number(e.target.value);
  layout();
});
el('master').addEventListener('input', (e) => {
  progetto.master = Number(e.target.value);
  el('master-val').textContent = String(Math.round(progetto.master * 100));
  applicaLivelli();
  salvaDebounce();
});
el('exp-wav').addEventListener('click', () => esporta('wav'));
el('exp-mp4').addEventListener('click', () => esporta('mp4'));
el('chiudi-dialogo').addEventListener('click', () => el('dialogo').close());
el('form-sostituisci').addEventListener('submit', onSostituisci);
righello.addEventListener('pointerdown', (e) => {
  const x = e.clientX - nastro.getBoundingClientRect().left;
  cerca(clamp(x / pps, 0, durata()), playing);
});
colTempo.addEventListener('scroll', () => {
  colNomi.scrollTop = colTempo.scrollTop;
});

document.addEventListener('keydown', (e) => {
  if (vistaMixer.hidden) return;
  if (e.target.matches('input, textarea, select')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlay();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && selezione) {
    e.preventDefault();
    eliminaClip(selezione.trackId, selezione.clipId);
  }
});

caricaLibreria();

function impostaFile(file) {
  const nome = (file.name || '').toLowerCase();
  const ok = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/.test(nome);
  if (!ok) {
    el('errore-carica').textContent = 'Formato non supportato. Usa MP4, MOV o WEBM.';
    return;
  }
  fileScelto = file;
  if (urlLocale) URL.revokeObjectURL(urlLocale);
  urlLocale = URL.createObjectURL(file);
  anteprima.src = urlLocale;
  el('blocco-anteprima').hidden = false;
  el('nome-file').textContent = file.name;
  el('meta-file').textContent = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
  anteprima.onloadedmetadata = () => {
    const w = anteprima.videoWidth;
    const h = anteprima.videoHeight;
    el('meta-file').textContent = `${formatTempo(anteprima.duration)} · ${w}×${h} · ${(file.size / (1024 * 1024)).toFixed(1)} MB`;
  };
  el('genera').disabled = false;
  el('errore-carica').textContent = '';
}

async function caricaProva() {
  el('errore-carica').textContent = '';
  el('stato-genera').textContent = 'Preparo il video di prova…';
  el('prova').disabled = true;
  try {
    const res = await fetch('/api/video-prova');
    if (!res.ok) throw new Error('Video di prova non disponibile.');
    const blob = await res.blob();
    impostaFile(new File([blob], 'video-di-prova.mp4', { type: 'video/mp4' }));
    el('stato-genera').textContent = 'Video di prova pronto. Puoi generare.';
  } catch (err) {
    el('errore-carica').textContent = err.message;
    el('stato-genera').textContent = '';
  } finally {
    el('prova').disabled = false;
  }
}

async function genera() {
  if (!fileScelto) return;
  el('errore-carica').textContent = '';
  el('stato-genera').textContent = 'Analisi dei tagli e sintesi in corso. Può richiedere alcuni secondi.';
  el('genera').disabled = true;
  el('prova').disabled = true;
  try {
    const fd = new FormData();
    fd.set('video', fileScelto, fileScelto.name || 'video.mp4');
    const res = await fetch('/api/progetti', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.errore || 'Generazione non riuscita.');
    apriMixer(data);
  } catch (err) {
    el('errore-carica').textContent = err.message;
    el('stato-genera').textContent = '';
    el('genera').disabled = !fileScelto;
    el('prova').disabled = false;
  }
}

function apriMixer(data) {
  ferma();
  cacheBuf = new Map();
  progetto = data;
  selezione = null;
  vistaCarica.hidden = true;
  vistaMixer.hidden = false;
  el('nuovo').hidden = false;
  video.src = data.videoUrl;
  video.pause();
  el('n-tagli').textContent = String(data.analisi.tagli.length);
  el('n-scene').textContent = String(data.analisi.scene.length);
  el('n-bpm').textContent = String(data.analisi.bpm);
  el('n-umore').textContent = data.analisi.umore;
  el('n-energia').textContent = `${Math.round(data.analisi.energia * 100)}%`;
  el('sintesi').textContent = data.analisi.sintesi;
  el('durata-label').textContent = formatTempo(durata());
  el('master').value = String(data.master);
  el('master-val').textContent = String(Math.round(data.master * 100));
  el('stato-genera').textContent = '';
  el('genera').disabled = false;
  el('prova').disabled = false;
  costruisci();
  aggiornaTempo(0);
  preparaBuffer().catch((err) => {
    el('stato-export').textContent = err.message;
  });
}

function tornaAllInizio() {
  ferma();
  vistaMixer.hidden = true;
  vistaCarica.hidden = false;
  el('nuovo').hidden = true;
}

function costruisci() {
  listaTracce.innerHTML = '';
  corsie.innerHTML = '';
  for (const tr of progetto.tracce) {
    listaTracce.appendChild(intestazione(tr));
    corsie.appendChild(corsia(tr));
  }
  layout();
}

function intestazione(tr) {
  const box = document.createElement('div');
  box.className = `intestazione tipo-${tr.tipo}`;
  box.dataset.track = tr.id;
  box.innerHTML = `
    <div class="nome-traccia">
      <i class="segno-tipo"></i>
      <div>
        <strong></strong>
        <small></small>
      </div>
    </div>
    <div class="controlli">
      <button type="button" class="tasto muto" aria-label="Muto">M</button>
      <button type="button" class="tasto solo" aria-label="Solo">S</button>
      <label>Vol <input class="vol" type="range" min="0" max="1.25" step="0.01" aria-label="Volume"></label>
      <label>Pan <input class="pan" type="range" min="-1" max="1" step="0.01" aria-label="Panoramica"> <span class="pan-val"></span></label>
    </div>
    <div class="azioni-traccia">
      <button type="button" class="mini cambia">Cambia</button>
      <button type="button" class="mini pericolo elimina">Elimina</button>
    </div>`;
  box.querySelector('strong').textContent = tr.nome;
  box.querySelector('small').textContent = etichettaTipo(tr.tipo);
  const muto = box.querySelector('.muto');
  const solo = box.querySelector('.solo');
  muto.setAttribute('aria-pressed', tr.muto ? 'true' : 'false');
  solo.setAttribute('aria-pressed', tr.solo ? 'true' : 'false');
  const vol = box.querySelector('.vol');
  const pan = box.querySelector('.pan');
  vol.value = String(tr.volume);
  pan.value = String(tr.pan);
  box.querySelector('.pan-val').textContent = etichettaPan(tr.pan);
  muto.addEventListener('click', () => {
    tr.muto = !tr.muto;
    muto.setAttribute('aria-pressed', tr.muto ? 'true' : 'false');
    rinfrescaPlayback();
    salvaDebounce();
  });
  solo.addEventListener('click', () => {
    tr.solo = !tr.solo;
    solo.setAttribute('aria-pressed', tr.solo ? 'true' : 'false');
    rinfrescaPlayback();
    salvaDebounce();
  });
  vol.addEventListener('input', () => {
    tr.volume = Number(vol.value);
    applicaLivelli();
    salvaDebounce();
  });
  pan.addEventListener('input', () => {
    tr.pan = Number(pan.value);
    box.querySelector('.pan-val').textContent = etichettaPan(tr.pan);
    applicaLivelli();
    salvaDebounce();
  });
  box.querySelector('.cambia').addEventListener('click', () => {
    const clip = clipBersaglio(tr);
    if (clip) apriSostituisci(tr, clip);
  });
  box.querySelector('.elimina').addEventListener('click', () => eliminaTraccia(tr.id));
  return box;
}

function corsia(tr) {
  const lane = document.createElement('div');
  lane.className = 'corsia';
  lane.dataset.track = tr.id;
  lane.style.height = `${RIGA}px`;
  for (const clip of tr.clips) lane.appendChild(elementoClip(tr, clip));
  lane.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.clip')) return;
    const x = e.clientX - lane.getBoundingClientRect().left;
    cerca(clamp(x / pps, 0, durata()), playing);
  });
  return lane;
}

function elementoClip(tr, clip) {
  const node = document.createElement('div');
  node.className = `clip tipo-${tr.tipo}`;
  node.dataset.track = tr.id;
  node.dataset.clip = clip.id;
  node.innerHTML = '<span class="maniglia sinistra"></span><span class="maniglia destra"></span><canvas></canvas><span class="clip-nome"></span>';
  node.querySelector('.clip-nome').textContent = clip.nome;
  if (selezione && selezione.trackId === tr.id && selezione.clipId === clip.id) node.classList.add('selezionato');
  node.addEventListener('pointerdown', (e) => iniziaTrascinamento(e, tr, clip, node));
  return node;
}

function layout() {
  const d = Math.max(durata(), 1);
  const larghezza = Math.max(colTempo.clientWidth, Math.ceil(d * pps) + 48);
  nastro.style.width = `${larghezza}px`;
  righello.innerHTML = '';
  const passo = pps >= 140 ? 0.5 : 1;
  for (let t = 0; t <= d + 0.001; t += passo) {
    const mark = document.createElement('span');
    mark.textContent = passo < 1 ? formatTempo(t) : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    if (t < 0.001) mark.className = 'inizio-scala';
    else mark.style.left = `${t * pps}px`;
    righello.appendChild(mark);
  }
  for (const taglio of progetto.analisi.tagli) {
    const m = document.createElement('i');
    m.className = 'taglio';
    m.style.left = `${taglio.tempo * pps}px`;
    m.title = `Taglio ${taglio.tempo.toFixed(2)}s · ${taglio.punteggio}`;
    righello.appendChild(m);
  }
  document.querySelectorAll('.corsia').forEach((lane) => {
    lane.style.width = `${larghezza}px`;
    lane.style.backgroundSize = `${pps}px 100%`;
  });
  document.querySelectorAll('.clip').forEach((node) => {
    const tr = progetto.tracce.find((t) => t.id === node.dataset.track);
    const clip = tr && tr.clips.find((c) => c.id === node.dataset.clip);
    if (clip) posiziona(node, clip);
  });
  const testa = playing ? tempoOra() : playStartTime;
  testina.style.left = `${testa * pps}px`;
  requestAnimationFrame(() => {
    document.querySelectorAll('.clip').forEach((node) => {
      const tr = progetto.tracce.find((t) => t.id === node.dataset.track);
      const clip = tr && tr.clips.find((c) => c.id === node.dataset.clip);
      if (clip) disegna(node.querySelector('canvas'), clip);
    });
  });
}

function posiziona(node, clip) {
  const vis = Math.max(0.04, clip.trimOut - clip.trimIn);
  node.style.left = `${clip.inizio * pps}px`;
  node.style.width = `${Math.max(10, vis * pps)}px`;
}

function disegna(canvas, clip) {
  const picchi = clip.picchi || [];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  const durS = clip.durataSorgente || 1;
  const a = Math.max(0, Math.floor((clip.trimIn / durS) * picchi.length));
  const b = Math.max(a + 1, Math.ceil((clip.trimOut / durS) * picchi.length));
  const slice = picchi.slice(a, b);
  if (!slice.length) return;
  g.fillStyle = 'rgba(255,247,236,0.92)';
  const mid = canvas.height / 2;
  for (let x = 0; x < canvas.width; x++) {
    const p = slice[Math.min(slice.length - 1, Math.floor((x / canvas.width) * slice.length))] || 0;
    const bh = Math.max(dpr, p * (canvas.height - 6 * dpr));
    g.fillRect(x, mid - bh / 2, 1, bh);
  }
}

function iniziaTrascinamento(e, tr, clip, node) {
  e.stopPropagation();
  seleziona(tr.id, clip.id);
  const modo = e.target.classList.contains('sinistra') ? 'in' : e.target.classList.contains('destra') ? 'out' : 'sposta';
  const x0 = e.clientX;
  const orig = { inizio: clip.inizio, trimIn: clip.trimIn, trimOut: clip.trimOut, ancora: clip.ancora };
  let mosso = false;
  node.setPointerCapture(e.pointerId);
  function muovi(ev) {
    const dt = (ev.clientX - x0) / pps;
    if (Math.abs(ev.clientX - x0) > 3) mosso = true;
    if (modo === 'sposta') {
      clip.inizio = round3(Math.max(0, orig.inizio + dt));
    } else if (modo === 'in') {
      let trimIn = orig.trimIn + dt;
      trimIn = clamp(trimIn, 0, orig.trimOut - 0.05);
      const usato = trimIn - orig.trimIn;
      clip.trimIn = round3(trimIn);
      clip.inizio = round3(Math.max(0, orig.inizio + usato));
    } else {
      clip.trimOut = round3(clamp(orig.trimOut + dt, orig.trimIn + 0.05, clip.durataSorgente || orig.trimOut));
    }
    posiziona(node, clip);
    disegna(node.querySelector('canvas'), clip);
  }
  function fine() {
    node.removeEventListener('pointermove', muovi);
    if (mosso) {
      clip.ancora = round3(Math.max(0, (orig.ancora || orig.inizio) + (clip.inizio - orig.inizio)));
      aggiornaNomeTempo(tr, clip);
      salvaDebounce();
      if (playing) rinfrescaPlayback();
    }
  }
  node.addEventListener('pointermove', muovi);
  node.addEventListener('pointerup', fine, { once: true });
  node.addEventListener('pointercancel', fine, { once: true });
}

function seleziona(trackId, clipId) {
  selezione = { trackId, clipId };
  document.querySelectorAll('.clip').forEach((node) => {
    node.classList.toggle('selezionato', node.dataset.track === trackId && node.dataset.clip === clipId);
  });
}

function clipBersaglio(tr) {
  if (selezione && selezione.trackId === tr.id) {
    const c = tr.clips.find((x) => x.id === selezione.clipId);
    if (c) return c;
  }
  return tr.clips[0];
}

function eliminaTraccia(trackId) {
  progetto.tracce = progetto.tracce.filter((t) => t.id !== trackId);
  if (selezione && selezione.trackId === trackId) selezione = null;
  costruisci();
  salvaDebounce();
  if (playing) rinfrescaPlayback();
}

function eliminaClip(trackId, clipId) {
  const tr = progetto.tracce.find((t) => t.id === trackId);
  if (!tr) return;
  tr.clips = tr.clips.filter((c) => c.id !== clipId);
  if (!tr.clips.length) progetto.tracce = progetto.tracce.filter((t) => t.id !== trackId);
  selezione = null;
  costruisci();
  salvaDebounce();
  if (playing) rinfrescaPlayback();
}

function apriSostituisci(tr, clip) {
  bersaglio = { trackId: tr.id, clipId: clip.id };
  el('dialogo-clip').textContent = `${tr.nome} — ${clip.nome}`;
  el('errore-dialogo').textContent = '';
  el('file-suono').value = '';
  el('dialogo').showModal();
}

async function onSostituisci(e) {
  e.preventDefault();
  if (!bersaglio) return;
  const file = el('file-suono').files[0];
  const fd = new FormData();
  fd.set('traccia', bersaglio.trackId);
  fd.set('clip', bersaglio.clipId);
  if (file) fd.set('file', file, file.name);
  else fd.set('libreria', el('scelta-libreria').value);
  el('errore-dialogo').textContent = '';
  try {
    const res = await fetch(`/api/progetti/${progetto.id}/sostituisci`, { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.errore || 'Sostituzione non riuscita.');
    const t = playStartTime;
    const era = playing;
    ferma();
    progetto = data;
    cacheBuf = new Map();
    costruisci();
    el('dialogo').close();
    if (era) playDa(t);
  } catch (err) {
    el('errore-dialogo').textContent = err.message;
  }
}

async function caricaLibreria() {
  try {
    const res = await fetch('/api/libreria');
    libreria = await res.json();
    const sel = el('scelta-libreria');
    const gruppi = new Map();
    for (const item of libreria) {
      if (!gruppi.has(item.categoria)) gruppi.set(item.categoria, []);
      gruppi.get(item.categoria).push(item);
    }
    const nomi = { effetto: 'Effetti', ambiente: 'Ambienti' };
    sel.innerHTML = '';
    for (const [cat, items] of gruppi) {
      const og = document.createElement('optgroup');
      og.label = nomi[cat] || cat;
      for (const item of items) {
        const o = document.createElement('option');
        o.value = item.id;
        o.textContent = `${item.nome} · ${item.durata.toFixed(2)} s`;
        og.appendChild(o);
      }
      sel.appendChild(og);
    }
  } catch {
    /* la libreria si può ricaricare aprendo di nuovo la pagina */
  }
}

function ctx() {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
}

async function bufferDi(url) {
  if (cacheBuf.has(url)) return cacheBuf.get(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Un audio della timeline non si legge.');
  const raw = await res.arrayBuffer();
  const buf = await ctx().decodeAudioData(raw.slice(0));
  cacheBuf.set(url, buf);
  return buf;
}

async function preparaBuffer() {
  const urls = [];
  for (const tr of progetto.tracce) for (const c of tr.clips) urls.push(c.url);
  await Promise.all([...new Set(urls)].map((u) => bufferDi(u)));
}

async function togglePlay() {
  const ac = ctx();
  const ripresa = ac.resume();
  if (playing) {
    pausa(false);
    return;
  }
  let t = playStartTime;
  if (t >= durata() - 0.05) t = 0;
  video.currentTime = t;
  const avvio = video.play();
  if (avvio) avvio.catch(() => {});
  await ripresa;
  await playDa(t);
}

async function playDa(t0) {
  const token = ++tokenPlay;
  await preparaBuffer();
  if (token !== tokenPlay) return;
  const ac = ctx();
  await ac.resume();
  if (token !== tokenPlay) return;
  fermaVoci();
  const now = ac.currentTime + 0.05;
  const anySolo = progetto.tracce.some((t) => t.solo);
  for (const tr of progetto.tracce) {
    const udibile = !tr.muto && (!anySolo || tr.solo);
    for (const clip of tr.clips) {
      const fine = clip.inizio + (clip.trimOut - clip.trimIn);
      if (fine <= t0 + 0.005) continue;
      const buf = cacheBuf.get(clip.url);
      if (!buf) continue;
      const offset = clip.trimIn + Math.max(0, t0 - clip.inizio);
      if (offset >= buf.duration - 0.01) continue;
      const quando = now + Math.max(0, clip.inizio - t0);
      const dur = Math.min(clip.trimOut - offset, buf.duration - offset);
      if (dur <= 0.01) continue;
      const source = ac.createBufferSource();
      source.buffer = buf;
      const gain = ac.createGain();
      gain.gain.value = udibile ? tr.volume * progetto.master : 0;
      const panner = ac.createStereoPanner();
      panner.pan.value = clamp(tr.pan || 0, -1, 1);
      source.connect(gain);
      gain.connect(panner);
      panner.connect(ac.destination);
      source.start(quando, offset, dur);
      voci.push({ source, gain, panner, trackId: tr.id });
    }
  }
  video.currentTime = t0;
  try { await video.play(); } catch { /* il video può rifiutare se non è pronto */ }
  if (token !== tokenPlay) return;
  playing = true;
  playStartCtx = now;
  playStartTime = t0;
  el('play').textContent = 'Pausa';
  cancelAnimationFrame(raf);
  tick();
}

function pausa(reset) {
  const t = playing ? clamp(tempoOra(), 0, durata()) : playStartTime;
  playing = false;
  tokenPlay += 1;
  cancelAnimationFrame(raf);
  fermaVoci();
  video.pause();
  playStartTime = reset ? 0 : t;
  if (reset) video.currentTime = 0;
  aggiornaTempo(playStartTime);
  el('play').textContent = 'Riproduci';
}

function ferma() {
  pausa(true);
}

function fermaVoci() {
  for (const v of voci) {
    try { v.source.stop(); } catch { /* già terminata */ }
  }
  voci = [];
}

function rinfrescaPlayback() {
  if (!playing) return;
  const t = tempoOra();
  playDa(t);
}

function applicaLivelli() {
  const anySolo = progetto.tracce.some((t) => t.solo);
  for (const v of voci) {
    const tr = progetto.tracce.find((t) => t.id === v.trackId);
    if (!tr) continue;
    const udibile = !tr.muto && (!anySolo || tr.solo);
    v.gain.gain.value = udibile ? tr.volume * progetto.master : 0;
    v.panner.pan.value = clamp(tr.pan || 0, -1, 1);
  }
}

function tick() {
  if (!playing) return;
  const t = tempoOra();
  if (t >= durata()) {
    pausa(true);
    return;
  }
  aggiornaTempo(t);
  if (video.readyState >= 1 && Math.abs(video.currentTime - t) > 0.12) video.currentTime = t;
  const vis = colTempo.getBoundingClientRect();
  const x = t * pps - colTempo.scrollLeft;
  if (x > vis.width * 0.85) colTempo.scrollLeft = t * pps - vis.width * 0.3;
  if (x < 24) colTempo.scrollLeft = Math.max(0, t * pps - 24);
  raf = requestAnimationFrame(tick);
}

function cerca(t, riparti) {
  const tt = clamp(t, 0, durata());
  if (riparti) playDa(tt);
  else {
    playStartTime = tt;
    video.currentTime = tt;
    aggiornaTempo(tt);
  }
}

function aggiornaTempo(t) {
  if (!playing) playStartTime = t;
  el('tempo').textContent = formatTempo(t);
  testina.style.left = `${t * pps}px`;
}

function tempoOra() {
  if (!playing || !audioCtx) return playStartTime;
  return playStartTime + (audioCtx.currentTime - playStartCtx);
}

function salvaDebounce() {
  clearTimeout(timerSalva);
  timerSalva = setTimeout(salvaStato, 350);
}

async function salvaStato() {
  if (!progetto) return;
  await fetch(`/api/progetti/${progetto.id}/stato`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ master: progetto.master, tracce: progetto.tracce }),
  });
}

async function esporta(formato) {
  el('stato-export').textContent = formato === 'mp4' ? 'Preparo il video…' : 'Preparo il WAV…';
  el('exp-wav').disabled = true;
  el('exp-mp4').disabled = true;
  try {
    const res = await fetch(`/api/progetti/${progetto.id}/esporta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formato, master: progetto.master, tracce: progetto.tracce }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.errore || 'Esportazione non riuscita.');
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = formato === 'mp4' ? 'quadro-video.mp4' : 'quadro-mix.wav';
    a.click();
    URL.revokeObjectURL(a.href);
    el('stato-export').textContent = formato === 'mp4' ? 'Video pronto.' : 'Audio pronto.';
  } catch (err) {
    el('stato-export').textContent = err.message;
  } finally {
    el('exp-wav').disabled = false;
    el('exp-mp4').disabled = false;
  }
}

function durata() {
  return progetto ? progetto.analisi.durata : 0;
}

function etichettaTipo(tipo) {
  return { originale: 'Audio del video', musica: 'Musica strumentale', ambiente: 'Ambiente', effetto: 'Effetto' }[tipo] || tipo;
}

function etichettaPan(p) {
  if (p < -0.05) return `L ${Math.round(-p * 100)}`;
  if (p > 0.05) return `R ${Math.round(p * 100)}`;
  return 'C';
}

function aggiornaNomeTempo(tr, clip) {
  const tempo = `${clip.inizio.toFixed(1)}s`;
  if (/ · \d+(?:\.\d+)?s$/.test(clip.nome)) {
    clip.nome = clip.nome.replace(/ · \d+(?:\.\d+)?s$/, ` · ${tempo}`);
    const node = document.querySelector(`.clip[data-track="${CSS.escape(tr.id)}"][data-clip="${CSS.escape(clip.id)}"] .clip-nome`);
    if (node) node.textContent = clip.nome;
  }
  if (tr.clips.length === 1 && / · \d+(?:\.\d+)?s$/.test(tr.nome)) {
    tr.nome = tr.nome.replace(/ · \d+(?:\.\d+)?s$/, ` · ${tempo}`);
    const strong = document.querySelector(`.intestazione[data-track="${CSS.escape(tr.id)}"] strong`);
    if (strong) strong.textContent = tr.nome;
  }
}

function formatTempo(t) {
  const s = Math.max(0, Number(t) || 0);
  const m = Math.floor(s / 60);
  const resto = s - m * 60;
  const decimi = Math.min(599, Math.floor(resto * 10 + 1e-6));
  const sec = Math.floor(decimi / 10);
  const d = decimi % 10;
  return `${m}:${String(sec).padStart(2, '0')}.${d}`;
}

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}
