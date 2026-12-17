import React from 'react';
import {Easing, random, useCurrentFrame} from 'remotion';
import {FONT} from '../font';
import {C, lerp, ramp} from '../timing';
import {Bubble, DEEP, DR, HL, lineD, Pt, smoothPath, wobble} from './Liquid2D';
import {V} from './timeline';

// Tunnel of liquid rings and bubbles, 7.0 - 10.2s. Travel is continuous (no surges, no
// holds): it carries the dive's speed and keeps a steady rush until the fly-through.
const SP = 1.0;
const NEAR = 0.07;
const MID = DR + 13;
const travelAt = (f: number) => {
  if (f < V.dive) return 0;
  const t = (f - V.dive) / 60;
  return 0.95 * (1 - Math.exp(-t * 4)) + 1.45 * t + 0.25 * t * t;
};

// words: rush in from deep in the tunnel, ride a slow push while readable, then past the
// then its letters split apart and fly off the sides of the frame (never past the lens).
// The next word is already on its way while the last one leaves.
const WORDS = ['TIRED.', 'LATE.', 'GO.'];
const FAR_Z = 26;
const HOLD = 28;
const EXIT = 13;
const approach = (i: number) => (i === 0 ? V.dive + 6 : V.words[i - 1] + HOLD - 14);
const wordZ = (f: number, i: number) => {
  const w = V.words[i];
  if (f < w) return Math.pow(FAR_Z, 1 - ramp(f, approach(i), w, 0, 1, Easing.bezier(0.5, 0, 0.35, 1)));
  const hold = i === 2 ? V.throughO - w : HOLD;
  const zh = 1 - 0.16 * Math.min(1, (f - w) / hold); // slow push-in while it holds
  if (f < w + hold) return zh;
  if (i === 2) return 0.84;
  const k = (f - w - hold) / EXIT;
  return k >= 1 ? 0 : 0.84 * Math.pow(0.76 / 0.84, k);
};

const RBUB = Array.from({length: 70}, (_, i) => ({
  a: random(`tba${i}`) * Math.PI * 2,
  rho: 0.25 + random(`tbr${i}`) * 1.5,
  z0: random(`tbz${i}`) * 7,
  r: 8 + random(`tbs${i}`) ** 2 * 26,
}));

// O of GO. (Anton metrics, measured): the inner slot opens into a circle past the frame
const GF = 570; // sized so GO. stays under 15% off-white
const LS = 0.07 * GF;
const ADV = {G: 0.4849 * GF, O: 0.4863 * GF, dot: 0.2285 * GF};
const TOTAL_W = ADV.G + ADV.O + ADV.dot + 2 * LS;
const X0 = 960 - TOTAL_W / 2;
const O_PEN = X0 + ADV.G + LS;
const O_CX = O_PEN + 0.031 * GF + (0.424 * GF) / 2;
const BASE = 540 + 0.43 * GF;
const O_OUT = {hw: (0.424 * GF) / 2, hh: (0.875 * GF) / 2};
const O_IN = {hw: (0.082 * GF) / 2, hh: (0.559 * GF) / 2};
const stadium = (cx: number, cy: number, hw: number, hh: number) => {
  const r = Math.min(hw, hh);
  const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
  return `M${x0 + r},${y0}H${x1 - r}A${r},${r} 0 0 1 ${x1},${y0 + r}V${y1 - r}A${r},${r} 0 0 1 ${x1 - r},${y1}` +
    `H${x0 + r}A${r},${r} 0 0 1 ${x0},${y1 - r}V${y0 + r}A${r},${r} 0 0 1 ${x0 + r},${y0}Z`;
};
const geo = (a: number, b: number, t: number) => a * Math.pow(b / a, t);
const FLY_END = V.throughO + 26;

