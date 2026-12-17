// V3 ("drink") timeline, in 60fps frames. Seconds as briefed.
const s = (sec: number) => Math.round(sec * 60);

export const V = {
  wet: s(0), // wet can close-up, light sweep
  whipUp: s(1.0), // whip up to the ring pull (overlaps the close-up)
  lift: s(1.5), // tab lifts
  crack: s(2.0), // HARD STOP 1
  burst: s(2.0), // liquid bursts at the camera
  swirl: s(3.0), // swirls into a circle
  dial: s(4.0), // the circle is the speedometer
  max: s(6.5), // HARD STOP 2: MAX
  tunnel: s(7.0),
  words: [s(7.6), s(8.4), s(9.2)], // TIRED. LATE. GO.
  throughO: s(10.0),
  punch: s(10.6), // can punches up through the crown
  spin: s(11.3),
  land: s(12.5), // HARD STOP 3: can lands dead
  lap: s(12.5),
  goAgain: s(13.0),
  flavour: s(13.4),
  push: s(15.0),
  end: s(16.0),
};
