import {Composition} from 'remotion';
import {LapAd} from './LapAd';
import {FPS, TOTAL} from './timing';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="LapAd"
    component={LapAd}
    durationInFrames={TOTAL}
    fps={FPS}
    width={1920}
    height={1080}
  />
);
