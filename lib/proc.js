const { spawn } = require('child_process');

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    let stderr = '';
    let settled = false;
    child.stdout.on('data', (d) => stdout.push(d));
    child.stderr.on('data', (d) => {
      stderr += d.toString();
      if (stderr.length > 400000) stderr = stderr.slice(-200000);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      if (err.code === 'ENOENT') {
        reject(new Error(`Comando non trovato: ${cmd}. Serve ffmpeg (e ffprobe) nel PATH.`));
      } else {
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (code !== 0 && !opts.allowFail) {
        const tail = stderr.trim().split('\n').slice(-12).join('\n');
        reject(new Error(tail || `${cmd} uscito con codice ${code}`));
        return;
      }
      resolve({ stdout: Buffer.concat(stdout), stderr, code });
    });
  });
}

module.exports = { run };
