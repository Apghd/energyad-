import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import '../font';
import {C} from '../timing';
import {Can3D} from './Can3D';
import {BackLap, EndLines} from './EndType';
import {Burst, LiquidDial} from './Liquid2D';
import {V} from './timeline';

// V3: restructured around the drink. Stills stage: only the key moments are built.
export const LapV3: React.FC = () => {
  const f = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const show3D = f < V.burst || f >= V.throughO;
  return (
    <AbsoluteFill style={{backgroundColor: C.black, overflow: 'hidden'}}>
      <BackLap />
      {show3D && <Can3D width={width} height={height} />}
      <Burst />
      <LiquidDial />
      <EndLines />
    </AbsoluteFill>
  );
};
