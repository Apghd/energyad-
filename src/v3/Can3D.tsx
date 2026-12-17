import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import React, {useEffect, useMemo, useState} from 'react';
import {continueRender, delayRender, random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {fontReady} from '../font';
import {CAN, FOV, TAB, TAB_Y} from '../geo';
import {
  HERO, lidProfile, makeBrush, makeEnv, makeLabel, openingGeometry, tabGeometry,
} from '../three/Scene3D';
import {C, lerp, out, ramp} from '../timing';
import {V} from './timeline';

// ------------------------------------------------------------------ condensation
// Seeded droplet field over the label. Sizes follow a rough power law: lots of small
// beads, some medium, a few big lenses. The finest mist is painted into the label itself.
type Drop = {th: number; y: number; r: number; el: number; slide?: {v: number; t0: number}};
const DROPS: Drop[] = (() => {
  const out: Drop[] = [];
  const cell = 0.05;
  const grid = new Map<string, Drop[]>();
  const key = (th: number, y: number) => `${Math.floor(th / cell)},${Math.floor(y / cell)}`;
  for (let i = 0; out.length < 2600 && i < 40000; i++) {
    const u = random(`du${i}`);
    const r = u < 0.72 ? lerp(0.008, 0.02, random(`dr${i}`)) : u < 0.95 ? lerp(0.02, 0.045, random(`dr${i}`)) : lerp(0.05, 0.085, random(`dr${i}`));
    const th = random(`dt${i}`) * Math.PI * 2;
    const y = lerp(CAN.bodyBottom + 0.12, CAN.bodyTop - 0.06, random(`dy${i}`));
    let ok = true;
    for (let a = -2; a <= 2 && ok; a++)
      for (let b = -2; b <= 2 && ok; b++)
        for (const d of grid.get(`${Math.floor(th / cell) + a},${Math.floor(y / cell) + b}`) ?? [])
          if (Math.hypot(d.th - th, d.y - y) < (d.r + r) * 1.15) ok = false;
    if (!ok) continue;
    const d: Drop = {th, y, r, el: 1 + random(`de${i}`) * 0.25};
    out.push(d);
    const k = key(th, y);
    grid.set(k, [...(grid.get(k) ?? []), d]);
  }
  // a few big drops that slide (in view of the close-up), each leaving a wet trail
  const sliders: [number, number, number, number][] = [
    [-0.42, 3.45, 0.075, 0.55], [-0.1, 3.7, 0.06, 0.4], [0.18, 3.3, 0.08, 0.7], [-0.62, 3.0, 0.065, 0.45], [0.38, 3.9, 0.07, 0.5],
  ];
  for (const [th, y, r, v] of sliders) out.push({th: (th + Math.PI * 2) % (Math.PI * 2), y, r, el: 1.55, slide: {v, t0: 0}});
  return out;
})();

// slide position: drops creep, then run (gravity wins), never in time with the beat
const slideY = (d: Drop, f: number) => {
  if (!d.slide) return d.y;
  const t = Math.max(0, f / 60 - d.slide.t0);
  return d.y - d.slide.v * (0.12 * t + 0.55 * t * t);
};

// Fine mist + bead highlights painted into the label (cheap, and it reads as frosted)
const paintMist = (g: CanvasRenderingContext2D, cw: number, ch: number) => {
  const pxPerUnit = cw / (Math.PI * 2);
  for (let i = 0; i < 26000; i++) {
    const x = random(`mx${i}`) * cw;
    const y = random(`my${i}`) * ch;
    const r = lerp(1.2, 4.2, random(`mr${i}`) ** 2) * (cw / 4096);
    // multiply: darkens orange, leaves black black; screen: speck lifts both a little
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#d8c2b8';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'screen';
    g.fillStyle = '#6b5a50';
    g.beginPath();
    g.arc(x - r * 0.3, y + r * 0.35, r * 0.35, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  // wiped trails above the sliding drops (clear wet streak: no mist)
  for (const d of DROPS) {
    if (!d.slide) continue;
    const u = (((d.th / (Math.PI * 2)) + 0.5) % 1) * cw; // texture offset.x = 0.5
    const yTop = (CAN.bodyTop - (d.y + 0.25)) * pxPerUnit;
    const yBot = (CAN.bodyTop - slideY(d, 16 * 60)) * pxPerUnit;
    const w = d.r * pxPerUnit * 1.3;
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#f0e2dc';
    g.fillRect(u - w / 2, yTop, w, yBot - yTop);
    g.globalCompositeOperation = 'source-over';
    // beads left behind in the trail
    for (let k = 0; k < 10; k++) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      const by = lerp(yTop, yBot, random(`bt${d.th}${k}`));
      g.beginPath();
      g.arc(u + (random(`bx${d.th}${k}`) - 0.5) * w * 0.5, by, w * 0.12, 0, Math.PI * 2);
      g.fill();
    }
  }
};

// droplet shading: dark top, bright caustic at the bottom (graphic, not photoreal)
const makeDropTex = () => {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#8f2700');
  gr.addColorStop(0.45, '#c93d02');
  gr.addColorStop(0.62, '#ff5a0a');
  gr.addColorStop(0.82, '#ffb070');
  gr.addColorStop(1, '#ffe6cf');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// one hot strip on black: the light that sweeps over the wet label in the close-up
const makeWetEnv = () => {
  const w = 1024, h = 512;
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const lat = (y / h - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2 - Math.PI;
      const d = Math.abs(lon);
      const strip = d < 0.06 && lat > -0.5 && lat < 1.3 ? 9 * (1 - d / 0.06) ** 0.5 : 0;
      const d2 = Math.abs(lon - 2.3);
      const strip2 = d2 < 0.03 && lat > -0.3 && lat < 1.0 ? 3 : 0;
      const v = strip + strip2 + (lat > 1.0 ? 0.08 : 0.006);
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

// ------------------------------------------------------------------ shots
type Shot = 'wet' | 'crown' | 'hero';
export const shotAt = (f: number): Shot => (f < V.throughO ? 'wet' : f < V.land ? 'crown' : 'hero');

type Pose = {pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3};
const UP = new THREE.Vector3(0, 1, 0);

const wetPose = (f: number): Pose => {
  // slow continuous orbit + drift up the can: never frozen
  const a = -0.3 + 0.0022 * f;
  const R = 3.25;
  const y = 2.75 + 0.002 * f;
  const pos = new THREE.Vector3(Math.sin(a) * R, y, Math.cos(a) * R);
  const tangent = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const target = new THREE.Vector3(0, y - 0.1, 0).addScaledVector(tangent, 0.62);
  return {pos, target, up: UP.clone()};
};

const CROWN_CAM = {pos: new THREE.Vector3(0.3, 2.0, 8.6), target: new THREE.Vector3(0, 1.85, 0)};
const crownPose = (f: number): Pose => {
  const t = (f - V.punch) / 60;
  // slow push-in while the can rises
  const pos = CROWN_CAM.pos.clone().multiplyScalar(1 - 0.04 * t);
  return {pos, target: CROWN_CAM.target.clone(), up: UP.clone()};
};

const heroPose = (f: number): Pose => {
  // text hold: slow push-in (the camera never fully freezes, except the landing itself)
  const t = Math.max(0, f - V.land - 6) / 60;
  const off = HERO.pos.clone().sub(HERO.target).multiplyScalar(1 - 0.012 * t);
  return {pos: HERO.target.clone().add(off), target: HERO.target.clone(), up: UP.clone()};
};

const poseAt = (f: number) => (shotAt(f) === 'wet' ? wetPose(f) : shotAt(f) === 'crown' ? crownPose(f) : heroPose(f));

// can height offset: below the liquid, punching up through the crown, landing on V.land
const canYAt = (f: number) => {
  if (shotAt(f) !== 'crown') return 0;
  return lerp(-4.2, -0.9, ramp(f, V.punch, V.punch + 30, 0, 1, out)) + 0.9 * ramp(f, V.punch + 30, V.land, 0, 1, out);
};

// ------------------------------------------------------------------ liquid (crown shot)
const LIQ_Y = 0;
const crownGeometry = (f: number) => {
  const t = Math.max(0, (f - V.punch) / 60);
  const grow = 1 - Math.exp(-t * 5);
  const NU = 180, NV = 22;
  const spikes = 15;
  const pos: number[] = [];
  const idx: number[] = [];
  const hAt = (u: number) => {
    const ph = u * spikes;
    const k = Math.floor(ph);
    const fr = ph - k - 0.5;
    const tall = 0.55 + 0.6 * random(`sp${k % spikes}`);
    const bump = Math.exp(-(fr * fr) / 0.045);
    return (0.55 + tall * bump) * 1.45 * grow;
  };
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const a = u * Math.PI * 2;
      const H = hAt(u);
      const r = 1.06 + (0.55 * v ** 1.4 + 0.55 * v ** 3.2) * (0.6 + 0.4 * grow);
      const y = LIQ_Y - 0.25 + (H + 0.2) * Math.sin((v * Math.PI) / 2);
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
  }
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const p = j * (NU + 1) + i;
      idx.push(p, p + NU + 1, p + 1, p + 1, p + NU + 1, p + NU + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return {g, hAt, spikes};
};

const rippleGeometry = () => new THREE.PlaneGeometry(60, 60, 360, 360).rotateX(-Math.PI / 2);
const rippleAt = (g: THREE.BufferGeometry, f: number) => {
  const t = Math.max(0, (f - V.punch) / 60);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const rho = Math.hypot(x, z);
    const d = rho - 1.6 - t * 3.2;
    const y = rho < 1.0 ? -0.3 : 0.16 * Math.exp(-(d * d) / 1.2) * Math.cos(d * 3.2) + 0.05 * Math.sin(rho * 2.4 - t * 7) * Math.exp(-rho / 6);
    p.setY(i, y);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
};

// ice chunks and flung droplets: ballistic, they ease through the beat
type Chunk = {p: THREE.Vector3; v: THREE.Vector3; s: number; rot: THREE.Euler; w: THREE.Vector3};
const ICE: Chunk[] = Array.from({length: 7}, (_, i) => {
  const a = (i / 7) * Math.PI * 2 + random(`ia${i}`) * 0.5;
  const sp = 1.2 + random(`is${i}`) * 1.4;
  return {
    p: new THREE.Vector3(Math.sin(a) * 1.3, 0.4, Math.cos(a) * 1.3),
    v: new THREE.Vector3(Math.sin(a) * sp, 4.2 + random(`iv${i}`) * 2.6, Math.cos(a) * sp),
    s: 0.45 + random(`iz${i}`) * 0.35,
    rot: new THREE.Euler(random(`r1${i}`) * 6, random(`r2${i}`) * 6, random(`r3${i}`) * 6),
    w: new THREE.Vector3(random(`w1${i}`) * 3, random(`w2${i}`) * 3, random(`w3${i}`) * 3),
  };
});
const FLUNG = Array.from({length: 26}, (_, i) => {
  const a = random(`fa${i}`) * Math.PI * 2;
  const sp = 1.5 + random(`fs${i}`) * 2.5;
  return {
    a, r: 0.03 + random(`fr${i}`) ** 3 * 0.13,
    v: new THREE.Vector3(Math.sin(a) * sp, 3.5 + random(`fv${i}`) * 4, Math.cos(a) * sp),
  };
});
const HL_DIR = new THREE.Vector3(-0.35, 0.45, 0.82).normalize();
const ballistic = (p0: THREE.Vector3, v: THREE.Vector3, t: number) =>
  new THREE.Vector3(p0.x + v.x * t, p0.y + v.y * t - 4.9 * t * t, p0.z + v.z * t);

// ------------------------------------------------------------------ scene
const Rig: React.FC<{f: number}> = ({f}) => {
  const {camera, gl} = useThree();
  gl.toneMapping = THREE.NoToneMapping;
  gl.outputColorSpace = THREE.SRGBColorSpace;
  const p = poseAt(f);
  const cam = camera as THREE.PerspectiveCamera;
  cam.fov = FOV;
  cam.near = 0.01;
  cam.far = 200;
  cam.position.copy(p.pos);
  cam.up.copy(p.up);
  cam.lookAt(p.target);
  cam.updateProjectionMatrix();
  return null;
};

// colour of the print under each droplet (a lens shows what is behind it)
const printUnder = (label: THREE.Texture) => {
  const cv = label.image as HTMLCanvasElement;
  const g = cv.getContext('2d')!;
  const img = g.getImageData(0, 0, cv.width, cv.height).data;
  const pxPerUnit = cv.width / (Math.PI * 2);
  return DROPS.map((d) => {
    const x = Math.floor(((d.th / (Math.PI * 2) + 0.5) % 1) * cv.width);
    const y = Math.min(cv.height - 1, Math.max(0, Math.floor((CAN.bodyTop - d.y) * pxPerUnit)));
    const i = (y * cv.width + x) * 4;
    const dark = img[i] < 110;
    return new THREE.Color(dark ? '#4a4a4a' : '#ffffff');
  });
};

const Droplets: React.FC<{f: number; env: THREE.Texture; rot: number; label: THREE.Texture}> = ({f, env, rot, label}) => {
  const geo = useMemo(() => new THREE.SphereGeometry(1, 20, 14), []);
  const tex = useMemo(() => makeDropTex(), []);
  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: '#000000', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1,
      metalness: 0, roughness: 0.02, ior: 1.33, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.0,
    }),
    [tex],
  );
  // instance colour tints the emissive (droplets over black print read dark)
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif',
    );
  };
  mat.envMap = env;
  mat.envMapIntensity = 1.6;
  mat.envMapRotation.set(0, rot, 0);
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(geo, mat, DROPS.length);
    printUnder(label).forEach((c, i) => im.setColorAt(i, c));
    return im;
  }, [geo, mat, label]);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  DROPS.forEach((d, i) => {
    const y = slideY(d, f);
    const shown = y > CAN.bodyBottom + 0.05;
    q.setFromAxisAngle(UP, d.th);
    m.compose(
      new THREE.Vector3(Math.sin(d.th) * 1.0, y, Math.cos(d.th) * 1.0),
      q,
      shown ? new THREE.Vector3(d.r, d.r * d.el, d.r * 0.42) : new THREE.Vector3(0, 0, 0),
    );
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} />;
};

