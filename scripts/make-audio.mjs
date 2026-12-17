// Generates the LAP soundtrack entirely in code.
// 120 BPM, 60fps video => 1 beat = 0.5s = 30 frames. 32 beats = 16s.
// Outputs mono 16-bit WAVs into public/audio/.
import fs from 'node:fs';
import path from 'node:path';

const SR = 44100;
const BPM = 120;
const BEAT = 60 / BPM; // 0.5s
const OUT = path.resolve('public/audio');
fs.mkdirSync(OUT, {recursive: true});

// deterministic noise
let seed = 1337;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const noise = () => rnd() * 2 - 1;

const buf = (seconds) => new Float32Array(Math.ceil(seconds * SR));

const writeWav = (name, data, gain = 1) => {
  // normalise to -1 dBFS peak, then apply gain
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const norm = peak > 0 ? (0.89 / peak) * gain : 1;
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data.length * 2, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) {
    const s = Math.max(-1, Math.min(1, data[i] * norm));
    b.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT, name), b);
  console.log('wrote', name, (data.length / SR).toFixed(2) + 's');
};

const add = (dst, src, atSec, gain = 1) => {
  const o = Math.round(atSec * SR);
  for (let i = 0; i < src.length && o + i < dst.length; i++) {
    if (o + i >= 0) dst[o + i] += src[i] * gain;
  }
};

const softclip = (x, drive = 1) => Math.tanh(x * drive);

// ---------- instruments ----------
const kick = () => {
  const d = buf(0.45);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const f = 45 + 140 * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t * 7.5);
    const click = Math.exp(-t * 900) * noise() * 0.4;
    d[i] = softclip(Math.sin(ph) * env * 1.6 + click, 1.4);
  }
  return d;
};

const clap = () => {
  const d = buf(0.3);
  let lp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    // three quick bursts then tail
    const bursts = [0, 0.011, 0.022].reduce(
      (a, o) => a + (t >= o ? Math.exp(-(t - o) * 180) : 0), 0);
    const env = bursts * 0.6 + Math.exp(-t * 16) * 0.7;
    const n = noise();
    const hp = n - prev; prev = n;          // crude highpass
    lp += (hp - lp) * 0.45;                 // tame the fizz
    d[i] = lp * env;
  }
  return d;
};

const hat = (len = 0.05) => {
  const d = buf(len + 0.02);
  let prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const n = noise();
    const hp = n - prev; prev = n;
    d[i] = hp * Math.exp(-t * (len < 0.06 ? 90 : 30));
  }
  return d;
};

const bassNote = (freq, len) => {
  const d = buf(len);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.min(1, t * 400) * Math.exp(-t * 5);
    const s = Math.sin(ph) + 0.35 * Math.sin(ph * 2) + 0.12 * Math.sin(ph * 3);
    d[i] = softclip(s * env, 2.2) * 0.8;
  }
  return d;
};

const tick = () => { // stopwatch tick
  const d = buf(0.03);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = Math.sin(2 * Math.PI * 3200 * t) * Math.exp(-t * 300);
  }
  return d;
};

// ---------- SFX ----------
const canCrack = () => {
  const d = buf(0.9);
  let lp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    // metallic snap: two sharp transients + ringing partials
    const snap = (t < 0.004 ? noise() : 0) * 1.0 +
      (t > 0.018 && t < 0.024 ? noise() * 0.8 : 0);
    const ring = [2830, 4120, 6550].reduce(
      (a, f, k) => a + Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (60 + k * 30)), 0) * 0.25;
    // gas hiss
    const n = noise();
    const hp = n - prev; prev = n;
    lp += (hp - lp) * 0.6;
    const hissEnv = t < 0.02 ? 0 : Math.min(1, (t - 0.02) * 60) * Math.exp(-(t - 0.02) * 4.2);
    d[i] = snap + ring + lp * hissEnv * 0.55;
  }
  return d;
};

const whoosh = (len = 1.0, peakAt = 0.8) => {
  const d = buf(len);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const x = t / peakAt;
    const env = t < peakAt ? Math.pow(x, 2.5) : Math.exp(-(t - peakAt) * 9);
    // sweeping lowpass cutoff
    const cut = 0.02 + 0.5 * Math.min(1, x) ** 2;
    lp += (noise() - lp) * cut;
    lp2 += (lp - lp2) * cut;
    d[i] = (lp - lp2 * 0.5) * env * 2.5;
  }
  return d;
};

const bassHit = () => {
  const d = buf(2.2);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const f = 32 + 90 * Math.exp(-t * 14);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t * 1.6);
    const click = Math.exp(-t * 500) * noise() * 0.6;
    d[i] = softclip(Math.sin(ph) * env * 2.5 + click, 2.5);
  }
  return d;
};

// ---------- arrangement (beat track only; SFX are separate stems) ----------
const TOTAL = 32 * BEAT;
const beat = buf(TOTAL + 0.5);
const K = kick(), C = clap(), H = hat(), OH = hat(0.18), T = tick();
const roots = [41.2, 41.2, 49.0, 36.7]; // E1 E1 G1 D1 per bar

for (let b = 0; b < 32; b++) {
  const t = b * BEAT;
  const bar = Math.floor(b / 4);
  const inBar = b % 4;
  const intro = b < 4;          // 0-4: just ticking
  const breakdown = b >= 26 && b < 28; // after can stops dead: space
  if (intro) {
    add(beat, T, t, 0.5);
    add(beat, T, t + BEAT / 2, 0.25);
    continue;
  }
  if (breakdown) {
    if (b === 26) add(beat, K, t, 1.0);
    add(beat, H, t + BEAT / 2, 0.15);
    continue;
  }
  add(beat, K, t, 1.0);
  if (inBar === 1 || inBar === 3) add(beat, C, t, 0.55);
  // offbeat open hat + 16th closed hats
  add(beat, OH, t + BEAT / 2, 0.22);
  add(beat, H, t + BEAT / 4, 0.12);
  add(beat, H, t + (3 * BEAT) / 4, 0.12);
  // tunnel section (14-22): double-time kick for drive
  if (b >= 14 && b < 22) add(beat, K, t + BEAT / 2, 0.55);
  // stopwatch section ticks on top
  if (b >= 4 && b < 8) add(beat, T, t + BEAT / 2, 0.3);
  // offbeat bass
  const r = roots[bar % 4];
  add(beat, bassNote(r, BEAT * 0.45), t + BEAT / 2, 0.55);
}
writeWav('beat.wav', beat, 0.85);

writeWav('crack.wav', canCrack());
writeWav('whoosh.wav', whoosh(1.0, 0.8));
writeWav('basshit.wav', bassHit());
