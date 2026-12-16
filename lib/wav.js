const fs = require('fs');
const { SR } = require('./dsp');

function scriviWav(file, L, R, sampleRate = SR) {
  const n = L.length;
  const dataSize = n * 4;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(s16(L[i]), 44 + i * 4);
    buf.writeInt16LE(s16(R[i]), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
  return n / sampleRate;
}

function s16(x) {
  const s = x < -1 ? -1 : x > 1 ? 1 : x;
  const v = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  if (v < -32768) return -32768;
  if (v > 32767) return 32767;
  return v;
}

function calcolaPicchi(L, R, secchi) {
  const n = L.length;
  const buckets = secchi || Math.max(32, Math.min(220, Math.round((n / SR) * 48)));
  const out = new Array(buckets);
  const step = n / buckets;
  for (let b = 0; b < buckets; b++) {
    const a = Math.floor(b * step);
    const c = Math.max(a + 1, Math.min(n, Math.floor((b + 1) * step)));
    let m = 0;
    for (let i = a; i < c; i++) {
      const v = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (v > m) m = v;
    }
    out[b] = Math.round(m * 1000) / 1000;
  }
  return out;
}

function picchiDaFile(file, secchi) {
  const buf = fs.readFileSync(file);
  let offset = 12;
  let dataStart = 44;
  let dataSize = buf.length - 44;
  let channels = 2;
  let sampleRate = SR;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
    }
    if (id === 'data') {
      dataStart = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const ch = Math.max(1, channels);
  const frame = ch * 2;
  const frames = Math.floor(dataSize / frame);
  const buckets = secchi || Math.max(32, Math.min(220, Math.round((frames / sampleRate) * 48)));
  const out = new Array(buckets).fill(0);
  const step = frames / buckets;
  for (let b = 0; b < buckets; b++) {
    const a = Math.floor(b * step);
    const c = Math.max(a + 1, Math.min(frames, Math.floor((b + 1) * step)));
    let m = 0;
    for (let i = a; i < c; i++) {
      for (let k = 0; k < ch; k++) {
        const v = Math.abs(buf.readInt16LE(dataStart + i * frame + k * 2)) / 32768;
        if (v > m) m = v;
      }
    }
    out[b] = Math.round(m * 1000) / 1000;
  }
  return { picchi: out, durata: frames / sampleRate, sampleRate, channels };
}

function istantePicco(file) {
  const buf = fs.readFileSync(file);
  let offset = 12;
  let dataStart = 44;
  let dataSize = buf.length - 44;
  let channels = 2;
  let sampleRate = SR;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
    }
    if (id === 'data') {
      dataStart = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const ch = Math.max(1, channels);
  const frame = ch * 2;
  const frames = Math.floor(dataSize / frame);
  let max = 0;
  let maxI = 0;
  let sum = 0;
  for (let i = 0; i < frames; i++) {
    let m = 0;
    for (let k = 0; k < ch; k++) {
      const v = Math.abs(buf.readInt16LE(dataStart + i * frame + k * 2));
      if (v > m) m = v;
    }
    sum += m;
    if (m > max) {
      max = m;
      maxI = i;
    }
  }
  return {
    tempo: maxI / sampleRate,
    picco: max / 32768,
    media: sum / frames / 32768,
    durata: frames / sampleRate,
  };
}

module.exports = { scriviWav, calcolaPicchi, picchiDaFile, istantePicco };
