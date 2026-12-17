import {Composition} from 'remotion';
import {LapAd} from './LapAd';
import {FPS, TOTAL} from './timing';
import {SmoothTest, SUB} from './SmoothTest';
import {LapV3} from './v3/LapV3';

export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="LapAd"
    component={LapAd}
    durationInFrames={TOTAL}
    fps={FPS}
    width={1920}
    height={1080}
  />
  <Composition
    id="SmoothTest"
    component={SmoothTest}
    durationInFrames={3 * FPS * SUB}
    fps={FPS * SUB}
    width={1920}
    height={1080}
    defaultProps={{start: 600}}
  />
  <Composition
    id="BlurV3"
    component={SmoothTest}
    durationInFrames={TOTAL * SUB}
    fps={FPS * SUB}
    width={1920}
    height={1080}
    defaultProps={{start: 0, comp: 'v3'}}
  />
  <Composition
    id="LapV3"
    component={LapV3}
    durationInFrames={TOTAL}
    fps={FPS}
    width={1920}
    height={1080}
  />
  </>
);
