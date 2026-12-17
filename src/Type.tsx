import React from 'react';
import {Easing, useCurrentFrame} from 'remotion';
import {RIM_PX, RIM_STROKE} from './geo';
import {FONT} from './font';
import {C, lerp, out, ramp, S, whip} from './timing';

const base: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: FONT,
  lineHeight: 0.8,
  whiteSpace: 'nowrap',
  textTransform: 'uppercase',
  letterSpacing: '-0.01em',
};

// LATE. TIRED. BEHIND. GO. — one at a time, each slammed in on a beat.
const WORDS = ['LATE.', 'TIRED.', 'BEHIND.', 'GO.'];
// Each word starts tiny deep in the tunnel, rushes at the camera and lands on its beat,
// holds readable for half a beat, then is past the lens in 2 frames. The next word starts
// coming the moment the last one is gone: no empty gaps.
const HOLD = 14; // ~half a beat; ends on an even frame so the 30fps draft never samples the big exit frame
const EXIT = 2;
const FAR_Z = 30;
const EXIT_Z = [0.45, 0.2]; // the two exit frames, then gone: no white flash
const approachStart = (i: number) => (i === 0 ? S.dive : S.words[i - 1] + HOLD + EXIT);
const zAt = (f: number, i: number) => {
  const w = S.words[i];
  if (f < w) {
    // exponential depth = constant perspective speed; accelerates and lands hard on the beat
    const e = ramp(f, approachStart(i), w, 0, 1, Easing.bezier(0.7, 0, 0.2, 1));
    return Math.pow(FAR_Z, 1 - e);
  }
  if (f < w + HOLD) return 1;
  return EXIT_Z[f - w - HOLD] ?? 0;
};

export const TunnelWords: React.FC = () => {
  const f = useCurrentFrame();
  for (let i = 0; i < 3; i++) {
    if (f < approachStart(i) || f >= S.words[i] + HOLD + EXIT) continue;
    const z = zAt(f, i);
    return (
      <div
        style={{
          ...base,
          fontSize: 540,
          letterSpacing: '0.07em', // no letters touch
          paddingLeft: '0.07em', // re-centre (trailing spacing)
          color: C.off,
          transform: `scale(${1 / z})`,
        }}
      >
        {WORDS[i]}
      </div>
    );
  }
  return <GoWord />;
};

// GO. — drawn as G + '.' in the font and the O as its own shape (Anton O measured at
// 900px: outer 382x788 stadium, inner slot 74x503). On the fly-through the O's inner edge
// opens into a circle and lands exactly on the 3D can rim at frame 660.
const GF = 900;
const LS = 0.07 * GF;
const ADV = {G: 0.4849 * GF, O: 0.4863 * GF, dot: 0.2285 * GF};
const TOTAL_W = ADV.G + ADV.O + ADV.dot + 2 * LS;
const X0 = 960 - TOTAL_W / 2;
const O_PEN = X0 + ADV.G + LS;
const O_CX = O_PEN + 0.031 * GF + (0.424 * GF) / 2;
const BASE = 540 + 0.43 * GF; // baseline that puts the O's centre on y=540
const O_OUT = {hw: (0.424 * GF) / 2, hh: (0.875 * GF) / 2};
const O_IN = {hw: (0.082 * GF) / 2, hh: (0.559 * GF) / 2};
const stadium = (cx: number, cy: number, hw: number, hh: number) => {
  const r = Math.min(hw, hh);
  const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
  return `M${x0 + r},${y0}H${x1 - r}A${r},${r} 0 0 1 ${x1},${y0 + r}V${y1 - r}A${r},${r} 0 0 1 ${x1 - r},${y1}` +
    `H${x0 + r}A${r},${r} 0 0 1 ${x0},${y1 - r}V${y0 + r}A${r},${r} 0 0 1 ${x0 + r},${y0}Z`;
};
const geo = (a: number, b: number, t: number) => a * Math.pow(b / a, t);

