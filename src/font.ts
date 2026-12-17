import {continueRender, delayRender, staticFile} from 'remotion';

export const FONT = 'LapCond';

let ready: Promise<void> = Promise.resolve();
if (typeof window !== 'undefined' && typeof FontFace !== 'undefined') {
  const handle = delayRender('Loading condensed font');
  const face = new FontFace(FONT, `url(${staticFile('fonts/Anton.woff2')})`);
  ready = face
    .load()
    .then((f) => {
      document.fonts.add(f);
    })
    .catch((e) => console.error('font failed', e))
    .finally(() => continueRender(handle));
}
export const fontReady = ready;
