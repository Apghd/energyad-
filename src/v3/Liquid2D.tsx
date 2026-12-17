import React from 'react';
import {Easing, random, useCurrentFrame} from 'remotion';
import {FONT} from '../font';
import {C, lerp, out, ramp} from '../timing';
import {V} from './timeline';

// Stylised liquid: flat acid orange, one deeper shade of the same orange for depth,
// off-white hard highlights. Shapes are driven by continuous time (never the beat).
export const DEEP = '#b83400';
const GREY = '#3a3a3a';

// ---------------------------------------------------------------- shape helpers
type Pt = [number, number];
const smoothPath = (pts: Pt[]) => {
  // closed Catmull-Rom -> cubic Bezier
  const n = pts.length;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
};

// radial blob: harmonics + pointed tendrils
const blob = (
  cx: number, cy: number, R: number, t: number, seed: string,
  opt: {harm?: number; amp?: number; spikes?: number; spikeLen?: number; n?: number} = {},
) => {
  const {harm = 6, amp = 0.08, spikes = 0, spikeLen = 0.4, n = 140} = opt;
  const H = Array.from({length: harm}, (_, k) => ({
    a: amp * (random(`${seed}a${k}`) + 0.3) / (1 + k * 0.35),
    p: random(`${seed}p${k}`) * Math.PI * 2,
    w: (random(`${seed}w${k}`) - 0.5) * 1.6,
  }));
  const S = Array.from({length: spikes}, (_, k) => ({
    th: random(`${seed}s${k}`) * Math.PI * 2,
    len: spikeLen * (0.4 + random(`${seed}l${k}`)),
    wd: 0.05 + 0.06 * random(`${seed}d${k}`),
  }));
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    let r = 1;
    H.forEach((h, k) => (r += h.a * Math.sin((k + 2) * th + h.p + h.w * t)));
    for (const s of S) {
      let d = Math.abs(th - s.th);
      d = Math.min(d, Math.PI * 2 - d);
      r += s.len * Math.exp(-(d * d) / (s.wd * s.wd));
    }
    pts.push([cx + Math.cos(th) * R * r, cy + Math.sin(th) * R * r]);
  }
  return pts;
};

const scalePts = (pts: Pt[], cx: number, cy: number, k: number, dx = 0, dy = 0): Pt[] =>
  pts.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy]);

// Glossy blob: deep under-shadow, body, then a hard off-white crescent on the upper-left
// (white copy, covered by a body copy shifted down-right).
export const Glossy: React.FC<{pts: Pt[]; cx: number; cy: number; hl?: number; shade?: boolean}> = ({pts, cx, cy, hl = 1, shade = true}) => {
  const body = smoothPath(pts);
  return (
    <g>
      {shade && <path d={smoothPath(scalePts(pts, cx, cy, 1, 10 * hl, 16 * hl))} fill={DEEP} />}
      <path d={body} fill={C.off} />
      <path d={smoothPath(scalePts(pts, cx, cy, 0.975, 10 * hl, 13 * hl))} fill={C.orange} />
    </g>
  );
};

// Bubble: deep ring, orange core, off-white hard highlight (stretched as it rushes up)
const Bubble: React.FC<{x: number; y: number; r: number; stretch?: number}> = ({x, y, r, stretch = 1}) => (
  <g transform={`translate(${x} ${y}) scale(${1 / Math.sqrt(stretch)} ${stretch})`}>
    <circle r={r} fill={DEEP} />
    <circle r={r * 0.78} cx={r * 0.08} cy={r * 0.1} fill={C.orange} />
    <ellipse rx={r * 0.32} ry={r * 0.2} cx={-r * 0.38} cy={-r * 0.42} transform={`rotate(-35 ${-r * 0.38} ${-r * 0.42})`} fill={C.off} />
  </g>
);

