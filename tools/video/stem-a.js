// Legt de ingesproken zinnen (opnames/stem-a/<scene>.mp3) op de scènetijden
// uit opnames/video-a-tijden.json en maakt opnames/video-a-stem-v1.mp4.
// Gebruik: node tools/video/stem-a.js
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const dir = path.join(__dirname, '..', '..', 'opnames');
const tijden = JSON.parse(fs.readFileSync(path.join(dir, 'video-a-tijden.json'), 'utf8'));
const VOORLOOP = 400; // ms na het begin van de scène
const inp = [], f = [], l = [];
tijden.forEach((s, i) => {
  const mp3 = path.join(dir, 'stem-a', s.id + '.mp3');
  if (!fs.existsSync(mp3)) throw new Error('Ontbreekt: ' + mp3);
  inp.push('-i', mp3);
  const d = s.start + VOORLOOP;
  f.push(`[${i + 1}:a]adelay=${d}|${d},aresample=44100[a${i}]`);
  l.push(`[a${i}]`);
});
f.push(`${l.join('')}amix=inputs=${tijden.length}:normalize=0,loudnorm=I=-16:TP=-1.5[a]`);
f.push('[0:v]tpad=stop_mode=clone:stop_duration=2[v]');
const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, 'video-a.mp4'), ...inp,
  '-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k',
  '-movflags', '+faststart', (process.argv[2] || path.join(dir, 'video-a-stem.mp4'))], { stdio: 'inherit' });
process.exit(r.status);