const GoWord: React.FC = () => {
  const f = useCurrentFrame();
  const w = S.words[3];
  const start = S.words[2] + HOLD + EXIT;
  if (f < start || f >= S.collapse) return null;
  let z = 1;
  if (f < w) z = Math.pow(FAR_Z, 1 - ramp(f, start, w, 0, 1, Easing.bezier(0.7, 0, 0.2, 1)));
  // fly-through: 645 -> 659, accelerating into the O
  const t = ramp(f, S.collapse - 15, S.collapse - 1, 0, 1, (x) => x * x);
  const rin = RIM_PX - RIM_STROKE / 2;
  const cx = lerp(O_CX, 960, t);
  const inHw = geo(O_IN.hw, rin, t);
  const inHh = geo(O_IN.hh, rin, t);
  const outHw = lerp(O_OUT.hw - O_IN.hw, RIM_STROKE, t) + inHw;
  const outHh = lerp(O_OUT.hh - O_IN.hh, RIM_STROKE, t) + inHh;
  const fly = inHw / O_IN.hw; // G and '.' fly past at the same rate the O opens
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      <g transform={`translate(960 540) scale(${1 / z}) translate(-960 -540)`}>
        <g transform={`translate(${cx} 540) scale(${fly}) translate(${-O_CX} -540)`}>
          <text x={X0} y={BASE} fill={C.orange} style={{fontFamily: FONT, fontSize: GF}}>G</text>
          <text x={O_PEN + ADV.O + LS} y={BASE} fill={C.orange} style={{fontFamily: FONT, fontSize: GF}}>.</text>
        </g>
        <path d={stadium(cx, 540, outHw, outHh) + stadium(cx, 540, inHw, inHh)} fill={C.orange} fillRule="evenodd" />
      </g>
    </svg>
  );
};

// End frame layout: giant LAP cropped by the top/sides with its baseline at y=LAP_BASE.
// Below it is a clean black band; "Go again." lives there, left of the can, and never
// crosses the letters or the can.
const LAP_BASE = 800;
// small punch on every beat after the entrance, until the push
const beatPunch = (f: number, from: number) => {
  let p = 0;
  for (let t = from + 30; t < S.push; t += 30) if (f >= t) p = 0.035 * (1 - ramp(f, t, t + 5, 0, 1, out));
  return 1 + p;
};
export const BackLap: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.lap) return null;
  const punch = (1.12 - 0.12 * ramp(f, S.lap, S.lap + 6, 0, 1, out)) * beatPunch(f, S.lap);
  const away = ramp(f, S.push, S.push + 26, 0, 1, whip) * 1500; // camera rises over the can
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
      <g transform={`translate(960 ${LAP_BASE + away}) scale(${punch})`}>
        <text x={0} y={0} textAnchor="middle" fill={C.off} textLength={2040} lengthAdjust="spacingAndGlyphs"
          style={{fontFamily: FONT, fontSize: 1180}}>
          LAP
        </text>
      </g>
    </svg>
  );
};

export const GoAgain: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.goAgain) return null;
  const slide = (1 - ramp(f, S.goAgain, S.goAgain + 8, 0, 1, out)) * -700;
  const exit = ramp(f, S.push, S.push + 10, 0, 1, whip) * -800; // leaves before the can moves
  const punch = beatPunch(f, S.goAgain);
  return (
    <div
      style={{
        position: 'absolute',
        left: 80,
        top: LAP_BASE + 40,
        height: 1080 - LAP_BASE - 40,
        display: 'flex',
        alignItems: 'center',
        fontFamily: FONT,
        fontSize: 150,
        lineHeight: 1,
        letterSpacing: '0.02em',
        color: C.orange,
        whiteSpace: 'nowrap',
        transform: `translateX(${slide + exit}px) scale(${punch})`,
        transformOrigin: 'left center',
      }}
    >
      Go again.
    </div>
  );
};
