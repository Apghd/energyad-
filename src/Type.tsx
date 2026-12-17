import React from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from './font';
import {C, out, ramp, S, snap, whip} from './timing';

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
// holds readable for half a beat, then flies past the lens. Depth comes from movement.
const APPROACH = 18;
const HOLD = 15;
const EXIT = 10;
const FAR_Z = 30;
const PAST_Z = 0.04;
export const TunnelWords: React.FC = () => {
  const f = useCurrentFrame();
  if (f >= S.collapse) return null;
  let idx = -1;
  S.words.forEach((w, i) => {
    const end = i === 3 ? S.collapse : w + HOLD + EXIT;
    if (f >= w - APPROACH && f < end) idx = i;
  });
  if (idx < 0) return null;
  const w = S.words[idx];
  const isGo = idx === 3;
  let z = 1;
  if (f < w) {
    // exponential depth so the rush reads at constant perspective speed; hard stop on the beat
    const e = ramp(f, w - APPROACH, w, 0, 1, snap);
    z = Math.pow(FAR_Z, 1 - e);
  } else if (!isGo && f >= w + HOLD) {
    const e = ramp(f, w + HOLD, w + HOLD + EXIT, 0, 1, (x) => x * x);
    z = Math.pow(PAST_Z, e);
  }
  // GO: sucked into the vanishing point as the tunnel collapses
  const collapse = isGo ? 1 - ramp(f, S.collapse - 15, S.collapse - 1, 0, 1, (x) => x * x * x) : 1;
  return (
    <div
      style={{
        ...base,
        fontSize: isGo ? 900 : 540,
        letterSpacing: '0.07em', // no letters touch
        paddingLeft: '0.07em', // re-centre (trailing spacing)
        color: isGo ? C.orange : C.off,
        transform: `scale(${collapse / z})`,
      }}
    >
      {WORDS[idx]}
    </div>
  );
};

// End frame layout: giant LAP cropped by the top/sides with its baseline at y=LAP_BASE.
// Below it is a clean black band; "Go again." lives there, left of the can, and never
// crosses the letters or the can.
const LAP_BASE = 800;
export const BackLap: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.lap) return null;
  const punch = 1.12 - 0.12 * ramp(f, S.lap, S.lap + 6, 0, 1, out);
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
        transform: `translateX(${slide + exit}px)`,
      }}
    >
      Go again.
    </div>
  );
};
