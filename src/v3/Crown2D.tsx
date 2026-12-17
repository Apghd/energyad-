import React from 'react';
import {random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {C, lerp} from '../timing';
import {DEEP, GREY, HL, lineD, Pt, smoothPath, Streak} from './Liquid2D';
import {canToWorld, project, spinSpeedAt} from './motion';
import {V} from './timeline';

// Flat 2D splash crown, anchored in the 3D world round the can's base so it sits right
// with the 3D can and the camera's dolly. Back layer (inner wall) is drawn behind the can,
// front layer (outer wall + base) in front. Liquid style = the approved dial.
const RB = 1.3; // base radius (world)
const K = 14; // points, symmetric about the camera axis
const HMAX = 4.4;
const smooth = (x: number) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};
const tOf = (f: number) => (f - V.crownStart) / 60;

// crown height (world): erupts fast, hangs, falls back; base sinks out of frame by ~12.7s
const heightAt = (t: number) => HMAX * (1 - Math.exp(-t * 4.2)) * (1 - smooth((t - 1.1) / 1.25));
// base sits just below the frame edge, so the crown is cropped by the frame (no horizon)
const baseYAt = (t: number) => -0.45 - 3.2 * smooth((t - 1.45) / 1.2);

// top edge of the crown at angle phi (0 = toward camera): wall + sharp curved points
const edge = (phi: number, t: number) => {
  const H = heightAt(t);
  let bump = 0;
  for (let k = 0; k < K; k++) {
    const pk = ((k + 0.5) / K) * Math.PI * 2;
    let d = Math.abs(phi - pk) % (Math.PI * 2);
    d = Math.min(d, Math.PI * 2 - d);
    const tall = 0.8 + 0.2 * Math.cos(2 * pk); // symmetric left/right
    bump = Math.max(bump, tall * Math.exp(-(d * d) / 0.0036));
  }
  const h = H * (0.42 + 0.58 * bump);
  // points curve outward toward their tips
  const flare = 0.3 * H + 0.45 * H * bump * bump;
  return {h, r: RB + flare};
};
const P = (f: number, phi: number, r: number, y: number) => project(f, new THREE.Vector3(Math.sin(phi) * r, y, Math.cos(phi) * r));

const crownLayer = (f: number, front: boolean) => {
  const t = tOf(f);
  const yb = baseYAt(t);
  const N = 160;
  const top: Pt[] = [];
  const base: Pt[] = [];
  // front half: phi in [-pi/2, pi/2]; back half: [pi/2, 3pi/2]
  for (let i = 0; i <= N; i++) {
    const phi = (front ? -Math.PI / 2 : Math.PI / 2) + (i / N) * Math.PI;
    const e = edge(phi, t);
    const p = P(f, phi, e.r, yb + e.h);
    top.push([p.x, p.y]);
    const q = P(f, phi, RB, yb);
    base.push([q.x, q.y]);
  }
  return {top, base, yb};
};

// tip drops: break off the points and fly up and out (ballistic, never on the beat)
const TIPS = Array.from({length: K}, (_, k) => ({
  phi: ((k + 0.5) / K) * Math.PI * 2,
  r: 0.07 + 0.05 * random(`ctr${k}`),
  v: 2.2 + 1.4 * random(`ctv${k}`),
  d: 0.18 + 0.2 * random(`ctd${k}`),
}));
const tipDrop = (f: number, tp: (typeof TIPS)[number]) => {
  const t = tOf(f) - tp.d;
  if (t <= 0) return null;
  const e = edge(tp.phi, tp.d);
  const yb = baseYAt(tp.d);
  const r0 = e.r + 0.05;
  const vx = 0.9 * tp.v * 0.4, vy = tp.v;
  const rr = r0 + vx * t;
  const y = yb + e.h + 0.1 + vy * t - 4.9 * t * t;
  const a = P(f, tp.phi, rr, y);
  const dt = 0.05;
  const b = P(f, tp.phi, rr - vx * dt, y - (vy - 9.8 * t) * dt);
  return {head: [a.x, a.y] as Pt, tail: [b.x, b.y] as Pt, w: tp.r * 260, front: Math.cos(tp.phi) > 0};
};

