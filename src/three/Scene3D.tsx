import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import React, {useEffect, useMemo, useState} from 'react';
import {continueRender, delayRender, getInputProps, random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {FONT, fontReady} from '../font';
import {CAN, FOV, SNAP_DIST, TAB, TAB_Y, TOP_DIST} from '../geo';
import {C, lerp, out, ramp, S, snap, whip} from '../timing';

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

export const tabGeometry = () => {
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
    bevelSegments: 6,
    curveSegments: 96,
  });
  return smoothNormals(g);
};

// Average normals of all vertices sharing a position (ignores uv seams), so the rounded
// bevel shades smoothly instead of as facets. Flat caps keep (0,0,±1) away from the edge.
export const smoothNormals = (g: THREE.BufferGeometry) => {
  const pos = g.getAttribute('position');
  g.computeVertexNormals();
  const nor = g.getAttribute('normal');
  const key = (i: number) =>
    `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const acc = new Map<string, THREE.Vector3>();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i);
    const k = key(i);
    const a = acc.get(k);
    if (a) a.add(n);
    else acc.set(k, n.clone());
  }
  for (let i = 0; i < pos.count; i++) {
    const a = acc.get(key(i))!.clone().normalize();
    // keep the flat caps flat: only smooth where the face normal is not already the cap normal
    n.fromBufferAttribute(nor, i);
    if (Math.abs(n.z) > 0.999 && Math.abs(a.z) > 0.9) continue;
    nor.setXYZ(i, a.x, a.y, a.z);
  }
  nor.needsUpdate = true;
  return g;
};

export const openingGeometry = () => {
  const pts = hull([...circlePts(0, -0.26, 0.11), ...circlePts(0, -0.52, 0.18)]);
  return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
};

// Studio environment: black with one tall softbox strip + faint top light.
// Rotating it (scene.environmentRotation) sweeps the highlight over the metal.
export const makeEnv = (hero = false) => {
  const w = 1024, h = 512;
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const lat = (y / h - 0.5) * Math.PI; // DataTexture row 0 = bottom (v=0)
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2 - Math.PI;
      const dLon = Math.abs(lon);
      // one narrow, hot strip; everything else almost black
      const strip = !hero && dLon < 0.028 && lat > -0.3 && lat < 1.35 ? 16 * (1 - dLon / 0.028) ** 0.6 : 0;
      // dim horizon band: lights the inside of the rim curl so the lid visibly joins the rim
      // horizon band with structure (dim base + a few bright bars), so the lifted tab and the
      // inside of the rim show real bright/dark reflections instead of flat grey
      const bars = [-2.4, -0.9, 0.6, 2.0].reduce((acc, c) => {
        const d = Math.abs(((lon - c + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        return acc + (d < 0.07 ? 2.2 * (1 - d / 0.07) ** 0.5 : 0);
      }, 0);
      const horizon = !hero && lat > -0.25 && lat < 0.4 ? 0.05 + bars : 0;
      const heroStrips = hero
        ? [-2.7, -1.5, -0.35, 0.9, 2.1].reduce((a, c, k) => {
            const d = Math.abs(((lon - c + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            const wdt = k % 2 ? 0.05 : 0.09;
            return a + (d < wdt && lat > -0.6 && lat < 1.2 ? 6 * (1 - d / wdt) ** 0.5 : 0);
          }, 0)
        : 0;
      const top = hero ? (lat > 1.0 ? 0.13 : 0.015) + heroStrips : lat > 0.35 ? 0.018 : 0.004;
      const v = strip + top + (hero ? 0 : horizon);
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

// Fine brushing: random per-line height. `along` = lines vary along v (concentric on a lathe)
// or along u (straight, for the tab).
export const makeBrush = (along: 'u' | 'v', n = 4096) => {
  const w = along === 'u' ? n : 4;
  const h = along === 'u' ? 4 : n;
  const d = new Uint8Array(w * h * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const line = Array.from({length: n}, () => rnd());
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = along === 'u' ? x : y;
      const v = Math.round(110 + 110 * (0.65 * line[k] + 0.35 * line[(k * 7 + 3) % n]));
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
};

const blendEnv = (a: THREE.DataTexture, b: THREE.DataTexture, k: number) => {
  const da = a.image.data as Float32Array, db = b.image.data as Float32Array;
  const d = new Float32Array(da.length);
  for (let i = 0; i < d.length; i++) d[i] = da[i] + (db[i] - da[i]) * k;
  const t = new THREE.DataTexture(d, a.image.width, a.image.height, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

const LABEL_W = 2048;
export const makeLabel = (opts: {w?: number; bottom?: string; bottomPx?: number; decorate?: (g: CanvasRenderingContext2D, cw: number, ch: number) => void} = {}) => {
  const cw = opts.w ?? LABEL_W;
  const ch = Math.round((cw * (CAN.bodyTop - CAN.bodyBottom)) / (2 * Math.PI)); // square texels
  const u = cw / 2048; // all layout below was authored at 2048 wide
  const cv = document.createElement('canvas');
  cv.width = cw;
  cv.height = ch;
  const g = cv.getContext('2d')!;
  g.fillStyle = C.orange;
  g.fillRect(0, 0, cw, ch);
  g.fillStyle = C.black;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // LAP: fits inside ~100deg of arc so it reads flat-on from the front, stretched tall
  const targetW = (88 / 360) * cw; // inside the rim-light streaks
  g.font = `400px ${FONT}`;
  const m = g.measureText('LAP');
  const fs = (400 * targetW) / m.width;
  const capH = (m.actualBoundingBoxAscent / 400) * fs;
  const stretch = 1.75;
  const midY = ch * 0.47;
  g.save();
  g.translate(cw / 2, midY + (capH * stretch) / 2);
  g.scale(1, stretch);
  g.font = `${fs}px ${FONT}`;
  g.fillText('LAP', 0, 0);
  g.restore();
  // small copy, still inside the front arc
  g.font = `${56 * u}px ${FONT}`;
  g.fillText('GO AGAIN.', cw / 2, midY - (capH * stretch) / 2 - 50 * u);
  g.font = `${(opts.bottomPx ?? 40) * u}px ${FONT}`;
  g.fillText(opts.bottom ?? 'ENERGY  ·  250ML', cw / 2, ch - 70 * u);
  g.fillRect(cw / 2 - targetW / 2, ch - 140 * u, targetW, 8 * u);
  // BACK (canvas edges = u 0.5 = facing away): giant vertical GO AGAIN., wrapped across the seam
  g.save();
  g.font = `400px ${FONT}`;
  const bm = g.measureText('GO AGAIN.');
  const bfs = (400 * ch * 0.9) / bm.width;
  g.font = `${bfs}px ${FONT}`;
  const bCap = (bm.actualBoundingBoxAscent / 400) * bfs;
  for (const x of [0, cw]) {
    g.save();
    g.translate(x - bCap / 2, ch / 2);
    g.rotate(Math.PI / 2); // reads top-to-bottom
    g.textAlign = 'center';
    g.fillText('GO AGAIN.', 0, 0);
    g.restore();
  }
  g.restore();
  // SIDES (+-90deg): the one circle, big black rings, so the spin never shows plain orange
  g.lineWidth = 46 * u;
  g.strokeStyle = C.black;
  for (const x of [cw / 4, (3 * cw) / 4]) {
    g.beginPath();
    g.arc(x, ch * 0.5, 175 * u, 0, Math.PI * 2);
    g.stroke();
  }
  opts.decorate?.(g, cw, ch);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.offset.x = 0.5; // canvas centre at u=0, which faces +z (the hero camera)
  t.anisotropy = 8;
  return t;
};

// ---------------------------------------------------------------- timeline
export const LIFT = (TAB.liftDeg * Math.PI) / 180;

export const tabLift = (f: number) => {
  if (f < S.snap || f >= S.collapse) return 0; // closed can before the snap and for the hero
  // fast snap with a tiny overshoot, then held
  const t = ramp(f, S.snap, S.snap + 7, 0, 1, out);
  const over = Math.sin(ramp(f, S.snap + 4, S.snap + 14, 0, 1, out) * Math.PI) * 0.06;
  return LIFT * t + over;
};

const SPIN_TOTAL = Math.PI * 2 * 1.5; // 1.5 turns in one second: 9deg/frame at 60fps, no strobing
const canSpin = (f: number) => {
  if (f < S.collapse) return 0;
  if (f >= S.stop) {
    // dead stop on beat 25: tiny overshoot that snaps back in 6 frames, then nothing moves
    return Math.sin(ramp(f, S.stop, S.stop + 6, 0, 1, out) * Math.PI) * 0.06;
  }
  // constant top speed reached 8 frames after the start, held right up to the stop
  const T = S.stop - S.spin;
  const a = 8 / T;
  const t = Math.max(0, (f - S.spin) / T);
  const p = t < a ? (t * t) / (2 * a) / (1 - a / 2) : (t - a / 2) / (1 - a / 2);
  return -SPIN_TOTAL * (1 - p); // before the spin it shows the back graphic (1.5 turns = back)
};

const holeCenter0 = new THREE.Vector3(0, TAB_Y + TAB.depth + TAB.bevel, -TAB.holeY);
const pose0Dir = new THREE.Vector3(0.32, 1.0, 0.78).normalize();
const pose0 = (dist: number) => ({
  pos: holeCenter0.clone().addScaledVector(pose0Dir, dist),
  target: holeCenter0.clone(),
  up: new THREE.Vector3(0, 1, 0),
});

// Ring-face centre / normal / rivet->hole direction once the tab is lifted by `a`.
export const liftedFrame = (a: number) => {
  const axis = new THREE.Vector3(1, 0, 0);
  const pivot = new THREE.Vector3(0, TAB_Y, 0);
  const local = new THREE.Vector3(0, TAB.depth + TAB.bevel, -TAB.holeY);
  const centre = local.clone().applyAxisAngle(axis, a).add(pivot);
  const normal = new THREE.Vector3(0, 1, 0).applyAxisAngle(axis, a);
  const up = new THREE.Vector3(0, 0, -1).applyAxisAngle(axis, a);
  return {centre, normal, up};
};

const HERO_TILT = (22 * Math.PI) / 180;
const HERO_DIST = 10.9;
const HERO_TARGET = new THREE.Vector3(0, 2.5, 0);
export const HERO = {
  pos: HERO_TARGET.clone().add(new THREE.Vector3(0, Math.sin(HERO_TILT), Math.cos(HERO_TILT)).multiplyScalar(HERO_DIST)),
  target: HERO_TARGET,
};

const lerpV = (a: THREE.Vector3, z: THREE.Vector3, t: number) => a.clone().lerp(z, t);

type Pose = {pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3};

export const cameraAt = (f: number): Pose => {
  const startDist = 1.55;
    if (f < S.snap) return pose0(startDist); // locked off: only the light moves
  if (f < S.collapse) {
    // whip into the lifted ring, axis-on, at the hand-off distance
    const t = ramp(f, S.snap, S.swapTo2D, 0, 1, whip);
    const a = pose0(startDist);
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
  // orbit about the can's centre: the axis stays on screen centre the whole way, and at t=0
  // this is exactly the top-down hand-off view (rim at TOP_DIST, 360px radius)
  const t = ramp(f, S.collapse + 2, S.spin, 0, 1, whip);
  const theta = lerp(0.0001, heroTheta, t);
  const r = lerp(CAN.rimY + TOP_DIST - HERO.target.y, heroR, t);
  const target = HERO.target.clone();
  let hero: Pose = {
    pos: target.clone().add(new THREE.Vector3(0, Math.cos(theta) * r, Math.sin(theta) * r)),
    target,
    up: new THREE.Vector3(0, Math.sin(theta), -Math.cos(theta)),
  };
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
  return lerp(0.55, SWEEP_A, envBlendAt(f));
};

// 0 = hero env, 1 = ring-pull env. Blended only once the lid fills the frame on the push.
const envBlendAt = (f: number) => ramp(f, S.push + 38, S.push + 56, 0, 1, snap);

// how much "studio light" the scene gets; 0 at the 2D hand-offs
const lightAt = (f: number) => {
  if (f < S.collapse) return 1 - ramp(f, S.snap + 12, S.swapTo2D - 3, 0, 1, snap);
  return ramp(f, S.collapse + 2, S.collapse + 26, 0, 1, snap);
};
// ring-pull glows off-white as it becomes the 2D dial
const tabGlowAt = (f: number) => (f < S.collapse ? ramp(f, S.swapTo2D - 7, S.swapTo2D - 2, 0, 1, snap) : 0);
// rim glows off-white as the 2D tunnel ring hands over to it
const rimGlowAt = (f: number) => (f >= S.collapse ? 1 - ramp(f, S.collapse + 2, S.collapse + 22, 0, 1, snap) : 0);

// ---------------------------------------------------------------- scene
const Lights: React.FC<{f: number}> = ({f}) => {
  const L = f >= S.collapse ? lightAt(f) * (1 - envBlendAt(f)) : 0; // ring pull: env strip only
  return (
    <>
      {/* rim lights: behind-left and behind-right, grazing the silhouette edges */}
      {/* slightly below + behind: the half-vector stays horizontal, so each light draws a
          vertical streak down the cylinder near its edge (camera looks down ~22deg) */}
      <directionalLight position={[-7, -3.9, -6.75]} intensity={6 * L} />
      <directionalLight position={[7, -3.9, -6.75]} intensity={6 * L} />
      {/* soft top light for the lid / rim */}
      <directionalLight position={[0, 10, 2]} intensity={1.2 * L} />
    </>
  );
};

const Rig: React.FC<{f: number; env: THREE.Texture}> = ({f, env}) => {
  const {camera, scene, gl} = useThree();
  // flat colour pipeline: no tone mapping, sRGB out, so 3D orange/off-white match the 2D hex values
  gl.toneMapping = THREE.NoToneMapping;
  gl.outputColorSpace = THREE.SRGBColorSpace;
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

// Lid profile (r, y): flat panel -> groove -> countersink -> chuck wall that runs
// straight up into the rim curl, so there is no gap between lid and rim.
export const lidProfile = () => {
  const L = CAN.lidY, R = CAN.rimY, rIn = CAN.rimR - CAN.rimTube * 0.6;
  const pts: [number, number][] = [
    [0.0, L], [0.69, L], [0.705, L - 0.008], [0.735, L - 0.008], [0.75, L],
    [0.80, L], [0.81, L - 0.012], [0.818, L - 0.012], [0.824, L + 0.005],
    [rIn - 0.002, R - 0.012], [rIn, R],
  ];
  return pts.map(([r, y]) => new THREE.Vector2(r, y));
};

const Can: React.FC<{f: number; label: THREE.Texture; env: THREE.Texture}> = ({f, label, env}) => {
  const geo = useMemo(
    () => ({
      tab: tabGeometry(),
      opening: openingGeometry(),
      lid: new THREE.LatheGeometry(lidProfile(), 192),
      neck: new THREE.LatheGeometry(
        [
          new THREE.Vector2(1.0, CAN.bodyTop - 0.001),
          new THREE.Vector2(0.99, CAN.bodyTop + 0.06),
          new THREE.Vector2(0.94, CAN.bodyTop + 0.16),
          new THREE.Vector2(0.89, CAN.rimY - 0.05),
          new THREE.Vector2(CAN.rimR, CAN.rimY),
        ],
        160,
      ),
      bottom: new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, 0.14),
          new THREE.Vector2(0.62, 0.05),
          new THREE.Vector2(0.84, 0.0),
          new THREE.Vector2(0.95, 0.04),
          new THREE.Vector2(1.0, CAN.bodyBottom + 0.001),
        ],
        160,
      ),
    }),
    [],
  );
  const brush = useMemo(() => {
    const concentric = makeBrush('v');
    concentric.repeat.set(1, 1);
    const straight = makeBrush('u');
    straight.repeat.set(2.2, 1);
    return {concentric, straight};
  }, []);
  const mats = useMemo(
    () => ({
      alu: new THREE.MeshStandardMaterial({
        color: '#d8d8d8', metalness: 1, roughness: 0.1,
        bumpMap: brush.concentric, bumpScale: 0.05, roughnessMap: brush.concentric,
      }),
      lid: new THREE.MeshStandardMaterial({
        color: '#d0d0d0', metalness: 1, roughness: 0.13, side: THREE.DoubleSide,
        bumpMap: brush.concentric, bumpScale: 0.07, roughnessMap: brush.concentric,
      }),
      rim: new THREE.MeshStandardMaterial({color: '#dadada', metalness: 1, roughness: 0.16}),
      tab: new THREE.MeshStandardMaterial({
        color: '#e2e2e2', metalness: 1, roughness: 0.09,
        bumpMap: brush.straight, bumpScale: 0.06, roughnessMap: brush.straight,
      }),
      // flat printed colour: mostly emissive so it matches the 2D hex; lights only add rims
      label: new THREE.MeshPhysicalMaterial({
        map: label, emissiveMap: label, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1,
        metalness: 0, roughness: 0.35,
        clearcoat: 1, clearcoatRoughness: 0.018, // lacquer: sharp white rim streaks
      }),
      opening: new THREE.MeshStandardMaterial({color: '#bdbdbd', metalness: 1, roughness: 0.35}),
    }),
    [label, brush],
  );
  const L = lightAt(f);
  for (const m of Object.values(mats)) {
    m.envMap = env;
    m.envMapRotation.set(0, envRotAt(f), 0); // material envMap ignores scene.environmentRotation
  }
  for (const m of [mats.alu, mats.lid, mats.opening, mats.tab, mats.rim]) m.envMapIntensity = L;
  // the tab keeps its real reflections through the snap; it only swaps to glow at the end
  if (f < S.collapse) mats.tab.envMapIntensity = 1 - tabGlowAt(f);
  mats.label.envMapIntensity = 0;
  // label colour is held at its flat value except at the 2D hand-off (black when unlit)
  mats.label.emissiveIntensity = f >= S.collapse ? L : 1;
  const tg = tabGlowAt(f);
  mats.tab.emissive.set(C.off);
  mats.tab.emissiveIntensity = tg;
  const rg = rimGlowAt(f);
  mats.rim.emissive.set(C.orange); // the orange tunnel ring lands on the rim
  mats.rim.emissiveIntensity = rg;
  // opening pushes in while the tab is up
  const opened = f >= S.snap + 2 && f < S.collapse;
  mats.opening.color.set(opened ? '#000000' : '#bdbdbd');
  mats.opening.metalness = opened ? 0 : 1;

  return (
    <group rotation={[0, canSpin(f), 0]}>
      <mesh material={mats.label} position={[0, (CAN.bodyBottom + CAN.bodyTop) / 2, 0]}>
        <cylinderGeometry args={[1, 1, CAN.bodyTop - CAN.bodyBottom, 192, 1, true]} />
      </mesh>
      <mesh geometry={geo.neck} material={mats.alu} />
      <mesh geometry={geo.bottom} material={mats.alu} />
      <mesh material={mats.rim} position={[0, CAN.rimY, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[CAN.rimR, CAN.rimTube, 32, 192]} />
      </mesh>
      <mesh geometry={geo.lid} material={mats.lid} />
      <mesh geometry={geo.opening} material={mats.opening} position={[0, CAN.lidY + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh material={mats.lid} position={[0, TAB_Y + 0.02, 0]}>
        <cylinderGeometry args={[0.05, 0.058, 0.04, 32]} />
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
  const heroEnv = useMemo(() => makeEnv(true), []);
  const k = f >= S.collapse ? Math.round(envBlendAt(f) * 24) / 24 : 1;
  const blended = useMemo(() => (k > 0 && k < 1 ? blendEnv(heroEnv, env, k) : null), [k, heroEnv, env]);
  useEffect(() => () => blended?.dispose(), [blended]);
  const envNow = f < S.collapse || k >= 1 ? env : k <= 0 ? heroEnv : blended!;
  const [label, setLabel] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => delayRender('can label'));
  useEffect(() => {
    fontReady.then(() => {
      setLabel(makeLabel());
      continueRender(handle);
    });
  }, [handle]);
  // Hold the render until the GL canvas has been created AND sized, otherwise the first
  // frame a render tab captures can be a mis-scaled buffer (seen as a torn double image).
  const [glHandle] = useState(() => delayRender('webgl canvas sized'));
  return (
    <ThreeCanvas
      width={width}
      height={height}
      flat
      gl={{antialias: true, alpha: true}}
      style={{position: 'absolute', inset: 0}}
      onCreated={(state) => {
        const {width: w, height: h} = state.size;
        state.gl.setSize(w, h, false);
        requestAnimationFrame(() => requestAnimationFrame(() => continueRender(glHandle)));
      }}
    >
      <Rig f={f} env={envNow} />
      <Lights f={f} />
      {label ? <Can f={f} label={label} env={envNow} /> : null}
    </ThreeCanvas>
  );
};
