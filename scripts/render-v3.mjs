// V3 renders. Frames are rendered at 1920x1080 (concurrency 1: software WebGL tears with
// more tabs), in resumable chunks.
//   node scripts/render-v3.mjs frames <dir> <sub> [from] [to]   sub=1: plain 60fps; sub=8: 8 samples/frame (BlurV3)
//   node scripts/render-v3.mjs encode <dir> <sub> <out.mp4>       average groups, 960x540, mux mix_v3.wav
import {bundle} from '@remotion/bundler';
import {renderFrames, selectComposition} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [mode, dir, subS, a3, a4] = process.argv.slice(2);
const sub = Number(subS);
const browserExecutable = '/usr/bin/google-chrome';
const chromiumOptions = {gl: 'swangle'};

if (mode === 'frames') {
  const id = sub === 1 ? 'LapV3' : 'BlurV3';
  const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts')});
  const inputProps = sub === 1 ? {} : {start: 0, comp: 'v3'};
  const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable, chromiumOptions});
  const from = Number(a3 ?? 0), to = Number(a4 ?? composition.durationInFrames - 1);
  fs.mkdirSync(dir, {recursive: true});
  const CH = 160;
  const t = Date.now();
  for (let s = from; s <= to; s += CH) {
    const e = Math.min(to, s + CH - 1);
    const have = fs.readdirSync(dir).filter((n) => { const k = parseInt(n.slice(2), 10); return k >= s && k <= e; }).length;
    if (have === e - s + 1) continue;
    await renderFrames({
      composition, serveUrl, inputProps, browserExecutable, chromiumOptions, frameRange: [s, e],
      outputDir: dir, imageFormat: 'jpeg', jpegQuality: 94, scale: 1, concurrency: 1,
      imageSequencePattern: 'f-[frame].[ext]', onStart: () => {},
    });
    console.log(`frames ${e + 1}/${to + 1} ${((Date.now() - t) / 60000).toFixed(1)}min`);
  }
  console.log('FRAMES DONE');
} else if (mode === 'encode') {
  const out = a3;
  const acc = path.join(path.dirname(dir), path.basename(dir) + '-acc');
  fs.mkdirSync(acc, {recursive: true});
  execFileSync('python3', [path.resolve('scripts/accumulate.py'), dir, acc, String(sub)], {stdio: 'inherit'});
  execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error',
    '-framerate', '60', '-pattern_type', 'glob', '-i', path.join(acc, 'o-*.png'),
    '-i', path.resolve('public/audio/mix_v3.wav'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '160k', '-shortest', out], {stdio: 'inherit'});
  console.log('wrote', out, (fs.statSync(out).size / 1e6).toFixed(2) + 'MB', 'ACC', acc);
}
