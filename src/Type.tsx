import React from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from './font';
import {C, out, ramp, S, whip} from './timing';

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
export const TunnelWords: React.FC = () => {
  const f = useCurrentFrame();
  let idx = -1;
  S.words.forEach((w, i) => {
    if (f >= w) idx = i;
  });
  if (idx < 0 || f >= S.collapse) return null;
  const start = S.words[idx];
  const punch = 1.22 - 0.22 * ramp(f, start, start + 6, 0, 1, out);
  const isGo = idx === 3;
  // GO: sucked into the vanishing point as the tunnel collapses
  const through = isGo ? 1 - ramp(f, S.collapse - 15, S.collapse - 1, 0, 1, (x) => x * x * x) : 1;
  return (
    <div
      style={{
        ...base,
        fontSize: isGo ? 1150 : 760,
        color: isGo ? C.orange : C.off,
        transform: `scale(${punch * through})`,
      }}
    >
      {WORDS[idx]}
    </div>
  );
};

// Giant LAP behind the can.
export const BackLap: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.lap) return null;
  const punch = 1.18 - 0.18 * ramp(f, S.lap, S.lap + 6, 0, 1, out);
  const away = ramp(f, S.push, S.push + 26, 0, 1, whip) * 1500; // camera rises over the can
  return (
    <div style={{...base, fontSize: 1560, color: C.off, transform: `translateY(${70 + away}px) scale(${punch})`}}>
      LAP
    </div>
  );
};

export const GoAgain: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.goAgain) return null;
  const slide = (1 - ramp(f, S.goAgain, S.goAgain + 8, 0, 1, out)) * -120;
  const away = ramp(f, S.push, S.push + 22, 0, 1, whip) * 900;
  return (
    <div
      style={{
        position: 'absolute',
        left: 90,
        bottom: 70,
        fontFamily: FONT,
        fontSize: 210,
        lineHeight: 0.85,
        color: C.orange,
        whiteSpace: 'nowrap',
        transform: `translate(${slide}px, ${away}px)`,
      }}
    >
      Go again.
    </div>
  );
};