const Can: React.FC<{f: number; label: THREE.Texture; env: THREE.Texture; spin: number; rot: number; labelEnv: number}> = ({
  f, label, env, spin, rot, labelEnv,
}) => {
  const geo = useMemo(
    () => ({
      tab: tabGeometry(),
      opening: openingGeometry(),
      lid: new THREE.LatheGeometry(lidProfile(), 192),
      neck: new THREE.LatheGeometry(
        [[1.0, CAN.bodyTop - 0.001], [0.99, CAN.bodyTop + 0.06], [0.94, CAN.bodyTop + 0.16], [0.89, CAN.rimY - 0.05], [CAN.rimR, CAN.rimY]].map(
          ([x, y]) => new THREE.Vector2(x, y),
        ),
        160,
      ),
      bottom: new THREE.LatheGeometry(
        [[0, 0.14], [0.62, 0.05], [0.84, 0], [0.95, 0.04], [1, CAN.bodyBottom + 0.001]].map(([x, y]) => new THREE.Vector2(x, y)),
        160,
      ),
    }),
    [],
  );
  const brush = useMemo(() => makeBrush('v'), []);
  const mats = useMemo(
    () => ({
      alu: new THREE.MeshStandardMaterial({color: '#d8d8d8', metalness: 1, roughness: 0.1, bumpMap: brush, bumpScale: 0.05, roughnessMap: brush}),
      lid: new THREE.MeshStandardMaterial({color: '#d0d0d0', metalness: 1, roughness: 0.13, side: THREE.DoubleSide, bumpMap: brush, bumpScale: 0.07, roughnessMap: brush}),
      rim: new THREE.MeshStandardMaterial({color: '#dadada', metalness: 1, roughness: 0.16}),
      tab: new THREE.MeshStandardMaterial({color: '#e2e2e2', metalness: 1, roughness: 0.09}),
      label: new THREE.MeshPhysicalMaterial({
        map: label, emissiveMap: label, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1,
        metalness: 0, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.16,
      }),
      opening: new THREE.MeshStandardMaterial({color: '#bdbdbd', metalness: 1, roughness: 0.35}),
    }),
    [label, brush],
  );
  for (const m of Object.values(mats)) {
    m.envMap = env;
    m.envMapRotation.set(0, rot, 0);
  }
  mats.label.envMapIntensity = labelEnv;
  return (
    <group rotation={[0, spin, 0]}>
      <mesh material={mats.label} position={[0, (CAN.bodyBottom + CAN.bodyTop) / 2, 0]}>
        <cylinderGeometry args={[1, 1, CAN.bodyTop - CAN.bodyBottom, 256, 1, true]} />
      </mesh>
      <Droplets f={f} env={env} rot={rot} label={label} />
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
      <group position={[0, TAB_Y, 0]}>
        <mesh geometry={geo.tab} material={mats.tab} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
};

// glossy graphic liquid: flat orange body, hard white highlights from the strip env
const useLiquidMat = (env: THREE.Texture) => {
  const m = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: C.orange, emissive: C.orange, emissiveIntensity: 0.5, metalness: 0, roughness: 0.05,
      clearcoat: 1, clearcoatRoughness: 0.0, side: THREE.DoubleSide,
    }),
    [],
  );
  m.envMap = env;
  m.envMapIntensity = 1.3;
  return m;
};

