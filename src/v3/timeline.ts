// V3 ("drink") timeline, in 60fps frames. Seconds as briefed.
// Only two hard stops: the can crack (2.0s) and MAX (6.5s). Everything else eases through.
const s = (sec: number) => Math.round(sec * 60);

export const V = {
  wet: s(0), // wet can close-up, light sweep, drops sliding
  whipUp: s(0.95), // whip up to the ring pull (overlaps the close-up)
  lift: s(1.3), // whip lands on the lid; tab starts lifting straight away
  crack: s(2.0), // HARD STOP 1: tab snaps open
  burst: s(2.0), // liquid bursts out of the opening at the camera
  covered: s(2.6), // burst fills the frame (3D can hidden from here)
  gather: s(2.6), // liquid pulls into one circle...
  drain: s(3.25), // ...and drains into the bottom of the dial
  dial: s(4.0), // needle starts to climb
  max: s(6.5), // HARD STOP 2: MAX
  dive: s(7.0), // dive into the dial: tunnel of liquid rings
  words: [s(7.6), s(8.4), s(9.2)], // TIRED. LATE. GO. (arrival)
  throughO: s(9.8), // fly through the O
  crownStart: s(10.05), // splash erupts as we come through
  spinStart: s(10.25), // can already turning as it bursts up (~10.5s)
  launch: s(10.3),
  settle: s(12.5), // can settles, LAP slams in, bass hit
  lap: s(12.5),
  goAgain: s(13.0),
  flavour: s(13.4),
  push: s(15.0), // push back into the wet can (matches frame 0)
  end: s(16.0),
};
