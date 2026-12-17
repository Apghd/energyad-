import React from 'react';
import {Easing, random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {FONT} from '../font';
import {C, lerp, out, ramp} from '../timing';
import {OPENING, project} from './motion';
import {V} from './timeline';

// ONE liquid style (the approved dial): flat acid orange, one deeper orange, thin
// off-white highlight lines on the edges. Liquid moves on continuous time, never the beat.
export const DEEP = '#b83400';
export const GREY = '#3a3a3a';
export const HL = 5; // highlight line width (px at 1080p)

export type Pt = [number, number];
export const smoothPath = (pts: Pt[], closed = true) => {
  const n = pts.length;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], p1 = pts[i];
    const p2 = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return closed ? d + 'Z' : d;
};
export const lineD = (pts: Pt[]) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L');

// wobbly circle (liquid rim)
export const wobble = (cx: number, cy: number, R: number, t: number, seed: string, amp: number, n = 120): Pt[] => {
  const H = Array.from({length: 5}, (_, k) => ({
    a: amp * (0.4 + random(`${seed}a${k}`)) / (1 + k * 0.5),
    p: random(`${seed}p${k}`) * Math.PI * 2,
    w: (random(`${seed}w${k}`) - 0.5) * 3,
  }));
  return Array.from({length: n}, (_, i) => {
    const th = (i / n) * Math.PI * 2;
    let r = 1;
    H.forEach((h, k) => (r += h.a * Math.sin((k + 2) * th + h.p + h.w * t)));
    return [cx + Math.cos(th) * R * r, cy + Math.sin(th) * R * r] as Pt;
  });
};

