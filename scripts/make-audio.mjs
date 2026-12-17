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

// ---------- extra layers ----------
const arpNote = (freq, len = 0.11) => { // plucky square-ish 16th
  const d = buf(len);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let v = 0;
    for (let h = 1; h <= 7; h += 2) v += Math.sin(2 * Math.PI * freq * h * t) / h;
    const env = Math.min(1, t * 800) * Math.exp(-t * 26);
    lp += (v - lp) * 0.35;
    d[i] = lp * env;
  }
  return d;
};
const stab = (freqs, len = 0.22) => { // short saw chord on the beat
  const d = buf(len);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const f of freqs) for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * t) / h;
    d[i] = v * Math.min(1, t * 600) * Math.exp(-t * 14) * 0.25;
  }
  return d;
};
const crash = (len = 1.6) => {
  const d = buf(len);
  let prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const n = noise();
    const hp = n - prev; prev = n;
    d[i] = hp * Math.exp(-t * 3.2) * (0.6 + 0.4 * Math.exp(-t * 30));
  }
  return d;
};
const riser = (len) => { // noise sweep + gliding tone, both swelling
  const d = buf(len);
  let lp = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, x = t / len;
    lp += (noise() - lp) * (0.02 + 0.6 * x * x);
    const f = 220 * Math.pow(8, x);
    ph += (2 * Math.PI * f) / SR;
    d[i] = (lp * 1.4 + Math.sin(ph) * 0.35) * Math.pow(x, 1.8);
  }
  return d;
};

// ---------- arrangement: one premixed, limited master (public/audio/mix.wav) ----------
// beat b starts at b*0.5s. Key moments: crack 2.0s, layer A 4.0s, layer B + dive 7.0s,
// riser 9.0-10.75s, silence 10.75-11.0s, hit 11.0s (O -> rim), spin 11.5s, stop hit 12.5s,
// LAP slam 13.0s, "Go again." 13.5s, push 15.0s.
const TOTAL = 32 * BEAT;
const mix = buf(TOTAL);
const K = kick(), C = clap(), H = hat(), OH = hat(0.18), T = tick();
const roots = [41.2, 41.2, 49.0, 36.7]; // E1 E1 G1 D1 per bar
const arpSeq = [329.6, 392.0, 493.9, 659.3, 493.9, 392.0, 329.6, 493.9]; // E4 G4 B4 E5...
const CR = crash();

for (let b = 0; b < 32; b++) {
  const t = b * BEAT;
  const bar = Math.floor(b / 4);
  const inBar = b % 4;
  if (b < 4) { // intro: ticking only
    add(mix, T, t, 0.5);
    add(mix, T, t + BEAT / 2, 0.25);
    continue;
  }
  if (b === 25) continue; // 12.5-13.0: dead stop, a full beat of stillness (hit tail only)
  add(mix, K, t, 1.0);
  if (inBar === 1 || inBar === 3) add(mix, C, t, 0.55);
  add(mix, OH, t + BEAT / 2, 0.2);
  add(mix, H, t + BEAT / 4, 0.12);
  add(mix, H, t + (3 * BEAT) / 4, 0.12);
  if (b >= 4 && b < 8) add(mix, T, t + BEAT / 2, 0.3); // stopwatch ticks
  add(mix, bassNote(roots[bar % 4], BEAT * 0.45), t + BEAT / 2, 0.55);
  // LAYER A from 4.0s: 16th-note arp
  if (b >= 8) for (let s16 = 0; s16 < 4; s16++) add(mix, arpNote(arpSeq[(b * 4 + s16) % 8]), t + (s16 * BEAT) / 4, 0.16);
  // LAYER B from 7.0s (tunnel): double-time kick + stab chord on every beat
  if (b >= 14 && b < 22) {
    add(mix, K, t + BEAT / 2, 0.55);
    add(mix, stab([164.8, 246.9, 329.6]), t, 0.5);
  }
  if (b >= 26) add(mix, stab([164.8, 246.9, 329.6]), t, 0.35); // end section keeps the stab
}
// riser 9.0 -> 10.75, with a snare roll tightening into the silence
add(mix, riser(1.75), 9.0, 0.55);
for (let t = 9.75; t < 10.75; ) {
  const step = t < 10.25 ? BEAT / 4 : BEAT / 8;
  add(mix, C, t, 0.25 + 0.35 * ((t - 9.75) / 1.0));
  t += step;
}
// half a beat of silence before the hit: hard mute everything 10.75 -> 11.0
mix.fill(0, Math.round(10.75 * SR), Math.round(11.0 * SR));
// hits (added after the mute so their own starts are clean)
add(mix, canCrack(), 119 / 60);
add(mix, whoosh(1.0, 0.8), 7.0 - 0.8, 0.8); // dive peak lands on 7.0
add(mix, bassHit(), 11.0, 1.0); // O lands on the rim
add(mix, CR, 11.0, 0.45);
add(mix, K, 11.0, 1.0);
const BH = bassHit();
// stop hit at 12.5: shorten the tail so 13.0 is clean
const stopHit = BH.slice(0, Math.round(0.5 * SR)).map((v, i, a) => v * Math.min(1, (a.length - i) / (0.06 * SR)));
add(mix, stopHit, 12.5, 0.9);
add(mix, K, 13.0, 1.0); // LAP slam
add(mix, CR, 13.0, 0.4);
add(mix, whoosh(1.0, 0.8), 15.25 - 0.8, 0.6); // final push

// master: gentle soft-clip limiter, then normalise to -1.5 dBFS (AAC overshoot headroom)
let pk = 0;
for (const v of mix) pk = Math.max(pk, Math.abs(v));
for (let i = 0; i < mix.length; i++) mix[i] = Math.tanh((mix[i] / pk) * 1.6) / Math.tanh(1.6);
const writeMaster = (name, data, peakDb) => {
  let p = 0;
  for (const v of data) p = Math.max(p, Math.abs(v));
  const g = Math.pow(10, peakDb / 20) / p;
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i] * g)) * 32767), 44 + i * 2);
  fs.writeFileSync(path.join(OUT, name), b);
  console.log('wrote', name, 'peak', peakDb, 'dBFS');
};
writeMaster('mix.wav', mix, -1.5);
