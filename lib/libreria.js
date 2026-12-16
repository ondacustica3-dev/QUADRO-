const fs = require('fs');
const path = require('path');
const { CATALOGO, genera } = require('./sfx');
const { scriviWav, calcolaPicchi } = require('./wav');
const { creaRng } = require('./dsp');

const VERSIONE = 1;

function preparaLibreria(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, 'versione.txt');
  const manifestPath = path.join(dir, 'manifest.json');
  const attuale = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
  if (attuale === String(VERSIONE) && fs.existsSync(manifestPath)) {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  }
  const manifest = [];
  let i = 1;
  for (const [id, meta] of Object.entries(CATALOGO)) {
    const buf = genera(id, { rng: creaRng(0x51a000 + i), durata: meta.durata });
    const file = `${id}.wav`;
    const durata = scriviWav(path.join(dir, file), buf.L, buf.R);
    manifest.push({
      id,
      nome: meta.nome,
      categoria: meta.categoria,
      file,
      durata: Math.round(durata * 1000) / 1000,
      picchi: calcolaPicchi(buf.L, buf.R, 96),
    });
    i += 1;
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  fs.writeFileSync(marker, String(VERSIONE));
  return manifest;
}

module.exports = { preparaLibreria, CATALOGO };
