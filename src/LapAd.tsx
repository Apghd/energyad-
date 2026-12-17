import React from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Circle2D} from './Circle2D';
import './font';
import {Scene3D} from './three/Scene3D';
import {C, S} from './timing';
import {BackLap, GoAgain, TunnelWords} from './Type';

export const LapAd: React.FC<{audio?: boolean}> = ({audio = true}) => {
  const f = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const show3D = f < S.swapTo2D || f >= S.collapse;
  return (
    <AbsoluteFill style={{backgroundColor: C.black, overflow: 'hidden'}}>
      <BackLap />
      {show3D && <Scene3D width={width} height={height} />}
      <Circle2D />
      <TunnelWords />
      <GoAgain />

      {/* one premixed, limited master (scripts/make-audio.mjs): peak -1.5 dBFS */}
      {audio && <Audio src={staticFile('audio/mix.wav')} />}
    </AbsoluteFill>
  );
};
