import {Config} from '@remotion/cli/config';

// No GPU in this environment: force software WebGL (SwiftShader via ANGLE).
Config.setChromiumOpenGlRenderer('swangle');
Config.setVideoImageFormat('jpeg');
Config.setConcurrency(1);
Config.setBrowserExecutable('/usr/bin/google-chrome'); // remotion.media download is blocked here
