import {Easing, interpolate} from 'remotion';

export const FPS = 60;
export const BEAT = 30; // 120 BPM @ 60fps
export const TOTAL = 32 * BEAT; // 960 frames = 16s
export const b = (n: number) => n * BEAT; // beat -> frame

// Section boundaries (in beats, as briefed)
export const S = {
  ringPull: b(0),
  snap: b(4),
  swapTo2D: b(5), // camera finishes whip into the ring -> 2D takes over
  speedo: b(8),
  limit: b(13),
  dive: b(14),
  words: [b(15), b(17), b(19), b(21)],
  collapse: b(22), // 11.0s: O -> can rim
  spin: b(23), // 11.5s: spin starts
  stop: b(25), // 12.5s: dead stop
  lap: b(26), // 13.0s: giant LAP slams in
  goAgain: b(27), // 13.5s: "Go again."
  push: b(30),
  end: b(32),
};

export const C = {
  black: '#000000',
  off: '#f1ede4',
  orange: '#ff5a0a',
};

// Snappy moves: fast attack, hard stop.
export const snap = Easing.bezier(0.85, 0, 0.15, 1);
export const whip = Easing.bezier(0.7, 0, 0.1, 1);
export const out = Easing.bezier(0.1, 0.9, 0.2, 1);

export const ramp = (
  f: number,
  from: number,
  to: number,
  a = 0,
  z = 1,
  ease: (t: number) => number = snap,
) =>
  interpolate(f, [from, to], [a, z], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: ease,
  });

export const lerp = (a: number, z: number, t: number) => a + (z - a) * t;
