const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { creaProgetto } = require('./lib/design');
const { esporta, convertiInWav, num } = require('./lib/mix');
const { preparaLibreria } = require('./lib/libreria');
const { picchiDaFile } = require('./lib/wav');
const { creaVideoProva } = require('./lib/videoProva');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATI = path.join(ROOT, 'data');
const LIBRERIA = path.join(DATI, 'libreria');
const PORT = Number(process.env.PORT) || 4177;
const MAX_VIDEO = 1024 * 1024 * 1024;
const MAX_AUDIO = 40 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

let libreria = [];
let provaInCorso = null;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/api/salute') {
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/libreria') {
      return json(res, 200, libreria);
    }
    if (req.method === 'GET' && url.pathname === '/api/video-prova') {
      const file = await videoProvaPronto();
      return inviaFile(req, res, file, 'video/mp4');
    }
    if (req.method === 'POST' && url.pathname === '/api/progetti') {
      const progetto = await daUpload(req);
      return json(res, 200, arricchisci(progetto));
    }
    const sost = url.pathname.match(/^\/api\/progetti\/([a-f0-9]+)\/sostituisci$/);
    if (req.method === 'POST' && sost) {
      const progetto = await sostituisci(sost[1], req);
      return json(res, 200, arricchisci(progetto));
    }
    const stato = url.pathname.match(/^\/api\/progetti\/([a-f0-9]+)\/stato$/);
    if (req.method === 'PUT' && stato) {
      const progetto = await aggiornaStato(stato[1], req);
      return json(res, 200, arricchisci(progetto));
    }
    const esp = url.pathname.match(/^\/api\/progetti\/([a-f0-9]+)\/esporta$/);
    if (req.method === 'POST' && esp) {
      const result = await esportaRichiesta(esp[1], req);
      return inviaFile(req, res, result.file, result.mime, result.nome);
    }
    const uno = url.pathname.match(/^\/api\/progetti\/([a-f0-9]+)$/);
    if (req.method === 'GET' && uno) {
      return json(res, 200, arricchisci(leggi(uno[1])));
    }
    const media = url.pathname.match(/^\/media\/([a-f0-9]+)\/([a-zA-Z0-9._-]+)$/);
    if (req.method === 'GET' && media) {
      const file = path.resolve(path.join(DATI, media[1]), media[2]);
      if (!file.startsWith(path.resolve(DATI, media[1]) + path.sep) || !fs.existsSync(file)) {
        return json(res, 404, { errore: 'File non trovato.' });
      }
      return inviaFile(req, res, file, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    }
    const lib = url.pathname.match(/^\/libreria\/([a-zA-Z0-9._-]+)$/);
    if (req.method === 'GET' && lib) {
      const file = path.resolve(LIBRERIA, lib[1]);
      if (!file.startsWith(path.resolve(LIBRERIA) + path.sep) || !fs.existsSync(file)) {
        return json(res, 404, { errore: 'Suono di libreria non trovato.' });
      }
      return inviaFile(req, res, file, 'audio/wav');
    }
    if (req.method === 'GET') return statico(req, res, url.pathname);
    json(res, 404, { errore: 'Percorso non trovato.' });
  } catch (err) {
    console.error(err);
    if (res.headersSent) return;
    const status = err.status || 500;
    if (status === 413) res.once('finish', () => req.destroy());
    json(res, status, { errore: (err.message || 'Errore imprevisto.').slice(0, 700) });
  }
});

