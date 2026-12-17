import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import React, {useEffect, useMemo, useState} from 'react';
import {continueRender, delayRender, random, useCurrentFrame} from 'remotion';
import * as THREE from 'three';
import {FONT, fontReady} from '../font';
import {CAN, FOV, TAB_Y} from '../geo';
import {lidProfile, makeBrush, makeEnv, makeLabel, openingGeometry, tabGeometry} from '../three/Scene3D';
import {lerp} from '../timing';
import {CAN_PIVOT, canYAt, heroRotAt, isWetLight, poseAt, spinAt, tabLiftAt, tiltAt, UP, wetMixAt} from './motion';
import {V} from './timeline';

// Label areas kept clear of condensation so "GO AGAIN." and "BLOOD ORANGE ENERGY" read
// (label pixels; filled in when the label is painted).
type Rect = {x0: number; x1: number; y0: number; y1: number};
const CLEAR: Rect[] = [];
const textBands = (g: CanvasRenderingContext2D, cw: number, ch: number) => {
  const u = cw / 2048;
  g.font = `400px ${FONT}`;
  const m = g.measureText('LAP');
  const fs = (400 * ((88 / 360) * cw)) / m.width;
  const capH = (m.actualBoundingBoxAscent / 400) * fs;
  const midY = ch * 0.47;
  const goBase = midY - (capH * 1.75) / 2 - 50 * u;
  g.font = `${56 * u}px ${FONT}`;
  const goW = g.measureText('GO AGAIN.').width;
  g.font = `${58 * u}px ${FONT}`;
  const boW = g.measureText('BLOOD ORANGE ENERGY').width;
  const pad = 26 * u;
  CLEAR.length = 0;
  CLEAR.push({x0: cw / 2 - goW / 2 - pad, x1: cw / 2 + goW / 2 + pad, y0: goBase - 56 * u * 0.8 - pad, y1: goBase + pad});
  CLEAR.push({x0: cw / 2 - boW / 2 - pad, x1: cw / 2 + boW / 2 + pad, y0: ch - 70 * u - 58 * u * 0.8 - pad, y1: ch - 70 * u + pad});
};
const inClear = (x: number, y: number, r = 0) => CLEAR.some((c) => x > c.x0 - r && x < c.x1 + r && y > c.y0 - r && y < c.y1 + r);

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
  // hero sliders: on the front of the can in the hero shot, they run down and off the
  // bottom of the label before the push, so the loop frame is untouched
  const hero: [number, number, number, number][] = [[-0.5, 4.4, 0.07, 0], [0.42, 4.25, 0.06, 0.4], [-0.22, 3.9, 0.075, 0.9], [0.62, 4.5, 0.065, 0.2]];
  for (const [th, y, r, d] of hero) out.push({th: (th + Math.PI * 2) % (Math.PI * 2), y, r, el: 1.5, slide: {v: -1, t0: d}});
  return out;
})();

// slide position: drops creep, then run (gravity wins), never in time with the beat
// clock for the slide: runs through the close-up, and runs into frame 0 from the push
// (f - 960), so the loop point matches exactly. Sliders are hidden in the 2D/hero middle.
const slideClock = (f: number) => (f >= V.push ? f - V.end : f);
const slideY = (d: Drop, f: number) => {
  if (!d.slide) return d.y;
  if (d.slide.v < 0) {
    // hero slider: creeps, then runs; off the bottom of the label by the push
    const t = Math.max(0, (f - V.throughO) / 60 - d.slide.t0);
    return d.y - (0.1 * t + 0.2 * t * t);
  }
  const t = slideClock(f) / 60 + 1.2; // already moving at frame 0
  return d.y - d.slide.v * (0.06 * t + 0.08 * t * t);
};

