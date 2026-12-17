import React from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import '../font';
import {C} from '../timing';
import {Can3D} from './Can3D';
import {CrownBack, CrownFront} from './Crown2D';
import {BackLap, EndLines} from './EndType';
import {Burst, DialScene} from './Liquid2D';
import {V} from './timeline';
import {Tunnel} from './Tunnel';

// V3: built around the drink. Only the can is 3D; all liquid and ice is flat 2D.
export const LapV3: React.FC<{audio?: boolean}> = ({audio = true}) => {
  const f = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const show3D = f < V.covered + 6 || f >= V.throughO;
  return (
    <AbsoluteFill style={{backgroundColor: C.black, overflow: 'hidden'}}>
      <BackLap />
      <CrownBack />
      {show3D && <Can3D width={width} height={height} />}
      <CrownFront />
      <Burst />
      <DialScene />
      <Tunnel />
      <EndLines />
      {audio && <Audio src={staticFile('audio/mix_v3.wav')} />}
    </AbsoluteFill>
  );
};