// a falling drop: round head, short soft motion streak behind it (never a spike)
const RoundDrop: React.FC<{x: number; y: number; vx: number; vy: number; r: number}> = ({x, y, vx, vy, r}) => {
  const sp = Math.hypot(vx, vy);
  if (sp < 1e-3 || r < 0.5) return null;
  const L = Math.max(0.6 * r, Math.min(2.0 * r, sp * 0.01));
  return <Streak from={[x - (vx / sp) * L, y - (vy / sp) * L]} to={[x, y]} w={r * 2} tailW={r * 0.7} />;
};

// ice: bold angular off-white and grey shapes, thrown out of the splash
const ICE = Array.from({length: 7}, (_, i) => {
  const n = 5 + (i % 2);
  const pts: Pt[] = Array.from({length: n}, (_, j) => {
    const a = (j / n) * Math.PI * 2 + (random(`ia${i}${j}`) - 0.5) * 0.6;
    const r = 0.75 + random(`ir${i}${j}`) * 0.35;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  return {
    pts,
    size: 58 + random(`is${i}`) * 52,
    vx: (i % 2 ? 1 : -1) * (260 + random(`ivx${i}`) * 520),
    vy: -(1050 + random(`ivy${i}`) * 520),
    w: (random(`iw${i}`) - 0.5) * 9,
    d: 0.08 + random(`id${i}`) * 0.18,
    front: i % 3 !== 0,
    x0: (random(`ix${i}`) - 0.5) * 260,
  };
});
const Ice: React.FC<{f: number; front: boolean}> = ({f, front}) => {
  const t = tOf(f);
  const c = project(f, new THREE.Vector3(0, baseYAt(0) + 0.9, 0));
  return (
    <>
      {ICE.map((ic, i) => {
        if (ic.front !== front) return null;
        const tt = t - ic.d;
        if (tt <= 0) return null;
        const x = c.x + ic.x0 + ic.vx * tt;
        const y = c.y + ic.vy * tt + 1500 * tt * tt;
        if (y > 1300) return null;
        const rot = (ic.w * tt * 180) / Math.PI;
        const s = ic.size * (0.6 + 0.4 * Math.min(1, tt * 4));
        const poly = ic.pts.map(([px, py]) => [px * s, py * s] as Pt);
        // lit facet: the shape's upper-left part, pulled in
        const facet = poly.filter(([px, py]) => px + py < s * 0.3).map(([px, py]) => [px * 0.78 - s * 0.05, py * 0.78 - s * 0.05] as Pt);
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`}>
            <path d={lineD(poly) + 'Z'} fill={GREY} />
            {facet.length >= 2 && <path d={lineD([[s * 0.05, s * 0.05], ...facet]) + 'Z'} fill={C.off} />}
            <path d={lineD(poly.slice(0, 3))} fill="none" stroke={C.off} strokeWidth={HL} strokeLinejoin="round" />
          </g>
        );
      })}
    </>
  );
};

export const CrownBack: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.crownStart || f > V.settle + 45) return null;
  const {top, base, yb} = crownLayer(f, false);
  const floor: Pt[] = Array.from({length: 96}, (_, i) => {
    const phi = (i / 96) * Math.PI * 2;
    const q = P(f, phi, RB + 0.02, yb);
    return [q.x, q.y];
  });
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      {/* inner wall seen over the far rim: the deeper orange */}
      <path d={lineD([...top, ...[...base].reverse()]) + 'Z'} fill={DEEP} />
      {/* the liquid surface inside the crown (the can comes up through it) */}
      <path d={lineD(floor) + 'Z'} fill={C.orange} />

      <path d={smoothPath(top, false)} fill="none" stroke={C.orange} strokeWidth={10} />
      <Ice f={f} front={false} />
      {TIPS.map((tp, i) => {
        const d = tipDrop(f, tp);
        if (!d || d.front) return null;
        return <RoundDrop key={i} x={d.head[0]} y={d.head[1]} vx={(d.head[0] - d.tail[0]) / 0.05} vy={(d.head[1] - d.tail[1]) / 0.05} r={d.w / 2} />;
      })}
    </svg>
  );
};

// droplets thrown off the can while it spins fastest (tangential, from its silhouette)
const SPIN_DROPS = Array.from({length: 40}, (_, i) => ({
  te: V.launch + 14 + random(`sdt${i}`) * 44,
  y: 0.6 + random(`sdy${i}`) * 3.9,
  side: random(`sds${i}`) < 0.65 ? 1 : -1,
  v: 900 + random(`sdv${i}`) * 900,
  up: -160 + random(`sdu${i}`) * 260,
  r: 5 + random(`sdr${i}`) ** 2 * 16,
}));

// the splash falling back: drops rain down past the can as it settles
const RAIN = Array.from({length: 22}, (_, i) => ({
  x: 260 + random(`rx${i}`) * 1400,
  t0: 11.15 + random(`rt${i}`) * 1.25,
  y0: -120 + random(`ry${i}`) * 420,
  r: 6 + random(`rr${i}`) ** 1.6 * 20,
  v0: 150 + random(`rv${i}`) * 300,
}));

export const CrownFront: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.crownStart || f > V.settle + 50) return null;
  const {top, base} = crownLayer(f, true);
  const body = [...top, ...[...base].reverse()];
  // highlight line just inside the top edge, on the left half (upper-left light)
  const hl = top.slice(0, Math.round(top.length * 0.42)).map(([x, y]) => [x, y + 8] as Pt);
  const deepBand = top.map(([x, y]) => [x, y + 30] as Pt);
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      <path d={lineD(body) + 'Z'} fill={C.orange} />
      <path d={smoothPath(deepBand, false)} fill="none" stroke={DEEP} strokeWidth={30} />
      <path d={smoothPath(hl, false)} fill="none" stroke={C.off} strokeWidth={HL} strokeLinecap="round" />
      <Ice f={f} front />
      {TIPS.map((tp, i) => {
        const d = tipDrop(f, tp);
        if (!d || !d.front) return null;
        return <RoundDrop key={i} x={d.head[0]} y={d.head[1]} vx={(d.head[0] - d.tail[0]) / 0.05} vy={(d.head[1] - d.tail[1]) / 0.05} r={d.w / 2} />;
      })}
      {RAIN.map((d, i) => {
        const tt = f / 60 - d.t0;
        if (tt <= 0) return null;
        const y = d.y0 + d.v0 * tt + 1700 * tt * tt;
        if (y > 1200) return null;
        const vy = d.v0 + 3400 * tt;
        return <RoundDrop key={`r${i}`} x={d.x} y={y} vx={0} vy={vy} r={d.r} />;
      })}
      {SPIN_DROPS.map((d, i) => {
        const tt = (f - d.te) / 60;
        if (tt <= 0 || tt > 1.2) return null;
        const e = project(d.te, canToWorld(d.te, new THREE.Vector3(d.side, d.y, 0)));
        const sp = Math.min(1.4, Math.abs(spinSpeedAt(d.te)) / 0.06); // faster spin, faster drops
        const x = e.x + d.side * d.v * sp * tt;
        const y = e.y + d.up * tt + 900 * tt * tt;
        const vx = d.side * d.v * sp, vy = d.up + 1800 * tt;
        return <RoundDrop key={`s${i}`} x={x} y={y} vx={vx} vy={vy} r={d.r} />;
      })}
    </svg>
  );
};

export {lerp};
