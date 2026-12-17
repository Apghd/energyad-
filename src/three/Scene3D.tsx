import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import React, {useEffect, useMemo, useState} from 'react';
import {continueRender, delayRender, getInputProps, random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {FONT, fontReady} from '../font';
import {CAN, FOV, SNAP_DIST, TAB, TAB_Y, TOP_DIST} from '../geo';
import {C, lerp, out, ramp, S, whip} from '../timing';

// ---------------------------------------------------------------- helpers
const hull = (pts: [number, number][]) => {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
};

const circlePts = (cx: number, cy: number, r: number, n = 96) =>
  Array.from({length: n}, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });

const tabGeometry = () => {
  const pts = hull([
    ...circlePts(0, TAB.holeY, TAB.ringOut),
    ...circlePts(0, TAB.noseY, TAB.noseR),
  ]);
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const hole = new THREE.Path();
  hole.absarc(0, TAB.holeY, TAB.holeR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  // small crescent slot around the rivet
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: TAB.depth,
    bevelEnabled: true,
    bevelThickness: TAB.bevel,
    bevelSize: TAB.bevel,
    bevelSegments: 2,
    curveSegments: 96,
  });
  return g;
};

const openingGeometry = () => {
  const pts = hull([...circlePts(0, -0.26, 0.11), ...circlePts(0, -0.52, 0.18)]);
  return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
};