const CrownSet: React.FC<{f: number; env: THREE.Texture}> = ({f, env}) => {
  const liq = useLiquidMat(env);
  // airborne drops: same liquid, less env (no striped "fruit" look), hard key-light dot
  const drop = useMemo(() => liq.clone(), [liq]);
  drop.envMap = env;
  drop.envMapIntensity = 0;
  const fleck = useMemo(() => new THREE.MeshBasicMaterial({color: C.off}), []);
  const ripple = useMemo(() => rippleGeometry(), []);
  rippleAt(ripple, f);
  const crown = useMemo(() => crownGeometry(f), [f]);
  useEffect(() => () => crown.g.dispose(), [crown]);
  const ice = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: '#ffffff', metalness: 0, roughness: 0.06, transmission: 1, thickness: 0.6, ior: 1.31,
      emissive: C.off, emissiveIntensity: 0.06, clearcoat: 1, clearcoatRoughness: 0.02,
    }),
    [],
  );
  ice.envMap = env;
  ice.envMapIntensity = 2.2;
  const box = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 4, 0.16), []);
  const t = Math.max(0, (f - V.punch) / 60);
  // crown tip beads
  const tips = Array.from({length: crown.spikes}, (_, k) => {
    const u = (k + 0.5) / crown.spikes;
    const a = u * Math.PI * 2;
    const H = crown.hAt(u);
    const r = 1.06 + 1.1 * (0.6 + 0.4 * (1 - Math.exp(-t * 5)));
    const lift = 0.12 + 0.5 * random(`tl${k}`) * Math.min(1, t * 2);
    return {p: [Math.sin(a) * (r + 0.05), H + lift, Math.cos(a) * (r + 0.05)] as const, s: 0.07 + 0.06 * random(`ts${k}`)};
  });
  return (
    <group>
      <mesh geometry={ripple} material={liq} position={[0, LIQ_Y, 0]} />
      <mesh geometry={crown.g} material={liq} />
      {tips.map((tp, i) => (
        <mesh key={i} material={drop} position={tp.p as unknown as THREE.Vector3Tuple} scale={[tp.s, tp.s * 1.25, tp.s]}>
          <sphereGeometry args={[1, 32, 24]} />
        </mesh>
      ))}
      {FLUNG.map((d, i) => {
        const p = ballistic(new THREE.Vector3(Math.sin(d.a) * 1.6, 1.0, Math.cos(d.a) * 1.6), d.v, t * 0.8);
        if (p.y < -0.2) return null;
        // stretched along its flight path
        const vel = new THREE.Vector3(d.v.x, d.v.y - 9.8 * t * 0.8, d.v.z).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(UP, vel);
        // hard graphic highlight: off-white fleck toward the key light / camera
        const hp = p.clone().addScaledVector(HL_DIR, d.r * 0.78);
        return (
          <group key={i}>
            <mesh material={drop} position={p} quaternion={q} scale={[d.r, d.r * 1.25, d.r]}>
              <sphereGeometry args={[1, 32, 24]} />
            </mesh>
            <mesh material={fleck} position={hp} scale={[d.r * 0.26, d.r * 0.2, d.r * 0.05]} rotation={[0, 0, 0.6]}>
              <sphereGeometry args={[1, 16, 12]} />
            </mesh>
          </group>
        );
      })}
      {ICE.map((c, i) => {
        const p = ballistic(c.p, c.v, t * 0.62);
        const r = c.rot.clone();
        r.x += c.w.x * t;
        r.y += c.w.y * t;
        r.z += c.w.z * t;
        return <mesh key={i} geometry={box} material={ice} position={p} rotation={r} scale={c.s} />;
      })}
    </group>
  );
};