// ---------------------------------------------------------------- burst (2.0 - 4.0s)
const BUB = Array.from({length: 70}, (_, i) => ({
  x: random(`bx${i}`) * 1920,
  y0: 1080 + random(`by${i}`) * 1300,
  r: 6 + random(`br${i}`) ** 2.2 * 46,
  v: 420 + random(`bv${i}`) * 700, // px/s
}));
const FLY = Array.from({length: 30}, (_, i) => ({
  th: random(`ft${i}`) * Math.PI * 2,
  v: 700 + random(`fv${i}`) * 1500,
  r: i < 4 ? 70 + random(`fr${i}`) * 60 : 10 + random(`fr${i}`) ** 2 * 40,
}));

export const Burst: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.burst || f >= V.dial + 20) return null;
  const t = (f - V.burst) / 60; // seconds into the burst
  const cx = 960, cy = 560;
  // explodes at the camera (fast, decelerating) - continuous, not on the beat - and fills
  // the frame by ~3.0s; then the swirl pulls it into one circle (the dial) by 4.0s
  const k = ramp(f, V.swirl, V.dial, 0, 1, Easing.bezier(0.5, 0, 0.3, 1));
  const Rg = 120 + 1250 * (1 - Math.exp(-t * 1.5));
  const R = lerp(Rg, 343, k);
  const spin = t * 1.2 + t * t * 1.1;
  const back = blob(cx, cy, R * 1.18, t * 1.6, 'sheet', {harm: 6, amp: 0.1 * (1 - k), spikes: 16, spikeLen: 0.75 * (1 - k)});
  const main = blob(cx, cy, R, t * 2, 'burst', {harm: 7, amp: 0.1 * (1 - k), spikes: 11, spikeLen: 0.5 * (1 - k)});
  const mainD = smoothPath(main);
  const sw = ramp(f, V.burst + 20, V.dial, 0, 1, Easing.bezier(0.4, 0, 0.3, 1));
  const bands = Array.from({length: 5}, (_, i) => {
    const r0 = R * (0.22 + i * 0.16);
    const a0 = spin * (1.4 - i * 0.15) + i * 1.3;
    const len = 1.4 + sw * 2.4;
    const pts: string[] = [];
    for (let j = 0; j <= 48; j++) {
      const a = a0 + (j / 48) * len;
      const r = r0 * (1 - 0.2 * (j / 48));
      pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
    }
    return {d: 'M' + pts.join('L'), w: R * (0.07 - i * 0.008)};
  });
  // glossy "window" highlights on the main mass (upper-left, hard edged)
  const win1 = blob(cx - R * 0.42, cy - R * 0.46, R * 0.13, t, 'win1', {harm: 3, amp: 0.15, n: 60}).map(
    ([x, y]) => [cx - R * 0.42 + (x - (cx - R * 0.42)) * 1.9, y] as Pt,
  );
  const win2 = blob(cx - R * 0.66, cy - R * 0.1, R * 0.05, t, 'win2', {harm: 3, amp: 0.1, n: 40});
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      <defs>
        <clipPath id="burstclip">
          <path d={mainD} />
        </clipPath>
      </defs>
      {/* spray sheet behind: the deep shade gives the burst depth */}
      <path d={smoothPath(back)} fill={DEEP} />
      <Glossy pts={main} cx={cx} cy={cy} hl={2.4} shade={false} />
      <g clipPath="url(#burstclip)">
        {bands.map((bd, i) => (
          <path key={i} d={bd.d} fill="none" stroke={DEEP} strokeWidth={bd.w} strokeLinecap="round" />
        ))}
        {bands.map((bd, i) => (
          <path key={`h${i}`} d={bd.d} fill="none" stroke={C.off} strokeWidth={Math.max(5, bd.w * 0.16)} strokeLinecap="round"
            transform={`translate(${-bd.w * 0.3} ${-bd.w * 0.3})`} strokeDasharray={`${R * 0.35} ${R * 2}`} />
        ))}
        {/* bubbles rush upward through the liquid (their own speeds, never on the beat) */}
        {BUB.map((b, i) => {
          const y = b.y0 - b.v * (t + 0.6) * (1 + t * 0.6);
          if (y < -80 || y > 1160) return null;
          return <Bubble key={i} x={b.x + Math.sin(t * 3 + i) * 14} y={y} r={b.r} stretch={1.15 + b.v / 2400} />;
        })}
        <path d={smoothPath(win1)} fill={C.off} />
        <path d={smoothPath(win2)} fill={C.off} />
      </g>
      {/* flung droplets, radial, flying past the camera; the nearest are huge and cropped */}
      {FLY.map((d, i) => {
        const dist = R * 0.9 + d.v * t * (1 - k);
        const x = cx + Math.cos(d.th) * dist, y = cy + Math.sin(d.th) * dist;
        const s = (1 + t * 2.2) * (1 - k);
        if (s < 0.05) return null;
        const ang = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
        const rr = d.r * s;
        // teardrop: round head outward, tail back toward the centre
        const pts: Pt[] = [];
        for (let j = 0; j < 48; j++) {
          const a = (j / 48) * Math.PI * 2;
          const tail = Math.max(0, -Math.cos(a)) ** 6 * 2.2;
          pts.push([x + Math.cos(a) * rr * (1 + tail), y + Math.sin(a) * rr * (1 - 0.35 * Math.max(0, -Math.cos(a)))]);
        }
        return (
          <g key={i} transform={`rotate(${ang} ${x} ${y})`}>
            <Glossy pts={pts} cx={x} cy={y} hl={Math.max(0.6, rr / 30)} />
            <circle cx={x + rr * 0.2} cy={y - rr * 0.35} r={rr * 0.16} fill={C.off} />
          </g>
        );
      })}
    </svg>
  );
};