// Fine mist + bead highlights painted into the label (cheap, and it reads as frosted)
const paintMist = (g: CanvasRenderingContext2D, cw: number, ch: number) => {
  textBands(g, cw, ch);
  const pxPerUnit = cw / (Math.PI * 2);
  for (let i = 0; i < 26000; i++) {
    const x = random(`mx${i}`) * cw;
    const y = random(`my${i}`) * ch;
    const r = lerp(1.2, 4.2, random(`mr${i}`) ** 2) * (cw / 4096);
    if (inClear(x, y, r)) continue;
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
    if (!d.slide || d.slide.v < 0) continue;
    const u = (((d.th / (Math.PI * 2)) + 0.5) % 1) * cw; // texture offset.x = 0.5
    const yTop = (CAN.bodyTop - slideY(d, V.push - V.end)) * pxPerUnit;
    const yBot = (CAN.bodyTop - slideY(d, V.covered)) * pxPerUnit;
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
  return DROPS.map((d) => {
    const {x, y} = dropPx(d, d.y, cv.width);
    const i = (Math.min(cv.height - 1, Math.max(0, Math.floor(y))) * cv.width + Math.floor(x)) * 4;
    return new THREE.Color(img[i] < 110 ? '#4a4a4a' : '#ffffff');
  });
};
const dropPx = (d: Drop, y: number, cw: number) => ({
  x: ((d.th / (Math.PI * 2) + 0.5) % 1) * cw,
  y: (CAN.bodyTop - y) * (cw / (Math.PI * 2)),
});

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
  const cw = (label.image as HTMLCanvasElement).width;
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(geo, mat, DROPS.length);
    printUnder(label).forEach((c, i) => im.setColorAt(i, c));
    return im;
  }, [geo, mat, label]);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sliderScale = f < V.covered ? 1 : f >= V.push ? 1 : 0;
  DROPS.forEach((d, i) => {
    const y = slideY(d, f);
    const px = dropPx(d, y, cw);
    const rPx = d.r * (cw / (Math.PI * 2));
    const heroSlider = d.slide !== undefined && d.slide.v < 0;
    const shown = y > CAN.bodyBottom + 0.05 && !inClear(px.x, px.y, rPx) && (d.slide ? (heroSlider ? f >= V.throughO && f < V.push : sliderScale > 0) : true);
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

const Can: React.FC<{f: number; label: THREE.Texture; env: THREE.Texture; rot: number; labelEnv: number}> = ({
  f, label, env, rot, labelEnv,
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
  const straight = useMemo(() => {
    const t = makeBrush('u');
    t.repeat.set(2.2, 1);
    return t;
  }, []);
  const mats = useMemo(
    () => ({
      alu: new THREE.MeshStandardMaterial({color: '#d8d8d8', metalness: 1, roughness: 0.1, bumpMap: brush, bumpScale: 0.05, roughnessMap: brush}),
      lid: new THREE.MeshStandardMaterial({color: '#d0d0d0', metalness: 1, roughness: 0.13, side: THREE.DoubleSide, bumpMap: brush, bumpScale: 0.07, roughnessMap: brush}),
      rim: new THREE.MeshStandardMaterial({color: '#dadada', metalness: 1, roughness: 0.16}),
      tab: new THREE.MeshStandardMaterial({color: '#e2e2e2', metalness: 1, roughness: 0.09, bumpMap: straight, bumpScale: 0.06, roughnessMap: straight}),
      label: new THREE.MeshPhysicalMaterial({
        map: label, emissiveMap: label, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1,
        metalness: 0, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.16,
      }),
      opening: new THREE.MeshStandardMaterial({color: '#bdbdbd', metalness: 1, roughness: 0.35}),
    }),
    [label, brush, straight],
  );
  for (const m of Object.values(mats)) {
    m.envMap = env;
    m.envMapRotation.set(0, rot, 0);
  }
  mats.label.envMapIntensity = labelEnv;
  const opened = f >= V.crack - 2 && f < V.throughO;
  mats.opening.color.set(opened ? '#000000' : '#bdbdbd');
  mats.opening.metalness = opened ? 0 : 1;
  const tilt = tiltAt(f);
  return (
    <group position={[0, canYAt(f) + CAN_PIVOT, 0]} rotation={[0, 0, tilt]}>
      <group position={[0, -CAN_PIVOT, 0]} rotation={[0, spinAt(f), 0]}>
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
        <group position={[0, TAB_Y, 0]} rotation={[tabLiftAt(f), 0, 0]}>
          <mesh geometry={geo.tab} material={mats.tab} rotation={[-Math.PI / 2, 0, 0]} />
        </group>
      </group>
    </group>
  );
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

// the light sweep over the wet label: slow, continuous; loops (frame 960 == frame 0)
const wetRot = (f: number) => -1.25 + 0.012 * (f >= V.push ? f - V.end : f);

export const Can3D: React.FC<{width: number; height: number}> = ({width, height}) => {
  const f = useCurrentFrame();
  const wetEnv = useMemo(() => makeWetEnv(), []);
  const heroEnv = useMemo(() => makeEnv(true), []);
  const k = Math.round(wetMixAt(f) * 24) / 24; // 1 = wet
  const blended = useMemo(() => (k > 0 && k < 1 ? blendEnv(heroEnv, wetEnv, k) : null), [k, heroEnv, wetEnv]);
  useEffect(() => () => blended?.dispose(), [blended]);
  const env = k >= 1 ? wetEnv : k <= 0 ? heroEnv : blended!;
  const [label, setLabel] = useState<THREE.Texture | null>(null);
  const [handle] = useState(() => delayRender('v3 label'));
  useEffect(() => {
    fontReady.then(() => {
      setLabel(makeLabel({w: 4096, bottom: 'BLOOD ORANGE ENERGY', bottomPx: 58, decorate: paintMist}));
      continueRender(handle);
    });
  }, [handle]);
  const [glHandle] = useState(() => delayRender('webgl canvas sized'));
  const w = wetMixAt(f);
  const rot = isWetLight(f) ? wetRot(f) : lerp(heroRotAt(f), wetRot(f), w);
  const H = 1 - w;
  return (
    <ThreeCanvas
      width={width}
      height={height}
      flat
      gl={{antialias: true, alpha: true}}
      style={{position: 'absolute', inset: 0}}
      onCreated={(state) => {
        const {width: cw, height: ch} = state.size;
        state.gl.setSize(cw, ch, false);
        requestAnimationFrame(() => requestAnimationFrame(() => continueRender(glHandle)));
      }}
    >
      <Rig f={f} />
      {/* wet close-up lights */}
      <directionalLight position={[6, 3, -2]} intensity={2.5 * w} />
      <directionalLight position={[-3, 6, 4]} intensity={0.6 * w} />
      {/* hero: rim lights pulled down so the can's edges don't blow out against the off-white LAP */}
      <directionalLight position={[-7, -3.9, -6.75]} intensity={2.6 * H} />
      <directionalLight position={[7, -3.9, -6.75]} intensity={2.6 * H} />
      <directionalLight position={[0, 10, 2]} intensity={1.0 * H} />
      <directionalLight position={[Math.sin(heroRotAt(f) * 2 - 1.6) * 8, 6, Math.cos(heroRotAt(f) * 2 - 1.6) * 8]} intensity={1.1 * H} />
      {label ? <Can f={f} label={label} env={env} rot={rot} labelEnv={0.6 * w} /> : null}
    </ThreeCanvas>
  );
};
