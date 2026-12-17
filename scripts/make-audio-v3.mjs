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


// ================= V3 ("drink") arrangement -> public/audio/mix_v3.wav =================
// Sections get clearly bigger: intro (0-2) < pour (2-4) < dial (4-7) < tunnel (7-10)
// < drop (10.2-12.5) < end (12.5-15). 15-16 falls back to the intro for the loop.
const fizz = (len) => { // carbonation: bright hiss + random micro-pops, thinning out
  const d = buf(len);
  let prev = 0, lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const n = noise();
    const hp = n - prev; prev = n;
    lp += (hp - lp) * 0.5;
    const dens = 0.004 * Math.exp(-t * 0.6);
    const pop = rnd() < dens ? (rnd() * 2 - 1) * 2.5 : 0;
    d[i] = (lp * 0.5 + pop) * Math.min(1, t * 30) * Math.exp(-t * 0.45);
  }
  return d;
};
const liquidWhoosh = (len, peakAt) => { // whoosh + gurgle (AM) + rising bubble chirps
  const w = whoosh(len, peakAt);
  for (let i = 0; i < w.length; i++) {
    const t = i / SR;
    w[i] *= 0.75 + 0.25 * Math.sin(2 * Math.PI * 17 * t + Math.sin(t * 9) * 2);
  }
  for (let k = 0; k < 14; k++) {
    const t0 = rnd() * len * 0.9, f0 = 500 + rnd() * 900, dur = 0.04 + rnd() * 0.05;
    const o = Math.round(t0 * SR);
    for (let i = 0; i < dur * SR && o + i < w.length; i++) {
      const t = i / SR;
      w[o + i] += Math.sin(2 * Math.PI * f0 * (1 + t * 14) * t) * Math.exp(-t * 60) * 0.25;
    }
  }
  return w;
};
const clink = () => { // ice: inharmonic glassy partials + tick
  const d = buf(0.5);
  const fr = [2150 + rnd() * 300, 3480 + rnd() * 400, 5230 + rnd() * 500, 7900];
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let v = 0;
    fr.forEach((f, k) => (v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (18 + k * 14)) / (k + 1)));
    d[i] = v * 0.6 + (t < 0.002 ? noise() * 0.6 : 0);
  }
  return d;
};
const drip = () => { // quiet plink for the sliding drops
  const d = buf(0.12);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = Math.sin(2 * Math.PI * (900 + 1400 * t * 8) * t) * Math.exp(-t * 45) * 0.4;
  }
  return d;
};
const pad = (len, freqs) => {
  const d = buf(len);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const f of freqs) v += Math.sin(2 * Math.PI * f * t + Math.sin(t * 0.7) * 0.4) + 0.3 * Math.sin(2 * Math.PI * f * 2.003 * t);
    d[i] = v * Math.min(1, t * 2) * Math.min(1, (len - t) * 4) * 0.2;
  }
  return d;
};

const TOTAL = 16;
const music = buf(TOTAL);
const sfx = buf(TOTAL);
const K = kick(), CL = clap(), H = hat(), OH = hat(0.18), CR = crash(), BH = bassHit();
const roots = [41.2, 41.2, 49.0, 36.7];
const arpSeq = [329.6, 392.0, 493.9, 659.3, 493.9, 392.0, 329.6, 493.9];
// section energy (music bus gain) by time
const SECT = [[0, 0.32], [2.0, 0.42], [4.0, 0.72], [7.0, 0.82], [10.2, 0.92], [12.5, 1.0], [15.0, 0.55], [15.6, 0.32]];
const gainAt = (t) => { let g = SECT[0][1]; for (const [s, v] of SECT) if (t >= s) g = v; return g; };
const sec = (t) => (t < 2 ? 0 : t < 4 ? 1 : t < 7 ? 2 : t < 10.2 ? 3 : t < 12.5 ? 4 : t < 15 ? 5 : 0);
const BASS = roots.map((r) => bassNote(r, 0.24));
const ARP = arpSeq.map((fq) => arpNote(fq));
const STAB = stab([164.8, 196.0, 246.9]);
const STAB2 = stab([82.4, 164.8, 246.9, 329.6], 0.3);