// ---------------------------------------------------------------- liquid dial (4.0 - 7.0s)
const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r] as const;
};
const speedToDeg = (v: number) => -135 + (v / 200) * 270;

// needle climbs in one continuous accelerating sweep (no holds), slamming MAX at V.max
export const speedAt = (f: number) => 200 * ramp(f, V.dial + 10, V.max, 0, 1, Easing.bezier(0.45, 0, 0.9, 0.6));
const growAt = (f: number) => lerp(1, 2.05, ramp(f, V.dial, V.max, 0, 1, Easing.bezier(0.3, 0, 0.7, 1)));

const DR = 330; // dial inner radius (matches the circle the burst swirls into)
const SPLASH = Array.from({length: 12}, (_, i) => ({
  x: (random(`spx${i}`) - 0.5) * 2 * DR * 0.7,
  vx: (random(`spv${i}`) - 0.5) * 160,
  vy: 160 + random(`spy${i}`) * 220,
  r: 6 + random(`spr${i}`) * 12,
  ph: random(`spp${i}`),
  rate: 1.1 + random(`spq${i}`) * 0.8,
}));
const DIAL_BUB = Array.from({length: 44}, (_, i) => ({
  x: (random(`dbx${i}`) - 0.5) * 2 * DR * 0.85,
  ph: random(`dbp${i}`),
  r: 6 + random(`dbr${i}`) ** 2 * 24,
  v: 0.35 + random(`dbv${i}`) * 0.5,
}));