async function daUpload(req) {
  const id = crypto.randomBytes(6).toString('hex');
  const dir = path.join(DATI, id);
  let created = false;
  try {
    const salvato = await leggiVideoSuDisco(req, (ext) => {
      fs.mkdirSync(dir, { recursive: true });
      created = true;
      return path.join(dir, `video${ext}`);
    });
    const generato = await creaProgetto({ videoPath: salvato.videoPath, dir });
    const progetto = {
      id,
      nomeVideo: path.basename(salvato.nome).slice(0, 180),
      videoFile: salvato.videoFile,
      creato: new Date().toISOString(),
      ...generato,
    };
    salva(progetto);
    return progetto;
  } catch (err) {
    if (created) fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

async function aggiornaStato(id, req) {
  const progetto = leggi(id);
  const body = JSON.parse((await leggiCorpo(req, 8 * 1024 * 1024)).toString('utf8') || '{}');
  if (body.master != null) progetto.master = num(body.master, progetto.master, 0, 1.5);
  if (Array.isArray(body.tracce)) progetto.tracce = pulisciTracce(body.tracce);
  salva(progetto);
  return progetto;
}

async function sostituisci(id, req) {
  const progetto = leggi(id);
  const body = await leggiCorpo(req, MAX_AUDIO);
  const boundary = confine(req.headers['content-type'] || '');
  if (!boundary) {
    const e = new Error('Richiesta non valida.');
    e.status = 400;
    throw e;
  }
  const parti = partiMultipart(body, boundary);
  const campo = (nome) => {
    const p = parti.find((x) => new RegExp(`name="${nome}"`, 'i').test(x.headers) && !/filename="/i.test(x.headers));
    return p ? p.body.toString('utf8').trim() : '';
  };
  const traccia = progetto.tracce.find((t) => t.id === campo('traccia'));
  if (!traccia) {
    const e = new Error('Traccia non trovata.');
    e.status = 404;
    throw e;
  }
  const clip = (traccia.clips || []).find((c) => c.id === campo('clip'));
  if (!clip) {
    const e = new Error('Clip non trovato.');
    e.status = 404;
    throw e;
  }
  const upload = parti.find((p) => /name="file"/i.test(p.headers) && /filename="/i.test(p.headers) && p.body.length);
  if (upload) {
    const tmp = path.join(os.tmpdir(), `quadro-suono-${crypto.randomBytes(4).toString('hex')}`);
    const destName = `utente-${crypto.randomBytes(4).toString('hex')}.wav`;
    fs.writeFileSync(tmp, upload.body);
    try {
      await convertiInWav(tmp, path.join(cartella(id), destName));
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    const info = picchiDaFile(path.join(cartella(id), destName));
    clip.sorgente = destName;
    clip.origine = 'progetto';
    clip.durataSorgente = round3(info.durata);
    clip.trimIn = 0;
    clip.trimOut = round3(info.durata);
    clip.picchi = info.picchi;
    clip.nome = headerVal(upload.headers, 'filename') || 'Suono caricato';
  } else {
    const voce = libreria.find((v) => v.id === campo('libreria'));
    if (!voce) {
      const e = new Error('Scegli un suono della libreria o carica un file.');
      e.status = 400;
      throw e;
    }
    clip.sorgente = voce.file;
    clip.origine = 'libreria';
    clip.durataSorgente = voce.durata;
    clip.trimIn = 0;
    clip.trimOut = voce.durata;
    clip.picchi = voce.picchi;
    clip.nome = voce.nome;
    traccia.sottotipo = voce.id;
  }
  salva(progetto);
  return progetto;
}

async function esportaRichiesta(id, req) {
  const progetto = leggi(id);
  const body = JSON.parse((await leggiCorpo(req, 8 * 1024 * 1024)).toString('utf8') || '{}');
  if (body.master != null) progetto.master = num(body.master, 0.9, 0, 1.5);
  if (Array.isArray(body.tracce)) progetto.tracce = pulisciTracce(body.tracce);
  salva(progetto);
  const formato = body.formato === 'mp4' ? 'mp4' : 'wav';
  return esporta({ progetto, dir: cartella(id), libreriaDir: LIBRERIA, formato });
}

function pulisciTracce(tracce) {
  return tracce.map((tr) => ({
    id: String(tr.id || '').slice(0, 48),
    nome: String(tr.nome || 'Traccia').slice(0, 90),
    tipo: ['originale', 'ambiente', 'effetto', 'musica'].includes(tr.tipo) ? tr.tipo : 'effetto',
    sottotipo: String(tr.sottotipo || '').slice(0, 48),
    volume: num(tr.volume, 1, 0, 1.5),
    pan: num(tr.pan, 0, -1, 1),
    muto: Boolean(tr.muto),
    solo: Boolean(tr.solo),
    clips: (tr.clips || []).map((c) => ({
      id: String(c.id || '').slice(0, 48),
      nome: String(c.nome || 'Clip').slice(0, 90),
      inizio: num(c.inizio, 0, 0, 24 * 3600),
      trimIn: num(c.trimIn, 0, 0, 24 * 3600),
      trimOut: num(c.trimOut, 0.05, 0, 24 * 3600),
      durataSorgente: num(c.durataSorgente, 0, 0, 24 * 3600),
      sorgente: path.basename(String(c.sorgente || '')),
      origine: c.origine === 'libreria' ? 'libreria' : 'progetto',
      picchi: Array.isArray(c.picchi) ? c.picchi.slice(0, 420).map((n) => (Number.isFinite(Number(n)) ? Number(n) : 0)) : [],
      ancora: num(c.ancora, 0, 0, 24 * 3600),
    })),
  }));
}

function arricchisci(progetto) {
  const copia = JSON.parse(JSON.stringify(progetto));
  for (const tr of copia.tracce || []) {
    for (const c of tr.clips || []) {
      const base = path.basename(c.sorgente || '');
      c.url = c.origine === 'libreria' ? `/libreria/${base}` : `/media/${copia.id}/${base}`;
    }
  }
  copia.videoUrl = `/media/${copia.id}/${copia.videoFile}`;
  return copia;
}

function leggi(id) {
  if (!/^[a-f0-9]+$/.test(id)) {
    const e = new Error('Progetto non valido.');
    e.status = 404;
    throw e;
  }
  const file = path.join(cartella(id), 'progetto.json');
  if (!fs.existsSync(file)) {
    const e = new Error('Progetto non trovato.');
    e.status = 404;
    throw e;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function salva(progetto) {
  const pulito = { ...progetto };
  fs.writeFileSync(path.join(cartella(progetto.id), 'progetto.json'), JSON.stringify(pulito));
}

function cartella(id) {
  const dir = path.resolve(DATI, id);
  if (!dir.startsWith(path.resolve(DATI) + path.sep)) {
    const e = new Error('Percorso non consentito.');
    e.status = 400;
    throw e;
  }
  return dir;
}

async function videoProvaPronto() {
  const dest = path.join(DATI, 'video-prova.mp4');
  if (fs.existsSync(dest)) return dest;
  if (!provaInCorso) {
    fs.mkdirSync(DATI, { recursive: true });
    provaInCorso = creaVideoProva(dest).finally(() => {
      provaInCorso = null;
    });
  }
  await provaInCorso;
  return dest;
}

function statico(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = path.resolve(PUBLIC, rel);
  const root = path.resolve(PUBLIC);
  if (full !== root && !full.startsWith(root + path.sep)) {
    return json(res, 403, { errore: 'Percorso non consentito.' });
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    return json(res, 404, { errore: 'Pagina non trovata.' });
  }
  inviaFile(req, res, full, MIME[path.extname(full).toLowerCase()] || 'application/octet-stream');
}

function inviaFile(req, res, file, mime, downloadName) {
  const stat = fs.statSync(file);
  const range = !downloadName && req.headers.range;
  if (range) {
    const m = String(range).match(/bytes=(\d+)-(\d*)/);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : stat.size - 1;
      if (!Number.isFinite(start) || start < 0 || start >= stat.size || end < start) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      const last = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        'Content-Type': mime,
        'Content-Length': last - start + 1,
        'Content-Range': `bytes ${start}-${last}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(file, { start, end: last }).pipe(res);
      return;
    }
  }
  const headers = {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  if (downloadName) headers['Content-Disposition'] = `attachment; filename="${downloadName}"`;
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

function json(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
  });
  res.end(buf);
}

function leggiCorpo(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(erroreDimensione(limit));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function erroreDimensione(limit) {
  const testo = limit >= 1024 * 1024 * 1024
    ? 'File troppo grande (massimo 1 GB per il video).'
    : `File troppo grande (massimo ${Math.round(limit / (1024 * 1024))} MB).`;
  const e = new Error(testo);
  e.status = 413;
  return e;
}

// Scrive la parte "video" su disco mentre arriva. In RAM resta solo una coda
// lunga quanto il confine multipart, non il file intero.
function leggiVideoSuDisco(req, percorsoPerEstensione) {
  const dichiarato = Number(req.headers['content-length']);
  if (Number.isFinite(dichiarato) && dichiarato > MAX_VIDEO) {
    return Promise.reject(erroreDimensione(MAX_VIDEO));
  }
  const boundary = confine(req.headers['content-type'] || '');
  if (!boundary) {
    const e = new Error('Caricamento non valido.');
    e.status = 400;
    return Promise.reject(e);
  }

  const delim = Buffer.from(`--${boundary}`);
  const fineHeader = Buffer.from('\r\n\r\n');
  const fineHeaderLf = Buffer.from('\n\n');
  const keep = delim.length + 8;
  const limiteHeader = 16 * 1024;

  return new Promise((resolve, reject) => {
    let size = 0;
    let pending = Buffer.alloc(0);
    let phase = 'preamble';
    let isVideo = false;
    let fd = null;
    let videoBytes = 0;
    let risultato = null;
    let videoChiuso = false;
    let settled = false;

    const chiudi = () => {
      if (fd == null) return;
      try { fs.closeSync(fd); } catch { /* già chiuso */ }
      fd = null;
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      chiudi();
      reject(err);
    };

    const ok = (value) => {
      if (settled) return;
      settled = true;
      chiudi();
      resolve(value);
    };

    const copia = (buf) => {
      if (!buf.length) return Buffer.alloc(0);
      const out = Buffer.allocUnsafe(buf.length);
      buf.copy(out);
      return out;
    };

    const scriviTutto = (buf) => {
      if (!buf.length || !isVideo || fd == null) return;
      let off = 0;
      while (off < buf.length) {
        const n = fs.writeSync(fd, buf, off, buf.length - off);
        if (n <= 0) {
          const e = new Error('Scrittura su disco interrotta.');
          e.status = 500;
          throw e;
        }
        off += n;
      }
      videoBytes += buf.length;
    };

    const apriVideo = (headers) => {
      const nome = headerVal(headers, 'filename') || 'video.mp4';
      const ext = estensioneVideo(nome, headers);
      const videoPath = percorsoPerEstensione(ext);
      fd = fs.openSync(videoPath, 'w');
      risultato = { nome, ext, videoFile: `video${ext}`, videoPath };
      isVideo = true;
    };

    // Dopo `--boundary`: `--` chiude il corpo, altrimenti iniziano gli header.
    const dopoDelim = (rest) => {
      if (rest.length < 2) return null;
      if (rest[0] === 45 && rest[1] === 45) {
        phase = 'epilogue';
        return Buffer.alloc(0);
      }
      let skip = 0;
      if (rest[0] === 13 && rest[1] === 10) skip = 2;
      else if (rest[0] === 10) skip = 1;
      phase = 'headers';
      return rest.subarray(skip);
    };

    const processa = () => {
      for (let giri = 0; giri < 10000 && !settled; giri++) {
        if (phase === 'epilogue') {
          pending = Buffer.alloc(0);
          return;
        }
        if (phase === 'preamble' || phase === 'body') {
          const at = pending.indexOf(delim);
          if (at === -1) {
            if (pending.length > keep) {
              if (phase === 'body') scriviTutto(pending.subarray(0, pending.length - keep));
              pending = copia(pending.subarray(pending.length - keep));
            }
            return;
          }
          if (phase === 'body') {
            let bodyEnd = at;
            if (at >= 2 && pending[at - 2] === 13 && pending[at - 1] === 10) bodyEnd = at - 2;
            scriviTutto(pending.subarray(0, bodyEnd));
            if (isVideo) videoChiuso = true;
            isVideo = false;
          }
          const next = dopoDelim(pending.subarray(at + delim.length));
          if (next == null) {
            pending = copia(pending.subarray(at));
            return;
          }
          pending = next.length ? copia(next) : Buffer.alloc(0);
          continue;
        }
        const crlf = pending.indexOf(fineHeader);
        const lf = pending.indexOf(fineHeaderLf);
        let sepAt = -1;
        let sepLen = 0;
        if (crlf !== -1 && (lf === -1 || crlf < lf)) {
          sepAt = crlf;
          sepLen = 4;
        } else if (lf !== -1) {
          sepAt = lf;
          sepLen = 2;
        }
        if (sepAt === -1) {
          if (pending.length > limiteHeader) {
            const e = new Error('Caricamento non valido.');
            e.status = 400;
            fail(e);
          }
          return;
        }
        const headers = pending.subarray(0, sepAt).toString('utf8');
        const resto = pending.subarray(sepAt + sepLen);
        isVideo = false;
        if (risultato == null && /filename="/i.test(headers) && /name="video"/i.test(headers)) {
          apriVideo(headers);
        }
        phase = 'body';
        pending = resto.length ? copia(resto) : Buffer.alloc(0);
      }
      if (!settled) {
        const e = new Error('Caricamento non valido.');
        e.status = 400;
        fail(e);
      }
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_VIDEO) {
        fail(erroreDimensione(MAX_VIDEO));
        return;
      }
      if (phase === 'epilogue') return;
      try {
        let off = 0;
        while (off < chunk.length && !settled && phase !== 'epilogue') {
          const fine = Math.min(off + 65536, chunk.length);
          const pezzo = chunk.subarray(off, fine);
          pending = pending.length ? Buffer.concat([pending, pezzo]) : copia(pezzo);
          off = fine;
          processa();
        }
      } catch (err) {
        fail(err);
      }
    });

    req.on('end', () => {
      if (settled) return;
      try {
        processa();
      } catch (err) {
        fail(err);
        return;
      }
      if (settled) return;
      if (!risultato || videoBytes === 0 || !videoChiuso) {
        const e = new Error('Manca il video.');
        e.status = 400;
        fail(e);
        return;
      }
      ok(risultato);
    });

    req.on('error', (err) => {
      if (!settled) fail(err);
    });

    req.on('close', () => {
      if (!settled && !req.complete) {
        const e = new Error('Caricamento interrotto.');
        e.status = 400;
        fail(e);
      }
    });
  });
}

function confine(contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  return m ? (m[1] || m[2]).trim() : '';
}

function partiMultipart(buf, boundary) {
  const delim = Buffer.from(`--${boundary}`);
  const parti = [];
  let start = buf.indexOf(delim);
  while (start !== -1) {
    const next = buf.indexOf(delim, start + delim.length);
    if (next === -1) break;
    let part = buf.subarray(start + delim.length, next);
    if (part[0] === 13 && part[1] === 10) part = part.subarray(2);
    else if (part[0] === 10) part = part.subarray(1);
    if (part.length >= 2 && part[part.length - 2] === 13 && part[part.length - 1] === 10) {
      part = part.subarray(0, part.length - 2);
    }
    const sep = part.indexOf(Buffer.from('\r\n\r\n'));
    if (sep !== -1) {
      parti.push({ headers: part.subarray(0, sep).toString('utf8'), body: part.subarray(sep + 4) });
    }
    start = next;
  }
  return parti;
}

function headerVal(headers, nome) {
  const m = new RegExp(`${nome}="([^"]*)"`, 'i').exec(headers);
  return m ? m[1] : '';
}

function estensioneVideo(nome, headers) {
  const ext = path.extname(nome).toLowerCase();
  if (['.mp4', '.mov', '.webm'].includes(ext)) return ext;
  const mime = headerVal(headers, 'non-usato');
  const ct = headers.match(/Content-Type:\s*([^\r\n]+)/i);
  const tipo = ct ? ct[1].toLowerCase() : mime;
  if (tipo.includes('webm')) return '.webm';
  if (tipo.includes('quicktime')) return '.mov';
  if (tipo.includes('mp4')) return '.mp4';
  const e = new Error('Formato non supportato. Usa MP4, MOV o WEBM.');
  e.status = 400;
  throw e;
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

fs.mkdirSync(DATI, { recursive: true });
libreria = preparaLibreria(LIBRERIA);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Quadro in ascolto su http://localhost:${PORT}`);
});