for (let s16 = 0; s16 < TOTAL * 8; s16++) {
  const t = s16 * 0.125; // 16th notes
  const s = sec(t);
  const g = gainAt(t);
  const onBeat = s16 % 4 === 0, eighth = s16 % 2 === 0;
  const beatN = Math.floor(s16 / 4);
  const bar = Math.floor(beatN / 4) % 4;
  if (t >= 6.5 && t < 7.0) continue; // MAX: the music stops dead for the overflow
  if (t >= 9.8 && t < 10.2) continue; // fly-through: only the whoosh
  // kick: every beat from the start, double-time in the tunnel and the drop
  if (onBeat) add(music, K, t, (0.45 + 0.12 * s) * g);
  if ((s === 3 || s === 4 || s === 5) && s16 % 4 === 2) add(music, K, t, 0.4 * g);
  // hats: 8ths in the intro, 16ths from the pour
  if (s === 0 && eighth) add(music, H, t, 0.12 * g);
  if (s >= 1) add(music, H, t, (eighth ? 0.22 : 0.13) * g);
  if (s >= 2 && s16 % 4 === 2) add(music, OH, t, 0.2 * g);
  // clap on 2 and 4 from the pour
  if (s >= 1 && onBeat && beatN % 2 === 1) add(music, CL, t, 0.5 * g);
  // bass 8ths from the pour, 16ths in the drop and the end
  if (s >= 1 && (eighth || s >= 4)) add(music, BASS[bar], t, (0.45 + 0.08 * s) * g);
  // arp from the dial
  if (s >= 2) add(music, ARP[s16 % 8], t, 0.22 * g);
  // stabs: tunnel on the beat, drop/end on every 8th
  if (s === 3 && onBeat) add(music, STAB, t, 0.4 * g);
  if (s >= 4 && eighth) add(music, s === 5 ? STAB2 : STAB, t, 0.42 * g);
}
// intro pad (also returns for the loop tail), and a low pad under the end section
add(music, pad(2.2, [82.4, 123.5]), 0, 0.5);
add(music, pad(1.2, [82.4, 123.5]), 14.9, 0.45);
add(music, pad(2.6, [41.2, 82.4, 98.0]), 12.5, 0.55);
// riser into the fly-through
add(music, riser(1.0), 8.8, 0.55);

// SFX
for (const tt of [0.35, 0.9, 1.3]) add(sfx, drip(), tt, 0.35);
for (const tt of [15.3, 15.75]) add(sfx, drip(), tt, 0.3);
add(sfx, canCrack(), 2.0 - 0.004, 1.2);
add(sfx, fizz(5.2), 2.02, 0.55);
add(sfx, liquidWhoosh(0.9, 0.12), 2.02, 1.1); // burst at the camera
add(sfx, liquidWhoosh(1.1, 0.75), 2.4, 0.5); // gathers into the circle
add(sfx, BH.slice(0, Math.round(0.6 * SR)), 6.5, 0.9); // MAX
add(sfx, CR, 6.5, 0.45);
add(sfx, liquidWhoosh(0.8, 0.3), 6.55, 0.6); // overflow
add(sfx, liquidWhoosh(0.9, 0.35), 6.8, 0.9); // dive
for (const tt of [7.6, 8.4, 9.2]) add(sfx, whoosh(0.5, 0.42), tt - 0.42, 0.45); // words past the lens
add(sfx, liquidWhoosh(0.7, 0.42), 9.78, 1.1); // fly through the O
add(sfx, K, 10.2, 1.0);
add(sfx, CR, 10.2, 0.6);
add(sfx, liquidWhoosh(0.9, 0.1), 10.1, 0.9); // splash crown
for (const [tt, g] of [[10.42, 0.7], [10.55, 0.55], [10.63, 0.6], [10.8, 0.45], [10.95, 0.4], [11.2, 0.3]]) add(sfx, clink(), tt, g);
add(sfx, whoosh(0.6, 0.35), 10.6, 0.4); // spin
add(sfx, BH, 12.5, 1.25); // LAP slam + can settles
add(sfx, CR, 12.5, 0.55);
add(sfx, liquidWhoosh(1.0, 0.85), 15.0, 0.7); // push back into the wet can

const mix = buf(TOTAL);
for (let i = 0; i < mix.length; i++) mix[i] = music[i] + sfx[i];
let pk = 0;
for (const v of mix) pk = Math.max(pk, Math.abs(v));
for (let i = 0; i < mix.length; i++) mix[i] = Math.tanh((mix[i] / pk) * 1.5) / Math.tanh(1.5);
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
writeMaster('mix_v3.wav', mix, -1.5);
// section loudness report (RMS dBFS), to check each section is bigger than the last
const rms = (a, z) => { let s = 0, n = 0; const g = Math.pow(10, -1.5 / 20) / Math.max(...mix.slice(0, 1).map(() => 1)); for (let i = Math.round(a * SR); i < z * SR; i++) { s += mix[i] * mix[i]; n++; } return (10 * Math.log10(s / n)).toFixed(1); };
console.log('section RMS (pre-gain):', [[0, 2], [2, 4], [4, 6.5], [7, 9.8], [10.2, 12.5], [12.5, 15]].map(([a, z]) => `${a}-${z}s ${rms(a, z)}`).join(' | '));