export const LiquidDial: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.dial || f >= V.tunnel) return null;
  const t = (f - V.dial) / 60;
  const sp = speedAt(f);
  const grow = growAt(f);
  const level = lerp(-DR * 0.9, DR * 0.55, sp / 200); // fill rises with the needle (y up)
  // continuous slosh: tilt + travelling waves, amplitude grows as it speeds up
  const tilt = 0.16 * Math.sin(t * 3.1) + 0.07 * Math.sin(t * 5.3 + 1);
  const amp = 14 + 22 * (sp / 200);
  const surf: Pt[] = [];
  for (let i = 0; i <= 64; i++) {
    const x = -DR - 40 + ((2 * DR + 80) * i) / 64;
    const y = -level + x * tilt + amp * Math.sin(x / 70 - t * 6.5) + amp * 0.5 * Math.sin(x / 33 + t * 9.1);
    surf.push([x, y]);
  }
  const surfD = 'M' + surf.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L');
  const liquidD = `${surfD}L${DR + 40},${DR + 40}L${-DR - 40},${DR + 40}Z`;
  const BIG = [[V.dial + 30, '40'], [V.dial + 60, '80'], [V.dial + 90, '120'], [V.dial + 120, '160']] as const;
  let big: (typeof BIG)[number] | null = null;
  for (const b of BIG) if (f >= b[0]) big = b;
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
      <g transform={`translate(960 540) scale(${grow})`}>
        <circle r={DR} fill={C.black} />
        <g clipPath="url(#dialclip)">
          <path d={liquidD} fill={C.orange} />
          {/* meniscus: deep band under the surface, hard off-white line on top */}
          <path d={surfD} fill="none" stroke={DEEP} strokeWidth={34} transform="translate(0 30)" />
          <path d={surfD} fill="none" stroke={C.off} strokeWidth={9} transform="translate(0 7)" strokeDasharray="260 60 90 70" strokeLinecap="round" />
          {/* hard glossy streak down the inside of the glass */}
          <path d={`M${polar(-118, DR - 46).join(',')}A${DR - 46},${DR - 46} 0 0,0 ${polar(-160, DR - 46).join(',')}`} fill="none" stroke={C.off} strokeWidth={16} strokeLinecap="round" />
          <path d={`M${polar(-166, DR - 46).join(',')}A${DR - 46},${DR - 46} 0 0,0 ${polar(-172, DR - 46).join(',')}`} fill="none" stroke={C.off} strokeWidth={16} strokeLinecap="round" />
          {DIAL_BUB.map((b, i) => {
            const yy = DR - ((t * b.v + b.ph) % 1) * (DR * 2);
            const surfY = -level + b.x * tilt;
            if (yy < surfY + 20) return null;
            return <Bubble key={i} x={b.x + Math.sin(t * 4 + i) * 8} y={yy} r={b.r} stretch={1.2} />;
          })}
        </g>
        {/* droplets thrown off the crests (continuous, ballistic) */}
        {SPLASH.map((d, i) => {
          const life = ((t * d.rate + d.ph) % 1);
          const x0 = d.x;
          const y0 = -level + x0 * tilt + amp * Math.sin(x0 / 70 - t * 6.5);
          const x = x0 + d.vx * life;
          const y = y0 - d.vy * life + 520 * life * life;
          if (Math.hypot(x, y) > DR - 20 || y > y0) return null;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={d.r} fill={C.orange} />
              <circle cx={x - d.r * 0.3} cy={y - d.r * 0.35} r={d.r * 0.3} fill={C.off} />
            </g>
          );
        })}
        {/* ticks over the liquid */}
        {Array.from({length: 61}, (_, i) => {
          const deg = -135 + (i * 270) / 60;
          const major = i % 6 === 0;
          const r1 = DR - 14, r0 = r1 - (major ? 46 : 20);
          const [x0, y0] = polar(deg, r0);
          const [x1, y1] = polar(deg, r1);
          return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={C.off} strokeWidth={major ? 9 : 4} />;
        })}
        {Array.from({length: 11}, (_, j) => {
          const [x, y] = polar(-135 + j * 27, DR + 26 + 44);
          return (
            <text key={j} x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={j >= 8 ? C.orange : C.off}
              style={{fontFamily: FONT, fontSize: 44}}>
              {j * 20}
            </text>
          );
        })}
        {/* bezel */}
        <circle r={DR + 13} fill="none" stroke={C.off} strokeWidth={26} />
        {/* needle: off-white so it reads over liquid and black */}
        <g transform={`rotate(${speedToDeg(sp)})`}>
          <rect x={-7} y={-(DR - 30)} width={14} height={DR - 30 + 60} fill={C.off} />
          <circle r={26} fill={C.off} />
          <circle r={9} fill={C.black} />
        </g>
      </g>
    </svg>
  );
};
