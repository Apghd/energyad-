import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Circle2D} from './Circle2D';
import './font';
import {Scene3D} from './three/Scene3D';
import {C, S} from './timing';
import {BackLap, GoAgain, TunnelWords} from './Type';

export const LapAd: React.FC = () => {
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

      <Audio src={staticFile('audio/beat.wav')} />
      <Sequence from={S.snap - 1} durationInFrames={60}>
        <Audio src={staticFile('audio/crack.wav')} />
      </Sequence>
      {/* whoosh peaks 0.8s (48f) after start: land it on the dive (beat 14) and the final push (beat 30) */}
      <Sequence from={S.dive - 48} durationInFrames={60}>
        <Audio src={staticFile('audio/whoosh.wav')} volume={0.8} />
      </Sequence>
      <Sequence from={S.push - 30} durationInFrames={60}>
        <Audio src={staticFile('audio/whoosh.wav')} volume={0.6} />
      </Sequence>
      <Sequence from={S.collapse} durationInFrames={132}>
        <Audio src={staticFile('audio/basshit.wav')} />
      </Sequence>
      <Sequence from={S.stop} durationInFrames={132}>
        <Audio src={staticFile('audio/basshit.wav')} volume={0.7} />
      </Sequence>
    </AbsoluteFill>
  );
};