// Bubble, exactly as in the approved dial: deep ring, orange core, small off-white fleck
export const Bubble: React.FC<{x: number; y: number; r: number; stretch?: number; angle?: number}> = ({x, y, r, stretch = 1, angle = 0}) => (
  <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${1 / Math.sqrt(stretch)} ${stretch})`}>
    <circle r={r} fill={DEEP} />
    <circle r={r * 0.78} cx={r * 0.08} cy={r * 0.1} fill={C.orange} />
    <ellipse rx={r * 0.3} ry={r * 0.17} cx={-r * 0.38} cy={-r * 0.42} transform={`rotate(-35 ${-r * 0.38} ${-r * 0.42})`} fill={C.off} />
  </g>
);

// Stretched drop / tapered streak: thin tail at `from`, round head at `to`.
// Deep under-edge, orange body, thin off-white line along the leading upper edge.
export const Streak: React.FC<{from: Pt; to: Pt; w: number; tailW?: number}> = ({from, to, w, tailW = 1}) => {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const L = Math.hypot(dx, dy);
  if (L < 1 || w < 0.5) return null;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const side = (s: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const ww = lerp(tailW / 2, w / 2, Math.pow(k, 0.7));
      pts.push([from[0] + dx * k + nx * ww * s, from[1] + dy * k + ny * ww * s]);
    }
    return pts;
  };
  const a = side(1), b = side(-1).reverse();
  const head: Pt[] = Array.from({length: 9}, (_, i) => {
    const ang = Math.PI / 2 - (i / 8) * Math.PI;
    return [to[0] + (ux * Math.cos(ang) - nx * Math.sin(ang) * -1) * 0 + nx * Math.sin(ang) * (w / 2) + ux * Math.cos(ang) * (w / 2), to[1] + ny * Math.sin(ang) * (w / 2) + uy * Math.cos(ang) * (w / 2)];
  });
  const body = [...a, ...head, ...b];
  // highlight on the side facing up-left
  const hlSide = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
  const hl = side(hlSide).slice(3).map(([x, y]) => [x - nx * hlSide * Math.min(6, w * 0.18), y - ny * hlSide * Math.min(6, w * 0.18)] as Pt);
  const sh = Math.min(8, w * 0.2);
  return (
    <g>
      <path d={lineD(body.map(([x, y]) => [x - nx * hlSide * sh, y - ny * hlSide * sh] as Pt)) + 'Z'} fill={DEEP} />
      <path d={lineD(body) + 'Z'} fill={C.orange} />
      {w > 7 && <path d={lineD(hl)} fill="none" stroke={C.off} strokeWidth={Math.min(HL, w * 0.12)} strokeLinecap="round" />}
    </g>
  );
};

// ---------------------------------------------------------------- burst (2.0 - 2.75s)
// Fast and directional: out of the can opening, straight at the camera.
const STREAKS = Array.from({length: 46}, (_, i) => ({
  th: -Math.PI / 2 + (random(`sth${i}`) - 0.5) * Math.PI * 1.9, // mostly up and out
  len: 0.45 + random(`sl${i}`) * 0.75,
  w: 18 + random(`sw${i}`) ** 1.5 * 90,
  d: random(`sd${i}`) * 0.25, // launch delay (s)
}));
const DROPS2 = Array.from({length: 60}, (_, i) => ({
  th: -Math.PI / 2 + (random(`dth${i}`) - 0.5) * Math.PI * 2,
  sp: 0.55 + random(`dsp${i}`) * 0.9,
  r: 5 + random(`dr${i}`) ** 2 * 26,
  d: random(`dd${i}`) * 0.3,
}));
const BUBS = Array.from({length: 150}, (_, i) => ({
  x: random(`bbx${i}`) * 1920,
  y0: 1150 + random(`bby${i}`) * 2600,
  r: 5 + random(`bbr${i}`) ** 2.2 * 30,
  v: 700 + random(`bbv${i}`) * 900, // px/s upward
}));

const originAt = (f: number): Pt => {
  const p = project(Math.min(f, V.covered + 10), OPENING.clone());
  return [p.x, p.y];
};

export const Burst: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.burst || f >= V.drain + 14) return null;
  const t = (f - V.burst) / 60;
  const [ox, oy] = originAt(f);
  // main body of liquid coming at the camera: grows from the opening and fills the frame
  const fill = Math.pow(ramp(f, V.burst + 6, V.covered, 0, 1, (x) => x), 2.6); // rushes at the lens
  // gather: the frame-filling liquid pulls into one circle at the dial position
  const g = ramp(f, V.gather, V.drain + 8, 0, 1, Easing.bezier(0.3, 0.1, 0.4, 1));
  const R = lerp(lerp(30, 1500, fill), 330, g);
  const cx = lerp(ox, 960, Math.max(fill * 0.6, g)), cy = lerp(oy, 540, Math.max(fill * 0.6, g));
  const body = wobble(cx, cy, R, t * 3.2, 'body', lerp(0.09, 0.045, g));
  const spin = t * 3.4; // the gather rotates the rim highlight round: motion without swirl lines
  const n = body.length;
  const i0 = Math.floor((((3.6 + spin) / (Math.PI * 2)) % 1) * n);
  const hlArc = Array.from({length: Math.round(n * 0.17)}, (_, j) => body[(i0 + j) % n]).map(
    ([x, y]) => [x + (cx - x) * 0.035, y + (cy - y) * 0.035] as Pt,
  );
  const streakK = 1 - ramp(f, V.covered - 6, V.covered + 8, 0, 1, (x) => x);
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      {/* behind: deep shade of the body so its edge reads as a thick liquid rim */}
      <path d={smoothPath(body.map(([x, y]) => [x + ((x - cx) * 0.025 + 8) * (1 - g), y + ((y - cy) * 0.025 + 12) * (1 - g)] as Pt))} fill={DEEP} />
      <path d={smoothPath(body)} fill={C.orange} />
      <defs>
        <clipPath id="bodyclip">
          <path d={smoothPath(body)} />
        </clipPath>
      </defs>
      {/* deep band just inside the rim, as under the dial's surface */}
      <path d={smoothPath(body)} fill="none" stroke={DEEP} strokeWidth={Math.min(60, R * 0.12)} clipPath="url(#bodyclip)" />
      {hlArc.length > 3 && <path d={smoothPath(hlArc, false)} fill="none" stroke={C.off} strokeWidth={HL + 2} strokeLinecap="round" />}
      {/* long tapered streaks and stretched drops shooting past the lens */}
      {streakK > 0 && STREAKS.map((s, i) => {
        const tt = Math.max(0, t - s.d);
        if (tt <= 0) return null;
        const e = 1 - Math.exp(-tt * 3.2);
        const L = (220 + 2400 * e) * s.len;
        const tail = 60 + 900 * Math.pow(e, 1.6) * s.len; // tail leaves the opening
        const dir: Pt = [Math.cos(s.th), Math.sin(s.th)];
        const from: Pt = [ox + dir[0] * tail, oy + dir[1] * tail];
        const to: Pt = [ox + dir[0] * L, oy + dir[1] * L];
        return <Streak key={i} from={from} to={to} w={s.w * (0.3 + 1.4 * e) * streakK} tailW={2} />;
      })}
      {streakK > 0 && DROPS2.map((d, i) => {
        const tt = Math.max(0, t - d.d);
        if (tt <= 0) return null;
        const dist = 120 + 2600 * d.sp * (1 - Math.exp(-tt * 2.6));
        const dir: Pt = [Math.cos(d.th), Math.sin(d.th)];
        const head: Pt = [ox + dir[0] * dist, oy + dir[1] * dist];
        const r = d.r * (0.5 + 2.2 * tt) * streakK;
        const stretch = 2.5 + 6 * Math.exp(-tt * 2);
        return <Streak key={i} from={[head[0] - dir[0] * r * stretch, head[1] - dir[1] * r * stretch]} to={head} w={r * 2} tailW={1} />;
      })}
      {/* lots of small bubbles rushing up through the liquid */}
      <defs>
        <clipPath id="liqclip">
          <path d={smoothPath(body)} />
        </clipPath>
      </defs>
      <g clipPath="url(#liqclip)">
        {BUBS.map((b, i) => {
          const y = b.y0 - b.v * t;
          if (y < -40 || y > 1120) return null;
          return <Bubble key={i} x={b.x + Math.sin(t * 4 + i) * 10} y={y} r={b.r * (1 - 0.4 * g)} stretch={1.25 + b.v / 3000} />;
        })}
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------- dial (3.35 - 7.25s)
export const DR = 330;
const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r] as const;
};
const speedToDeg = (v: number) => -135 + (v / 200) * 270;
// needle: one continuous accelerating climb, slams the pin at MAX (hard stop)
export const speedAt = (f: number) => 200 * ramp(f, V.dial, V.max, 0, 1, Easing.bezier(0.42, 0, 0.92, 0.55));
const growAt = (f: number) => lerp(1, 2.05, ramp(f, V.dial - 20, V.max, 0, 1, Easing.bezier(0.3, 0, 0.75, 1)));

// liquid surface height (y-down, dial px): full circle -> drains to the bottom -> rises
// with the needle -> overflows at MAX
const levelAt = (f: number) => {
  const drained = DR * 0.5;
  if (f < V.dial) return lerp(-DR - 80, drained, ramp(f, V.drain, V.dial + 4, 0, 1, Easing.bezier(0.3, 0.25, 0.4, 1)));
  const climb = lerp(drained, -DR * 0.82, speedAt(f) / 200);
  return climb - (f >= V.max ? (DR * 0.5) * ramp(f, V.max, V.max + 10, 0, 1, out) : 0);
};

const DIAL_BUB = Array.from({length: 44}, (_, i) => ({
  x: (random(`dbx${i}`) - 0.5) * 2 * DR * 0.85,
  ph: random(`dbp${i}`),
  r: 6 + random(`dbr${i}`) ** 2 * 24,
  v: 0.35 + random(`dbv${i}`) * 0.5,
}));
const SPLASH = Array.from({length: 12}, (_, i) => ({
  x: (random(`spx${i}`) - 0.5) * 2 * DR * 0.7,
  vx: (random(`spv${i}`) - 0.5) * 160,
  vy: 160 + random(`spy${i}`) * 220,
  r: 6 + random(`spr${i}`) * 12,
  ph: random(`spp${i}`),
  rate: 1.1 + random(`spq${i}`) * 0.8,
}));
const SPILL = Array.from({length: 7}, (_, i) => ({
  a: (random(`sla${i}`) - 0.5) * 70, // deg around the top of the bezel
  len: 0.5 + random(`sll${i}`) * 0.7,
  w: 30 + random(`slw${i}`) * 40,
}));

export const DialScene: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.drain || f >= V.dive + 18) return null;
  const t = (f - V.drain) / 60;
  const sp = speedAt(f);
  // MAX: the needle slams the pin and knocks the dial right and back to size (hard stop)
  const hit = ramp(f, V.max, V.max + 5, 0, 1, out);
  const over = Math.sin(ramp(f, V.max + 4, V.max + 12, 0, 1, out) * Math.PI) * 30;
  const recentre = ramp(f, V.dive - 4, V.dive + 12, 0, 1, Easing.bezier(0.6, 0, 0.3, 1));
  const dialX = (520 * hit + over) * (1 - recentre);
  // dive: rush into the dial (it becomes the first tunnel ring)
  const dive = Math.pow(ramp(f, V.dive, V.dive + 18, 0, 1, (x) => x), 2);
  const scale = lerp(growAt(f), 1.15, hit) * (1 + 9 * dive);
  const level = levelAt(f);
  const iris = ramp(f, V.dive - 2, V.dive + 12, 0, 1, Easing.bezier(0.5, 0, 0.3, 1)); // liquid flung to the rim
  const tilt = 0.16 * Math.sin(t * 3.1) + 0.07 * Math.sin(t * 5.3 + 1);
  const amp = lerp(10, 36, sp / 200) + (f < V.dial ? 30 * (1 - ramp(f, V.drain, V.dial, 0, 1, (x) => x)) : 0);
  const surf: Pt[] = [];
  for (let i = 0; i <= 64; i++) {
    const x = -DR - 60 + ((2 * DR + 120) * i) / 64;
    surf.push([x, level + x * tilt + amp * Math.sin(x / 70 - t * 6.5) + amp * 0.5 * Math.sin(x / 33 + t * 9.1)]);
  }
  const surfD = lineD(surf);
  const liquidD = `${surfD}L${DR + 60},${DR + 60}L${-DR - 60},${DR + 60}Z`;
  // dial furniture draws on as the liquid drains in
  const ring = ramp(f, V.drain, V.dial, 0, 1, Easing.bezier(0.3, 0.2, 0.2, 1));
  const ticks = ramp(f, V.drain + 14, V.dial + 6, 0, 61, (x) => x);
  const labels = ramp(f, V.drain + 24, V.dial + 10, 0, 11, (x) => x);
  const needleIn = ramp(f, V.drain + 20, V.dial, 0, 1, out);
  const BIG = [[V.dial + 30, '40'], [V.dial + 60, '80'], [V.dial + 90, '120'], [V.dial + 120, '160']] as const;
  let big: (typeof BIG)[number] | null = null;
  for (const b of BIG) if (f >= b[0] && f < V.max) big = b;
  const maxIn = f >= V.max;
  const maxPunch = 1.12 - 0.12 * ramp(f, V.max, V.max + 8, 0, 1, out);
  const maxOff = 2600 * Math.pow(ramp(f, V.dive - 2, V.dive + 12, 0, 1, (x) => x), 2);
  const spill = ramp(f, V.max + 2, V.dive + 6, 0, 1, Easing.bezier(0.3, 0.2, 0.4, 1));
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      {big && (
        <text x={960} y={560} textAnchor="middle" dominantBaseline="central" fill={GREY}
          transform={`translate(960 560) scale(${1.25 - 0.25 * ramp(f, big[0], big[0] + 14, 0, 1, out)}) translate(-960 -560)`}
          style={{fontFamily: FONT, fontSize: 1500}}>
          {big[1]}
        </text>
      )}
      <defs>
        <clipPath id="dialclip">
          <circle r={DR} />
        </clipPath>
      </defs>
      <g transform={`translate(${960 + dialX} 540) scale(${scale})`}>
        <circle r={DR} fill={C.black} />
        <g clipPath="url(#dialclip)">
          <path d={liquidD} fill={C.orange} />
          <path d={surfD} fill="none" stroke={DEEP} strokeWidth={34} transform="translate(0 30)" />
          <path d={surfD} fill="none" stroke={C.off} strokeWidth={9} transform="translate(0 7)" strokeDasharray="260 60 90 70" strokeLinecap="round" />
          <path d={`M${polar(-118, DR - 46).join(',')}A${DR - 46},${DR - 46} 0 0,0 ${polar(-160, DR - 46).join(',')}`} fill="none" stroke={C.off} strokeWidth={16} strokeLinecap="round" />
          <path d={`M${polar(-166, DR - 46).join(',')}A${DR - 46},${DR - 46} 0 0,0 ${polar(-172, DR - 46).join(',')}`} fill="none" stroke={C.off} strokeWidth={16} strokeLinecap="round" />
          {DIAL_BUB.map((b, i) => {
            const yy = DR - ((t * b.v + b.ph) % 1) * (DR * 2);
            if (yy < level + b.x * tilt + 20) return null;
            return <Bubble key={i} x={b.x + Math.sin(t * 4 + i) * 8} y={yy} r={b.r} stretch={1.2} />;
          })}
          {/* iris: on the dive the liquid is flung to the rim, opening the tunnel */}
          {iris > 0 && <circle r={DR * 0.86 * iris} fill={C.black} />}
          {iris > 0 && <circle r={DR * 0.86 * iris} fill="none" stroke={DEEP} strokeWidth={22} />}
        </g>
        {SPLASH.map((d, i) => {
          if (f >= V.max) return null;
          const life = (t * d.rate + d.ph) % 1;
          const y0 = level + d.x * tilt + amp * Math.sin(d.x / 70 - t * 6.5);
          const x = d.x + d.vx * life;
          const y = y0 - d.vy * life + 520 * life * life;
          if (Math.hypot(x, y) > DR - 20 || y > y0) return null;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={d.r} fill={C.orange} />
              <circle cx={x - d.r * 0.3} cy={y - d.r * 0.35} r={d.r * 0.3} fill={C.off} />
            </g>
          );
        })}
        {Array.from({length: 61}, (_, i) => {
          if (i >= ticks) return null;
          const deg = -135 + (i * 270) / 60;
          const major = i % 6 === 0;
          const r1 = DR - 14, r0 = r1 - (major ? 46 : 20);
          const [x0, y0] = polar(deg, r0);
          const [x1, y1] = polar(deg, r1);
          return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={C.off} strokeWidth={major ? 9 : 4} />;
        })}
        {Array.from({length: 11}, (_, j) => {
          if (j >= labels) return null;
          const [x, y] = polar(-135 + j * 27, DR + 26 + 44);
          return (
            <text key={j} x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={j >= 8 ? C.orange : C.off}
              style={{fontFamily: FONT, fontSize: 44}}>
              {j * 20}
            </text>
          );
        })}
        {/* bezel draws on round the gathered liquid */}
        <circle r={DR + 13} fill="none" stroke={C.off} strokeWidth={26} pathLength={1}
          strokeDasharray={`${ring} 1`} transform="rotate(-90)" />
        {/* overflow at MAX: liquid spills over the top of the bezel and runs down the outside */}
        {spill > 0 && SPILL.map((s, i) => {
          const a0 = s.a;
          const a1 = a0 + Math.sign(a0 || 1) * (40 + 90 * s.len) * spill;
          const pts: Pt[] = [];
          for (let k = 0; k <= 12; k++) {
            const a = lerp(a0, a1, k / 12);
            const [x, y] = polar(a, DR + 26 + s.w * 0.4 + k * 3);
            pts.push([x, y]);
          }
          return (
            <g key={i}>
              <path d={lineD(pts)} fill="none" stroke={DEEP} strokeWidth={s.w} strokeLinecap="round" transform="translate(6 9)" />
              <path d={lineD(pts)} fill="none" stroke={C.orange} strokeWidth={s.w} strokeLinecap="round" />
              <path d={lineD(pts.slice(1))} fill="none" stroke={C.off} strokeWidth={HL} strokeLinecap="round" transform={`translate(${-s.w * 0.25} ${-s.w * 0.25})`} />
            </g>
          );
        })}
        {needleIn > 0 && (
          <g transform={`rotate(${speedToDeg(sp) + (f >= V.max ? Math.sin(ramp(f, V.max, V.max + 6, 0, 1, out) * Math.PI) * 5 : 0)}) scale(${needleIn})`}>
            <rect x={-7} y={-(DR - 30)} width={14} height={DR - 30 + 60} fill={C.off} />
            <circle r={26} fill={C.off} />
            <circle r={9} fill={C.black} />
          </g>
        )}
      </g>
      {maxIn && (
        // MAX: Anton 760 squeezed to 85%; half of the M's left stem stays on screen
        <g transform={`translate(${-74.5 - maxOff} 540) scale(${0.85 * maxPunch} ${maxPunch})`}>
          <text x={0} y={0} textAnchor="start" dominantBaseline="central" fill={C.off} style={{fontFamily: FONT, fontSize: 760}}>
            MAX
          </text>
        </g>
      )}
    </svg>
  );
};

export {THREE};
