import React from 'react';
import {useCurrentFrame} from 'remotion';
import {FONT} from '../font';
import {C, out, ramp, whip} from '../timing';
import {V} from './timeline';

// End frame: giant cropped LAP behind the can, "Go again." bottom-left,
// "Blood orange energy." bottom-right. Text holds ride a slow push-in (never frozen).
const LAP_BASE = 800;
const drift = (f: number, from: number) => 1 + 0.018 * Math.max(0, (f - from) / 60);

export const BackLap: React.FC = () => {
  const f = useCurrentFrame();
  if (f < V.lap) return null;
  const punch = (1.12 - 0.12 * ramp(f, V.lap, V.lap + 10, 0, 1, out)) * drift(f, V.lap);
  const away = ramp(f, V.push - 10, V.push + 26, 0, 1, whip) * 1500;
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

const Line: React.FC<{from: number; side: 'left' | 'right'; size: number; color: string; children: string}> = ({from, side, size, color, children}) => {
  const f = useCurrentFrame();
  if (f < from) return null;
  const dir = side === 'left' ? -1 : 1;
  const slide = (1 - ramp(f, from, from + 14, 0, 1, out)) * 700 * dir;
  const exit = ramp(f, V.push - 14, V.push + 4, 0, 1, whip) * 900 * dir; // overlaps the push
  return (
    <div
      style={{
        position: 'absolute',
        [side]: 80,
        top: LAP_BASE + 40,
        height: 1080 - LAP_BASE - 40,
        display: 'flex',
        alignItems: 'center',
        fontFamily: FONT,
        fontSize: size,
        lineHeight: 1,
        letterSpacing: '0.02em',
        color,
        whiteSpace: 'nowrap',
        transform: `translateX(${slide + exit}px) scale(${drift(f, from)})`,
        transformOrigin: `${side} center`,
      }}
    >
      {children}
    </div>
  );
};

export const EndLines: React.FC = () => (
  <>
    <Line from={V.goAgain} side="left" size={150} color={C.orange}>Go again.</Line>
    <Line from={V.flavour} side="right" size={64} color={C.off}>Blood orange energy.</Line>
  </>
);
