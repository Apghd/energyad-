// 60fps motion-blur test: renders the SmoothTest harness (8 sub-frames per 60fps
// frame, 180-degree shutter) at full res, averages each group of 8, downscales to
// 960x540 and muxes the matching slice of the master.
// Usage: node scripts/render-smooth.mjs out/smooth_test.mp4 [startFrame=600]
import {bundle} from '@remotion/bundler';
import {renderFrames, selectComposition} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const output = process.argv[2] ?? 'out/smooth_test.mp4';
const start = Number(process.argv[3] ?? 600);
const SUB = 8;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lapsmooth-'));
const subDir = path.join(work, 'sub');
const outDir = path.join(work, 'out');
const browserExecutable = '/usr/bin/google-chrome';
const chromiumOptions = {gl: 'swangle'};

const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts')});
console.log('BUNDLED');
const inputProps = {start};
const composition = await selectComposition({serveUrl, id: 'SmoothTest', inputProps, browserExecutable, chromiumOptions});
const t = Date.now();
await renderFrames({
  composition, serveUrl, inputProps, browserExecutable, chromiumOptions,
  outputDir: subDir, imageFormat: 'jpeg', jpegQuality: 95, scale: 1, concurrency: 1,
  imageSequencePattern: 's-[frame].[ext]', onStart: () => {},
  onFrameUpdate: (n) => { if (n % 80 === 0) console.log(`sub ${n}/${composition.durationInFrames} ${((Date.now() - t) / 1000).toFixed(0)}s`); },
});
fs.mkdirSync(outDir);
execFileSync('python3', [path.resolve('scripts/accumulate.py'), subDir, outDir, String(SUB)], {stdio: 'inherit'});
execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error',
  '-framerate', '60', '-pattern_type', 'glob', '-i', path.join(outDir, 'o-*.png'),
  '-ss', String(start / 60), '-t', String(composition.durationInFrames / SUB / 60), '-i', path.resolve('public/audio/mix.wav'),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  '-c:a', 'aac', '-b:a', '160k', '-shortest', output], {stdio: 'inherit'});
console.log('wrote', output, (fs.statSync(output).size / 1e6).toFixed(2) + 'MB');
console.log('WORK', work);