export const Tunnel: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.dive || f >= FLY_END) return null;
  const travel = travelAt(f);
  // the tunnel ends at GO: nothing is drawn deeper than GO once it is on its way
  const goZ = f >= approach(2) ? wordZ(f, 2) : Infinity;
  const farVis = Math.min(lerp(1.5, 6.5, ramp(f, V.dive, V.dive + 24, 0, 1, (x) => 1 - (1 - x) ** 2)), goZ);
  const t = (f - V.dive) / 60;
  const rings: React.ReactNode[] = [];
  const kMin = Math.max(1, Math.ceil((travel + NEAR - 1) / SP));
  for (let k = kMin + 40; k >= kMin; k--) {
    const z = 1 + k * SP - travel;
    if (z <= NEAR || z > farVis) continue;
    const R = MID / z;
    const w = Math.max(10, 64 / z);
    const outer = wobble(960, 540, R + w / 2, t * 2 + k, `ro${k}`, 0.035);
    const inner = wobble(960, 540, R - w / 2, t * 2 + k, `ri${k}`, 0.035);
    // highlight along the outer edge, upper left
    const n = outer.length;
    const hl = outer.slice(Math.round(n * 0.56), Math.round(n * 0.8)).map(([x, y]) => [x + (960 - x) * (6 / R), y + (540 - y) * (6 / R)] as Pt);
    rings.push(
      <g key={k}>
        <path d={smoothPath(outer) + smoothPath([...inner].reverse())} fill={C.orange} fillRule="evenodd" />
        <path d={smoothPath(inner)} fill="none" stroke={DEEP} strokeWidth={w * 0.32} />
        {w > 14 && <path d={smoothPath(hl, false)} fill="none" stroke={C.off} strokeWidth={Math.min(HL, w * 0.1)} strokeLinecap="round" />}
      </g>,
    );
  }
  const bubbles = RBUB.map((b, i) => {
    const z = ((b.z0 - travel * 1.1) % 7 + 7) % 7 + 0.12;
    if (z > farVis || z < 0.12) return null;
    const x = 960 + Math.cos(b.a) * b.rho * MID / z;
    const y = 540 + Math.sin(b.a) * b.rho * MID / z - (t * 40) / z;
    return <Bubble key={i} x={x} y={y} r={b.r / z} stretch={1.1} />;
  });

  const words: React.ReactNode[] = [];
  for (let i = 1; i >= 0; i--) {
    if (f < approach(i) || wordZ(f, i) <= 0) continue;
    if (f >= V.words[i] + HOLD + EXIT) continue;
    const z = wordZ(f, i);
    // exit: 0 while it holds, then 0..1; letters accelerate outwards, left half left, right half right
    const k = ramp(f, V.words[i] + HOLD, V.words[i] + HOLD + EXIT, 0, 1, (x) => x);
    const letters = WORDS[i].split('');
    const n = letters.length;
    words.push(
      <div key={i} style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: FONT, fontSize: 360, lineHeight: 0.8, letterSpacing: '0.07em', paddingLeft: '0.07em', color: C.off,
        transform: `scale(${1 / z})`}}>
        {letters.map((ch, j) => {
          const c = j - (n - 1) / 2;
          const side = c < 0 ? -1 : c > 0 ? 1 : j % 2 ? 1 : -1;
          const reach = 0.75 + 0.25 * Math.min(1, Math.abs(c) / ((n - 1) / 2));
          const dx = (side * reach * 1500 * Math.pow(k, 1.7)) * z; // screen px -> word px
          const dy = (c * 0.6 - 0.3) * 40 * Math.pow(k, 1.7) * z;
          return (
            <span key={j} style={{display: 'inline-block', transform: `translate(${dx}px, ${dy}px) rotate(${side * 6 * Math.pow(k, 1.5)}deg)`}}>{ch}</span>
          );
        })}
      </div>,
    );
  }
  let go: React.ReactNode = null;
  let portal: React.ReactNode = null;
  if (f >= approach(2)) {
    const z = wordZ(f, 2);
    const ft = ramp(f, V.throughO, FLY_END, 0, 1, (x) => x * x);
    const rin = 1250;
    const cx = lerp(O_CX, 960, ft);
    const inHw = geo(O_IN.hw, rin, ft), inHh = geo(O_IN.hh, rin, ft);
    const thin = 1 - Math.pow(1 - ft, 3); // the O's wall thins fast as it opens (keeps off-white low)
    const outHw = lerp(O_OUT.hw - O_IN.hw, 24, thin) + inHw;
    const outHh = lerp(O_OUT.hh - O_IN.hh, 24, thin) + inHh;
    const push = Math.max(0, outHw - O_OUT.hw);
    // the hero scene is seen only through the O: black outside it while we fly in
    if (f >= V.throughO)
      portal = (
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
          <g transform={`translate(960 540) scale(${1 / z}) translate(-960 -540)`}>
            <path d={`M-4000,-4000H6000V6000H-4000Z` + stadium(cx, 540, inHw, inHh)} fill="#000" fillRule="evenodd" />
          </g>
        </svg>
      );
    go = (
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <g transform={`translate(960 540) scale(${1 / z}) translate(-960 -540)`}>
          {/* G and . split off the sides as the O opens (they stay ahead of its wall) */}
          <g transform={`translate(${cx - O_CX - push - 1100 * Math.pow(ft, 1.5)} 0)`}>
            <text x={X0} y={BASE} fill={C.off} style={{fontFamily: FONT, fontSize: GF}}>G</text>
          </g>
          <g transform={`translate(${cx - O_CX + push + 1100 * Math.pow(ft, 1.5)} 0)`}>
            <text x={O_PEN + ADV.O + LS} y={BASE} fill={C.off} style={{fontFamily: FONT, fontSize: GF}}>.</text>
          </g>
          <path d={stadium(cx, 540, outHw, outHh) + stadium(cx, 540, inHw, inHh)} fill={C.off} fillRule="evenodd" />
        </g>
      </svg>
    );
  }
  // during the fly-through, the rings that are still between us and the O keep rushing past
  return (
    <>
      {portal}
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        {rings}
        {bubbles}
      </svg>
      {words}
      {go}
    </>
  );
};

export {lineD};
