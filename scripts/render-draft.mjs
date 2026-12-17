// Draft render: rendered at 1920x1080 then downscaled to 960x540 by ffmpeg
// (Remotion scale:0.5 tears the software-WebGL canvas at random frames), 30fps (every 2nd frame of the 60fps comp), with sound.
// Usage: node scripts/render-draft.mjs out/draft1.mp4
import {bundle} from '@remotion/bundler';
import {renderFrames, renderMedia, selectComposition} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const output = process.argv[2] ?? 'out/draft.mp4';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lapdraft-'));
const framesDir = path.join(work, 'frames');
const browserExecutable = '/usr/bin/google-chrome'; // remotion.media is blocked here
const chromiumOptions = {gl: 'swangle'};

const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts')});
const composition = await selectComposition({serveUrl, id: 'LapAd', browserExecutable, chromiumOptions});

let t = Date.now();
await renderFrames({
  composition, serveUrl, browserExecutable, chromiumOptions,
  outputDir: framesDir, imageFormat: 'jpeg', jpegQuality: 92, scale: 1,
  everyNthFrame: 2, concurrency: 1, // >1 tab tears frames: tabs share SwiftShader
  imageSequencePattern: 'f-[frame].[ext]',
  onStart: () => {},
  onFrameUpdate: (n) => { if (n % 40 === 0) console.log(`frames ${n}/480 ${((Date.now() - t) / 1000).toFixed(0)}s`); },
});
console.log('frames done', ((Date.now() - t) / 1000).toFixed(0) + 's');

t = Date.now();
const wav = path.join(work, 'audio.wav');
await renderMedia({composition, serveUrl, browserExecutable, chromiumOptions, codec: 'wav', outputLocation: wav, concurrency: 3});
console.log('audio done', ((Date.now() - t) / 1000).toFixed(0) + 's');

fs.mkdirSync(path.dirname(output), {recursive: true});
execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error',
  '-framerate', '30', '-pattern_type', 'glob', '-i', path.join(framesDir, 'f-*.jpeg'),
  '-i', wav,
  '-vf', 'scale=960:540:flags=lanczos',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  '-c:a', 'aac', '-b:a', '160k', '-shortest', output], {stdio: 'inherit'});
console.log('wrote', output, (fs.statSync(output).size / 1e6).toFixed(2) + 'MB');
console.log('FRAMES_DIR', framesDir);