export const Can3D: React.FC<{width: number; height: number}> = ({width, height}) => {
  const f = useCurrentFrame();
  const shot = shotAt(f);
  const wetEnv = useMemo(() => makeWetEnv(), []);
  const heroEnv = useMemo(() => makeEnv(true), []);
  const env = shot === 'wet' ? wetEnv : heroEnv;
  const [label, setLabel] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => delayRender('v3 label'));
  useEffect(() => {
    fontReady.then(() => {
      setLabel(makeLabel({w: 4096, bottom: 'BLOOD ORANGE ENERGY', bottomPx: 58, decorate: paintMist}));
      continueRender(handle);
    });
  }, [handle]);
  const [glHandle] = useState(() => delayRender('webgl canvas sized'));
  // the light sweep: slow, continuous
  const rot = shot === 'wet' ? -1.25 + 0.012 * f : 0.55;
  const spin = shot === 'hero' ? 0 : shot === 'crown' ? -0.35 * (1 - ramp(f, V.punch, V.land, 0, 1, out)) : 0;
  const L = shot === 'wet' ? 0.5 : 1;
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
      <Rig f={f} />
      {shot === 'wet' ? (
        <>
          <directionalLight position={[6, 3, -2]} intensity={2.5} />
          <directionalLight position={[-3, 6, 4]} intensity={0.6} />
        </>
      ) : (
        <>
          <directionalLight position={[-7, -3.9, -6.75]} intensity={6 * L} />
          <directionalLight position={[7, -3.9, -6.75]} intensity={6 * L} />
          <directionalLight position={[0, 10, 2]} intensity={1.2 * L} />
          <directionalLight position={[-4, 6, 7]} intensity={1.4} />
        </>
      )}
      {label ? (
        <group position={[0, canYAt(f), 0]}>
          <Can f={f} label={label} env={env} spin={spin} rot={rot} labelEnv={shot === 'wet' ? 0.6 : 0} />
        </group>
      ) : null}
      {shot === 'crown' && <CrownSet f={f} env={heroEnv} />}
    </ThreeCanvas>
  );
};

export {TAB};
