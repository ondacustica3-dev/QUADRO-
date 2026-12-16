const fs = require('fs');
const path = require('path');
const { run } = require('./proc');

async function creaVideoProva(dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const filtro = [
    '[0]format=yuv420p,fps=25[s1]',
    "[1][2]overlay=x='mod(t*320,700)-70':y=0:format=auto,format=yuv420p,fps=25[s2]",
    "[3][4]overlay=x='30+t*40':y='120+30*sin(2*PI*t)':format=auto,format=yuv420p,fps=25[s3]",
    "[5][6]overlay=shortest=1:enable='between(t,1.15,1.4)':format=auto,format=yuv420p,fps=25[s4]",
    '[s1][s2][s3][s4]concat=n=4:v=1:a=0[v]',
  ].join(';');
  await run('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=0x0b1020:s=640x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0xf4e27a:s=640x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0x1c1c1c:s=70x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0x3d6b4f:s=640x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0xe8fff0:s=120x120:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0x14080c:s=640x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'color=c=0xffffff:s=640x360:r=25:d=2.5',
    '-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*196*t)*abs(sin(2*PI*t)):s=44100:d=10',
    '-filter_complex', filtro,
    '-map', '[v]',
    '-map', '7:a',
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    dest,
  ]);
  return dest;
}

module.exports = { creaVideoProva };