// Studio environment: black with one tall softbox strip + faint top light.
// Rotating it (scene.environmentRotation) sweeps the highlight over the metal.
const makeEnv = () => {
  const w = 1024, h = 512;
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const lat = (y / h - 0.5) * Math.PI; // DataTexture row 0 = bottom (v=0)
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2 - Math.PI;
      const dLon = Math.abs(lon);
      const strip = dLon < 0.09 && lat > -0.25 && lat < 1.3 ? 7 * (1 - dLon / 0.09) ** 0.5 : 0;
      const fill = Math.abs(lon - 2.2) < 0.5 && lat > 0.1 && lat < 0.9 ? 0.5 : 0;
      const top = lat > 0.35 ? 0.09 * Math.min(1, (lat - 0.35) / 0.5) : 0.01;
      const v = strip + fill + top;
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

const makeLabel = () => {
  const cw = 2048, ch = 1024;
  const cv = document.createElement('canvas');
  cv.width = cw;
  cv.height = ch;
  const g = cv.getContext('2d')!;
  g.fillStyle = C.black;
  g.fillRect(0, 0, cw, ch);
  // giant vertical LAP, cropped top and bottom by the label edge
  g.save();
  g.translate(cw / 2, ch / 2);
  g.rotate(-Math.PI / 2);
  g.fillStyle = C.off;
  g.font = `1000px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LAP', 0, 40);
  g.restore();
  // single acid-orange bar + small copy
  g.fillStyle = C.orange;
  g.fillRect(cw / 2 + 380, 0, 46, ch);
  g.fillStyle = C.off;
  g.font = `64px ${FONT}`;
  g.save();
  g.translate(cw / 2 + 500, ch - 60);
  g.rotate(-Math.PI / 2);
  g.fillText('GO AGAIN.', 0, 0);
  g.restore();
  g.font = `44px ${FONT}`;
  g.fillText('ENERGY · 330ML', cw / 2 - 900, ch - 60);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.offset.x = 0.5; // put the logo at u=0 (faces +z)
  t.anisotropy = 4;
  return t;
};

// ---------------------------------------------------------------- timeline
const LIFT = (TAB.liftDeg * Math.PI) / 180;
const SPIN_W = (Math.PI * 2 * 2.2) / 60; // rad per frame (~2.2 rev/s)

export const tabLift = (f: number) => {
  if (f < S.snap || f >= S.collapse) return 0; // closed can before the snap and for the hero
  // fast snap with a tiny overshoot, then held
  const t = ramp(f, S.snap, S.snap + 7, 0, 1, out);
  const over = Math.sin(ramp(f, S.snap + 4, S.snap + 14, 0, 1, (x) => x) * Math.PI) * 0.06;
  return LIFT * t + over;
};

const canSpin = (f: number) => {
  if (f < S.collapse || f >= S.stop) return 0;
  return -SPIN_W * (S.stop - f); // constant speed, then dead stop at beat 26
};

const holeCenter0 = new THREE.Vector3(0, TAB_Y + TAB.depth + TAB.bevel, -TAB.holeY);
const pose0Dir = new THREE.Vector3(0.32, 1.0, 0.78).normalize();
const pose0 = (dist: number) => ({
  pos: holeCenter0.clone().addScaledVector(pose0Dir, dist),
  target: holeCenter0.clone(),
  up: new THREE.Vector3(0, 1, 0),
});

// Ring-face centre / normal / rivet->hole direction once the tab is lifted by `a`.
const liftedFrame = (a: number) => {
  const axis = new THREE.Vector3(1, 0, 0);
  const pivot = new THREE.Vector3(0, TAB_Y, 0);
  const local = new THREE.Vector3(0, TAB.depth + TAB.bevel, -TAB.holeY);
  const centre = local.clone().applyAxisAngle(axis, a).add(pivot);
  const normal = new THREE.Vector3(0, 1, 0).applyAxisAngle(axis, a);
  const up = new THREE.Vector3(0, 0, -1).applyAxisAngle(axis, a);
  return {centre, normal, up};
};

const HERO = {
  pos: new THREE.Vector3(0, 2.3, 8.6),
  target: new THREE.Vector3(0, 1.8, 0),
};

const lerpV = (a: THREE.Vector3, z: THREE.Vector3, t: number) => a.clone().lerp(z, t);

type Pose = {pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3};

export const cameraAt = (f: number): Pose => {
  const startDist = 1.75;
  const endDist0 = 1.35;
  if (f < S.snap) {
    return pose0(lerp(startDist, endDist0, ramp(f, 0, S.snap, 0, 1, (x) => x)));
  }
  if (f < S.collapse) {
    // whip into the lifted ring, axis-on, at the hand-off distance
    const t = ramp(f, S.snap, S.swapTo2D, 0, 1, whip);
    const a = pose0(endDist0);
    const lf = liftedFrame(LIFT);
    const b: Pose = {
      pos: lf.centre.clone().addScaledVector(lf.normal, SNAP_DIST),
      target: lf.centre.clone(),
      up: lf.up.clone(),
    };
    return {pos: lerpV(a.pos, b.pos, t), target: lerpV(a.target, b.target, t), up: lerpV(a.up, b.up, t).normalize()};
  }
  // top-down on the rim -> arc to hero
  const heroOff = HERO.pos.clone().sub(HERO.target);
  const heroR = heroOff.length();
  const heroTheta = Math.acos(heroOff.y / heroR);
  const rimC = new THREE.Vector3(0, CAN.rimY, 0);
  const t = ramp(f, S.collapse + 4, S.collapse + 60, 0, 1, whip);
  const drift = ramp(f, S.collapse + 60, S.push, 0, 1, (x) => x);
  const theta = lerp(0.0001, heroTheta, t);
  const r = lerp(TOP_DIST, heroR, t) - drift * 0.35;
  const target = lerpV(rimC, HERO.target, t);
  let hero: Pose = {
    pos: target.clone().add(new THREE.Vector3(0, Math.cos(theta) * r, Math.sin(theta) * r)),
    target,
    up: new THREE.Vector3(0, Math.sin(theta), -Math.cos(theta)),
  };
  // dead-stop shake
  if (f >= S.stop && f < S.stop + 10) {
    const k = (1 - (f - S.stop) / 10) * 0.05;
    hero.pos.x += (random(`sx${f}`) - 0.5) * k;
    hero.pos.y += (random(`sy${f}`) - 0.5) * k;
  }
  if (f >= S.push) {
    const p = ramp(f, S.push, S.end - 1, 0, 1, whip);
    const a = pose0(startDist);
    hero = {pos: lerpV(hero.pos, a.pos, p), target: lerpV(hero.target, a.target, p), up: lerpV(hero.up, a.up, p).normalize()};
  }
  return hero;
};

const SWEEP_A = 0.9; // env rotation at frame 0 (and the final frame, for the loop)
const SWEEP_B = SWEEP_A + 2.4;
const envRotAt = (f: number) => {
  const test = (getInputProps() as {envRot?: number}).envRot;
  if (typeof test === 'number') return test;
  if (f < S.swapTo2D) return lerp(SWEEP_A, SWEEP_B, ramp(f, 0, S.swapTo2D, 0, 1, (x) => x * x * (3 - 2 * x)));
  if (f < S.push) return 0.55;
  return lerp(0.55, SWEEP_A, ramp(f, S.push, S.end - 1, 0, 1, whip));
};

// how much "studio light" the scene gets; 0 at the 2D hand-offs
const lightAt = (f: number) => {
  if (f < S.collapse) return 1 - ramp(f, S.snap + 12, S.swapTo2D - 3, 0, 1, (x) => x);
  return ramp(f, S.collapse + 2, S.collapse + 26, 0, 1, (x) => x);
};
// ring-pull glows off-white as it becomes the 2D dial
const tabGlowAt = (f: number) => (f < S.collapse ? ramp(f, S.snap + 12, S.swapTo2D - 3, 0, 1, (x) => x) : 0);
// rim glows off-white as the 2D tunnel ring hands over to it
const rimGlowAt = (f: number) => (f >= S.collapse ? 1 - ramp(f, S.collapse + 2, S.collapse + 22, 0, 1, (x) => x) : 0);

// ---------------------------------------------------------------- scene
const Lights: React.FC<{f: number}> = ({f}) => {
  // ring-pull close-ups stay dark: only the env strip sweeps; key lights are for the hero label
  const L = lightAt(f) * (f >= S.collapse ? 1 : 0.1);
  return (
    <>
      <ambientLight intensity={0.35 * L} />
      <directionalLight position={[-4, 5, 6]} intensity={2.2 * L} />
      <directionalLight position={[6, 2, -3]} intensity={1.2 * L} />
    </>
  );
};

const Rig: React.FC<{f: number; env: THREE.Texture}> = ({f, env}) => {
  const {camera, scene} = useThree();
  scene.environment = env;
  scene.environmentRotation.set(0, envRotAt(f), 0);
  const p = cameraAt(f);
  const cam = camera as THREE.PerspectiveCamera;
  cam.fov = FOV;
  cam.near = 0.01;
  cam.far = 100;
  cam.position.copy(p.pos);
  cam.up.copy(p.up);
  cam.lookAt(p.target);
  cam.updateProjectionMatrix();
  return null;
};

const Can: React.FC<{f: number; label: THREE.Texture; env: THREE.Texture}> = ({f, label, env}) => {
  const geo = useMemo(
    () => ({
      tab: tabGeometry(),
      opening: openingGeometry(),
      neck: new THREE.LatheGeometry(
        [
          new THREE.Vector2(1.0, CAN.bodyTop - 0.001),
          new THREE.Vector2(0.985, CAN.bodyTop + 0.08),
          new THREE.Vector2(0.93, CAN.bodyTop + 0.2),
          new THREE.Vector2(0.885, CAN.rimY - 0.04),
          new THREE.Vector2(0.87, CAN.rimY),
        ],
        128,
      ),
      bottom: new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, 0.16),
          new THREE.Vector2(0.62, 0.05),
          new THREE.Vector2(0.84, 0.0),
          new THREE.Vector2(0.95, 0.04),
          new THREE.Vector2(1.0, CAN.bodyBottom + 0.001),
        ],
        128,
      ),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      alu: new THREE.MeshStandardMaterial({color: '#cfcfcf', metalness: 1, roughness: 0.22}),
      lid: new THREE.MeshStandardMaterial({color: '#bdbdbd', metalness: 1, roughness: 0.3}),
      rim: new THREE.MeshStandardMaterial({color: '#d8d8d8', metalness: 1, roughness: 0.18}),
      tab: new THREE.MeshStandardMaterial({color: '#e0e0e0', metalness: 1, roughness: 0.16}),
      label: new THREE.MeshStandardMaterial({map: label, metalness: 0.15, roughness: 0.42}),
      opening: new THREE.MeshStandardMaterial({color: '#9a9a9a', metalness: 1, roughness: 0.45}),
    }),
    [label],
  );
  const L = lightAt(f);
  for (const m of Object.values(mats)) {
    m.envMap = env;
    m.envMapRotation.set(0, envRotAt(f), 0); // material envMap ignores scene.environmentRotation
  }
  for (const m of [mats.alu, mats.lid, mats.label, mats.opening]) m.envMapIntensity = L;
  const tg = tabGlowAt(f);
  mats.tab.envMapIntensity = L;
  mats.tab.emissive.set(C.off);
  mats.tab.emissiveIntensity = tg;
  const rg = rimGlowAt(f);
  mats.rim.envMapIntensity = L;
  mats.rim.emissive.set(C.off);
  mats.rim.emissiveIntensity = rg;
  // opening pushes in while the tab is up
  const opened = f >= S.snap + 2 && f < S.collapse;
  mats.opening.color.set(opened ? '#000000' : '#9a9a9a');
  mats.opening.metalness = opened ? 0 : 1;

  return (
    <group rotation={[0, canSpin(f), 0]}>
      <mesh material={mats.label} position={[0, (CAN.bodyBottom + CAN.bodyTop) / 2, 0]}>
        <cylinderGeometry args={[1, 1, CAN.bodyTop - CAN.bodyBottom, 160, 1, true]} />
      </mesh>
      <mesh geometry={geo.neck} material={mats.alu} />
      <mesh geometry={geo.bottom} material={mats.alu} />
      <mesh material={mats.rim} position={[0, CAN.rimY, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[CAN.rimR, CAN.rimTube, 24, 160]} />
      </mesh>
      <mesh material={mats.lid} position={[0, (CAN.lidY + CAN.rimY) / 2, 0]}>
        <cylinderGeometry args={[CAN.rimR, 0.85, CAN.rimY - CAN.lidY, 128, 1, true]} />
      </mesh>
      <mesh material={mats.lid} position={[0, CAN.lidY, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.85, 128]} />
      </mesh>
      <mesh material={mats.lid} position={[0, CAN.lidY + 0.004, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.74, 0.012, 12, 128]} />
      </mesh>
      <mesh geometry={geo.opening} material={mats.opening} position={[0, CAN.lidY + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh material={mats.lid} position={[0, TAB_Y + 0.02, 0]}>
        <cylinderGeometry args={[0.05, 0.055, 0.03, 32]} />
      </mesh>
      <group position={[0, TAB_Y, 0]} rotation={[tabLift(f), 0, 0]}>
        <mesh geometry={geo.tab} material={mats.tab} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
};

export const Scene3D: React.FC<{width: number; height: number}> = ({width, height}) => {
  const f = useCurrentFrame();
  const env = useMemo(() => makeEnv(), []);
  const [label, setLabel] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => delayRender('can label'));
  useEffect(() => {
    fontReady.then(() => {
      setLabel(makeLabel());
      continueRender(handle);
    });
  }, [handle]);
  return (
    <ThreeCanvas width={width} height={height} flat gl={{antialias: true, alpha: true}} style={{position: 'absolute', inset: 0}}>
      <Rig f={f} env={env} />
      <Lights f={f} />
      {label ? <Can f={f} label={label} env={env} /> : null}
    </ThreeCanvas>
  );
};
