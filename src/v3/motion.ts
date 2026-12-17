// Pure motion maths for V3, shared by the 3D can and the 2D layers that must sit on it
// (burst origin at the opening, crown round the can's base, spin droplets off its edges).
import {Easing} from 'remotion';
import * as THREE from 'three';
import {CAN, FOV, TAB, TAB_Y} from '../geo';
import {HERO} from '../three/Scene3D';
import {lerp, ramp} from '../timing';
import {V} from './timeline';

export type Pose = {pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3};
export const UP = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// ---------------------------------------------------------------- camera
// wet close-up: slow continuous orbit + drift up the can (defined for f<0 too: the loop push)
export const wetPose = (f: number): Pose => {
  const a = -0.3 + 0.0022 * f;
  const R = 3.25;
  const y = 2.75 + 0.002 * f;
  const pos = new THREE.Vector3(Math.sin(a) * R, y, Math.cos(a) * R);
  const tangent = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const target = new THREE.Vector3(0, y - 0.1, 0).addScaledVector(tangent, 0.62);
  return {pos, target, up: UP.clone()};
};

export const OPENING = new THREE.Vector3(0, CAN.lidY + 0.004, 0.39);
const TAB_MID = new THREE.Vector3(0, TAB_Y, 0.02);
const TAB_DIR = new THREE.Vector3(0.28, 1.0, 0.95).normalize();
// looking down on the tab: slow push, then (after the crack) a fast push into the opening
const tabPose = (f: number): Pose => {
  const d = lerp(2.45, 2.1, ramp(f, V.whipUp, V.crack, 0, 1, (x) => x)) - 0.95 * ramp(f, V.crack, V.covered + 10, 0, 1, Easing.bezier(0.5, 0, 0.6, 1));
  const target = TAB_MID.clone().lerp(OPENING, ramp(f, V.crack, V.covered, 0, 1, smooth));
  return {pos: target.clone().addScaledVector(TAB_DIR, d), target, up: UP.clone()};
};

const blendPose = (a: Pose, b: Pose, t: number): Pose => ({
  pos: a.pos.clone().lerp(b.pos, t),
  target: a.target.clone().lerp(b.target, t),
  up: a.up.clone().lerp(b.up, t).normalize(),
});

// hero: comes in fast from the fly-through and keeps a slow push all the way to the end
// (the slow push gets a little stronger through the settle and the text holds)
export const dollyAt = (f: number) => {
  const x = (f - V.throughO) / (V.push - V.throughO);
  return 1 + 0.38 * Math.exp(-(f - V.throughO) / 34) - 0.03 * x - 0.1 * Math.pow(Math.max(0, (f - (V.settle - 40)) / (V.push - V.settle + 40)), 1.15);
};
// hero light sweep: the key light and reflections crawl across the can through the holds
export const heroRotAt = (f: number) => 0.3 + 0.62 * ramp(f, V.spinStart + 40, V.push + 40, 0, 1, (x) => x);
const heroPose = (f: number): Pose => {
  const off = HERO.pos.clone().sub(HERO.target).multiplyScalar(dollyAt(f));
  return {pos: HERO.target.clone().add(off), target: HERO.target.clone(), up: UP.clone()};
};

export const poseAt = (f: number): Pose => {
  if (f < V.throughO - 20) {
    const w = ramp(f, V.whipUp, V.lift, 0, 1, Easing.bezier(0.5, 0, 0.3, 1));
    return w <= 0 ? wetPose(f) : blendPose(wetPose(f), tabPose(f), w);
  }
  if (f < V.push) return heroPose(f);
  // push back into the wet label: lands exactly on frame 0's pose (wetPose keeps drifting)
  const e = ramp(f, V.push, V.end, 0, 1, Easing.bezier(0.55, 0, 0.3, 1));
  return blendPose(heroPose(f), wetPose(f - V.end), e);
};

export const isWetLight = (f: number) => f < V.throughO - 20;
// 0 = hero lighting, 1 = wet lighting (blended on the push, once the label fills the frame)
export const wetMixAt = (f: number) => (isWetLight(f) ? 1 : ramp(f, V.push + 22, V.push + 52, 0, 1, smooth));

// ---------------------------------------------------------------- can
// tab: starts lifting the moment the whip lands (1.3s), keeps rising, snaps open on the crack
export const tabLiftAt = (f: number) => {
  if (f < V.lift || f >= V.throughO) return 0;
  const x = ramp(f, V.lift, V.crack - 3, 0, 1, (t) => t);
  const strain = 24 * DEG * (0.45 * x + 0.55 * x * x);
  const snapT = ramp(f, V.crack - 3, V.crack + 1, 0, 1, Easing.bezier(0.2, 0.6, 0.3, 1));
  const over = Math.sin(ramp(f, V.crack, V.crack + 6, 0, 1) * Math.PI) * 4 * DEG;
  return lerp(strain, (TAB.liftDeg * Math.PI) / 180, snapT) + over;
};

// Spin: one full turn, fast at the start (~70% of it in the first 40% of the time), slowing
// smoothly into a 2.5deg overshoot at ~11.85s, which eases back to LAP-on at 12.5s.
const T0 = V.spinStart, T1 = V.settle;
const OVER = 2.5 * DEG;
export const spinX = (f: number) => clamp01((f - T0) / (T1 - T0));
export const spinAt = (f: number) => {
  if (f < V.throughO - 20 || f >= V.push + 40) return 0;
  const x = spinX(f);
  const u = Math.min(1, x / 0.8);
  const p = 1 - Math.pow(1 - u, 1.74); // p(0.5) = 0.70 -> 70% at x = 0.4
  const back = smooth(clamp01((x - 0.8) / 0.2));
  return -2 * Math.PI + (2 * Math.PI + OVER) * p - OVER * back;
};
// angular speed (rad/frame), for the droplets thrown off
export const spinSpeedAt = (f: number) => (spinAt(f + 0.5) - spinAt(f - 0.5));

// rise: launched from below, rises a touch past its final height (peak ~11.1s), eases back
export const canYAt = (f: number) => {
  if (f < V.throughO - 20) return 0;
  const x = spinX(f);
  const PEAK = 0.38;
  if (x < PEAK) return lerp(-6.4, 0.3, 1 - Math.pow(1 - x / PEAK, 2.6));
  return lerp(0.3, 0, smooth(clamp01((x - PEAK) / (0.95 - PEAK))));
};
// tilt ~8deg at launch, straightening as it slows
export const tiltAt = (f: number) => (f < V.throughO - 20 ? 0 : 8 * DEG * (1 - smooth(clamp01(spinX(f) / 0.75))));

// ---------------------------------------------------------------- projection
const cam = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.01, 200);
export const project = (f: number, p: THREE.Vector3) => {
  const pose = poseAt(f);
  cam.position.copy(pose.pos);
  cam.up.copy(pose.up);
  cam.lookAt(pose.target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const v = p.clone().project(cam);
  return {x: (v.x + 1) * 960, y: (1 - v.y) * 540, behind: v.z > 1};
};
// world point on the can (local, before spin/tilt) -> world, using the can transform at f
export const canToWorld = (f: number, local: THREE.Vector3) => {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(0, canYAt(f), 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tiltAt(f))),
    new THREE.Vector3(1, 1, 1),
  );
  const pivot = new THREE.Vector3(0, CAN_PIVOT, 0);
  return local.clone().sub(pivot).applyMatrix4(m).add(pivot);
};
export const CAN_PIVOT = 2.5;
