import React from 'react';
import {Freeze, useCurrentFrame} from 'remotion';
import {LapAd} from './LapAd';
import {LapV3} from './v3/LapV3';

// Motion-blur harness: runs at SUB x 60fps. Each group of SUB frames samples the
// 60fps ad across a 180-degree shutter; scripts/render-smooth.mjs averages each group.
export const SUB = 8;
export const SHUTTER = 0.5; // fraction of a 60fps frame the shutter is open

export const SmoothTest: React.FC<{start: number; comp?: string}> = ({start, comp}) => {
  const f = useCurrentFrame();
  const k = f % SUB;
  const t = start + Math.floor(f / SUB) + ((k + 0.5) / SUB - 0.5) * SHUTTER;
  return (
    <Freeze frame={t}>
      {comp === 'v3' ? <LapV3 audio={false} /> : <LapAd audio={false} />}
    </Freeze>
  );
};
