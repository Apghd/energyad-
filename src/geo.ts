// Shared measurements so the 3D ring pull and the 2D circle line up exactly
// at the hand-off frames.
export const FOV = 30; // degrees, vertical
export const H = 1080;
export const W = 1920;
export const FOCAL = H / 2 / Math.tan(((FOV / 2) * Math.PI) / 180); // px

// Ring pull (tab), in tab-plane units. Hole end at +Y, rivet at origin.
export const TAB = {
  holeY: 0.42,
  ringOut: 0.2,
  holeR: 0.135,
  noseY: -0.08,
  noseR: 0.1,
  depth: 0.026,
  bevel: 0.011, // rounded rolled edge
  liftDeg: 78,
};
export const HOLE_R_EFF = TAB.holeR - TAB.bevel;
export const RING_OUT_EFF = TAB.ringOut + TAB.bevel;

// Slim 250ml can, in world units (radius 1). Real slim can: 53mm x 134mm (~2.5:1).
export const CAN = {
  bodyBottom: 0.18,
  bodyTop: 4.62,
  lidY: 4.895, // shallow chuck wall: lid runs straight into the rim
  rimY: 4.93,
  rimR: 0.86,
  rimTube: 0.034,
};
export const TAB_Y = CAN.lidY + 0.006;

// The 2D dial ring radius the 3D ring-pull hole hands over to (frame 150),
// and the tunnel-collapse radius that hands over to the 3D can rim (frame 660).
export const DIAL_R = 330;
export const RIM_PX = 360;
export const SNAP_DIST = (FOCAL * HOLE_R_EFF) / DIAL_R; // camera->ring distance at hand-off
export const TOP_DIST = (FOCAL * CAN.rimR) / RIM_PX; // camera height above rim at hand-off
export const RIM_STROKE = (2 * CAN.rimTube * FOCAL) / TOP_DIST;
