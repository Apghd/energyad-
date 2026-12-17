// Renders one still per beat section into out/stills/.
// Usage: node scripts/render-stills.mjs [frame ...]
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';

const STILLS = [
  [70, '01_ringpull_b0-4'],
  [200, '02_stopwatch_b4-8'],
  [398, '03_speedo-limit_b8-14'],
  [522, '04_tunnel-tired_b14-22'],
  [800, '05_hero-stop_b22-28'],
  [892, '06_lap-goagain_b28-32'],
];
const extra = process.argv.slice(2).map((n) => [Number(n), `frame_${n.padStart(3, '0')}`]);
const list = extra.length ? extra : STILLS;

// Remotion's headless-shell host (remotion.media) is blocked here, so use the system Chrome.
let browserExecutable = '/usr/bin/google-chrome';
if (process.env.LAP_CHROME) browserExecutable = process.env.LAP_CHROME;

const serveUrl = await bundle({entryPoint: path.resolve('src/index.ts')});
const chromiumOptions = {gl: 'swangle'};
const compId = process.env.LAP_COMP ?? 'LapAd';
const outDir = process.env.LAP_OUT ?? 'out/stills';
const composition = await selectComposition({serveUrl, id: compId, browserExecutable, chromiumOptions});
fs.mkdirSync(outDir, {recursive: true});
for (const [frame, name] of list) {
  const t = Date.now();
  const output = `${outDir}/${name}.png`;
  await renderStill({composition, serveUrl, frame, output, browserExecutable, chromiumOptions, imageFormat: 'png'});
  console.log(`frame ${frame} -> ${output} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
}
