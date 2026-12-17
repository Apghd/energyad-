import React from 'react';
import {random, useCurrentFrame} from 'remotion';
import {FONT} from './font';
import {DIAL_R, FOCAL, RIM_PX, RIM_STROKE, RING_OUT_EFF, SNAP_DIST, TAB} from './geo';
import {C, lerp, out, ramp, S, snap, whip} from './timing';

// The one circle, in 2D: ring-pull hole -> stopwatch -> speedometer -> tunnel.
// Lives from the 3D hand-off at beat 5 (f150) to the collapse into the rim at beat 22 (f660).

const K = FOCAL / SNAP_DIST; // px per tab unit at the hand-off
const BEZEL_IN = DIAL_R;
const BEZEL_OUT = DIAL_R + 26;
const MID_R = (BEZEL_IN + BEZEL_OUT) / 2;
const BEZEL_W = BEZEL_OUT - BEZEL_IN;
const TICKS = 60;
const GREY = '#3a3a3a';
const b6 = S.swapTo2D + 30; // beat 6

const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r] as const;
};

// convex hull of two circles (ring + tab nose), as an SVG path, plus the hole
const tabPath = (ringOut: number, noseDist: number, noseR: number, hole: number) => {
  const n = 120;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * ringOut, Math.sin(a) * ringOut]);
    pts.push([Math.cos(a) * noseR, noseDist + Math.sin(a) * noseR]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of pts) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (const q of [...pts].reverse()) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  const h = lo.slice(0, -1).concat(up.slice(0, -1));
  const outer = 'M' + h.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L') + 'Z';
  const inner = `M${hole},0A${hole},${hole} 0 1,0 ${-hole},0A${hole},${hole} 0 1,0 ${hole},0Z`;
  return outer + inner;
};

// ---- needle / hand angle (deg, 0 = up, clockwise)
const SPEED_STEPS: [number, number][] = [
  [S.speedo + 30, 45],
  [S.speedo + 60, 90],
  [S.speedo + 90, 130],
  [S.speedo + 120, 170],
  [S.limit, 200],
];
const speedToDeg = (v: number) => -135 + (v / 200) * 270;

const handDeg = (f: number) => {
  let a = 0;
  for (let t = S.swapTo2D + 15; t < S.speedo; t += 15) a += 30 * ramp(f, t, t + 5, 0, 1, out);
  return a;
};
export const speedAt = (f: number) => {
  let v = 0;
  for (const [t, val] of SPEED_STEPS) {
    // each step snaps in over 7 frames and LANDS on its beat
    if (f >= t - 7) v = lerp(v, val, ramp(f, t - 7, t, 0, 1, out));
  }
  return v;
};
const needleDeg = (f: number) => {
  if (f < S.speedo) return handDeg(f);
  const toZero = lerp(handDeg(S.speedo), -135, ramp(f, S.speedo, S.speedo + 16, 0, 1, snap));
  if (f < S.speedo + 30) return toZero;
  let d = speedToDeg(speedAt(f));
  if (f >= S.limit) {
    // slam into the pin: overshoot + chatter
    d += Math.sin(ramp(f, S.limit, S.limit + 6, 0, 1, out) * Math.PI) * 6;
    d += (random(`n${f}`) - 0.5) * 2.2 * (f < S.dive ? 1 : 0);
  }
  return d;
};

// ---- tunnel travel (ring0 = the dial at z=1)
const SP = 0.4;
const near = 0.06;
const travelAt = (f: number) => {
  if (f < S.dive) return 0;
  const dive = ramp(f, S.dive, S.dive + 30, 0, 1.0, whip);
  if (f < S.dive + 30) return dive * (1 - near * 0.5);
  // no constant drift: the tunnel surges forward on every 8th note (15f), double on GO
  let t = 1;
  for (let s8 = S.dive + 30; s8 < S.collapse; s8 += 15) {
    const amt = s8 >= S.words[3] ? 2.4 : 1.15;
    t += SP * amt * ramp(f, s8, s8 + 9, 0, 1, out);
  }
  return t;
};

const ringScreen = (f: number, k: number) => {
  const z = 1 + k * SP - travelAt(f);
  return z;
};

export const Circle2D: React.FC = () => {
  const f = useCurrentFrame();
  if (f < S.swapTo2D || f >= S.collapse) return null;

  // --- hand-off morph: thick ring-pull silhouette retracts into a thin bezel
  const m = ramp(f, S.swapTo2D, S.swapTo2D + 16, 0, 1, snap);
  // start values calibrated to the measured 3D silhouette at frame 149 (rounded bevel
  // makes the rendered hole 314.5px / outer 553.5px vs the nominal 330 / 560)
  const HOLE_CAL = 314.5 / 329.5;
  const OUT_CAL = 553.5 / 560.5;
  const ringOut = lerp(RING_OUT_EFF * K * OUT_CAL, BEZEL_OUT, m);
  const noseDist = lerp((TAB.holeY - TAB.noseY) * K * OUT_CAL, 0, m);
  const noseR = lerp((TAB.noseR + TAB.bevel) * K * OUT_CAL, BEZEL_OUT, m);
  const holeNow = lerp(BEZEL_IN * HOLE_CAL, BEZEL_IN, m);

  const isSpeedo = f >= S.speedo;
  const tm = ramp(f, S.speedo, S.speedo + 18, 0, 1, snap); // tick re-layout
  const ticksShown = Math.floor(ramp(f, S.swapTo2D + 4, S.swapTo2D + 26, 0, TICKS, (x) => x));

  // crown: pops on beat 6, retracts on beat 8
  const crown = ramp(f, b6, b6 + 6, 0, 1, out) * (1 - ramp(f, S.speedo, S.speedo + 10, 0, 1, snap));
  const press = f >= b6 ? Math.max(0, 1 - ((f - b6) % 30) / 6) * (f < S.speedo ? 1 : 0) : 0;

  // dive
  const travel = travelAt(f);
  const z0 = 1 - travel;
  const s0 = 1 / Math.max(z0, near);
  const iris = ramp(f, S.dive, S.dive + 12, 0, 1, out); // dial face opens
  const needleLen = 1 - ramp(f, S.dive, S.dive + 8, 0, 1, snap);
  const limitHit = f >= S.limit;
  const ringColor = limitHit ? C.orange : C.off;

  // collapse
  const col = ramp(f, S.collapse - 15, S.collapse - 1, 0, 1, (x) => x * x * x);

  // giant type in the dial plane
  let giant = '';
  if (f < S.speedo) {
    const secs = (f - S.swapTo2D) / 60;
    giant = secs.toFixed(2).padStart(5, '0');
  }
  // speedo: dial whips right on the limit hit so MAX reads whole on the left; recentres on the dive
  // the needle slams the pin on beat 13 and knocks the whole dial right: hard whip,
  // small overshoot, short decaying shake. Recentres on the dive.
  const hit = ramp(f, S.limit, S.limit + 5, 0, 1, out);
  const over = Math.sin(ramp(f, S.limit + 4, S.limit + 11, 0, 1, out) * Math.PI) * 34;
  const shakeK = f >= S.limit + 4 && f < S.limit + 16 ? (1 - (f - S.limit - 4) / 12) * 14 : 0;
  const back = 1 - ramp(f, S.dive, S.dive + 16, 0, 1, snap);
  const dialX = (520 * hit + over + (random(`dx${f}`) - 0.5) * shakeK) * back;
  const dialY = (random(`dy${f}`) - 0.5) * shakeK * back;
  const maxPunch = 1.12 - 0.12 * ramp(f, S.limit + 2, S.limit + 8, 0, 1, out);

  // tunnel rings
  const rings: {r: number; w: number; c: string; k: number}[] = [];
  if (f >= S.dive) {
    const farVis = lerp(1, 34, ramp(f, S.dive, S.dive + 24, 0, 1, out));
    const kMin = Math.max(1, Math.ceil((travel + near - 1) / SP));
    const goBeat = f >= S.words[3] && col === 0; // GO: rings drop to grey so the orange word owns it
    for (let k = kMin; k < kMin + 90; k++) {
      const z = ringScreen(f, k);
      if (z <= near || z > farVis) continue;
      const r = MID_R / z;
      const w = BEZEL_W / z;
      // rings are only ever orange or dark grey, never off-white, so the words stay readable
      const c = col > 0 ? C.orange : goBeat ? GREY : k % 3 === 0 ? C.orange : GREY;
      rings.push({r: lerp(r, RIM_PX, col), w: lerp(w, RIM_STROKE, col), c, k});
    }
  }
  // far rings first, so nearer rings overlap them
  rings.sort((a, b) => b.k - a.k);

  const showDial = z0 > near;

  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', inset: 0}}>
      {/* the whole tunnel hangs off the dial, so it opens wherever the dial is mid-recentre */}
      <g transform={`translate(${960 + dialX} ${540 + dialY})`}>
        {rings.map((r) => (
          <circle key={r.k} r={r.r} fill="none" stroke={r.c} strokeWidth={Math.min(r.w, 2 * r.r)} />
        ))}
        {showDial && (
          <g transform={`scale(${s0})`}>
            {/* MAX: huge, M cropped by the left edge, X clear of the dial; flies off with the dive */}
            <g>
            {/* giant cropped type behind the dial face */}
            <text
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fill={C.off}
              style={{fontFamily: FONT, fontSize: 900, letterSpacing: '-0.02em'}}
            >
              {f >= S.swapTo2D + 16 ? giant : ''}
            </text>
            {/* face (opens like an iris on the dive) */}
            <path
              d={tabPath(BEZEL_IN + 0.5, 0, 0, Math.max(0.01, iris * BEZEL_IN))}
              fill={C.black}
              fillRule="evenodd"
            />
            {/* bezel / ring-pull silhouette */}
            <path d={tabPath(ringOut, noseDist, noseR, holeNow)} fill={ringColor} fillRule="evenodd" />
            {/* crown */}
            {crown > 0.001 && (
              <g transform={`translate(0 ${-BEZEL_OUT + 4 + press * 10}) scale(1 ${crown})`}>
                <rect x={-26} y={-70} width={52} height={74} fill={C.off} />
                <rect x={-78} y={-118} width={156} height={50} fill={C.off} />
              </g>
            )}
            {/* ticks */}
            {Array.from({length: TICKS + 1}, (_, i) => {
              if (i === TICKS && !isSpeedo) return null;
              if (i >= ticksShown && i < TICKS) return null;
              if (i === TICKS && tm < 1) return null;
              const swDeg = i * 6;
              const spDeg = -135 + (i * 270) / TICKS;
              const deg = lerp(swDeg, spDeg, tm);
              const major = tm < 0.5 ? i % 5 === 0 : i % 6 === 0;
              const red = isSpeedo && tm >= 1 && i >= 48;
              const r1 = BEZEL_IN - 14;
              const r0 = r1 - (major ? 46 : 20);
              const [x0, y0] = polar(deg, r0);
              const [x1, y1] = polar(deg, r1);
              return (
                <line
                  key={i}
                  x1={x0}
                  y1={y0}
                  x2={x1}
                  y2={y1}
                  stroke={red && f >= S.speedo + 30 ? C.orange : C.off}
                  strokeWidth={major ? 9 : 4}
                />
              );
            })}
            {/* speed labels */}
            {isSpeedo &&
              f >= S.speedo + 18 &&
              Array.from({length: 11}, (_, j) => {
                const deg = -135 + j * 27;
                const [x, y] = polar(deg, BEZEL_OUT + 44); // outside the bezel: needle never reaches
                return (
                  <text
                    key={j}
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={j >= 8 && f >= S.speedo + 30 ? C.orange : C.off}
                    style={{fontFamily: FONT, fontSize: 44}}
                  >
                    {j * 20}
                  </text>
                );
              })}
            {/* hand / needle */}
            {needleLen > 0.001 && (
              <g transform={`rotate(${needleDeg(f)})`}>
                <rect x={-6} y={-(BEZEL_IN - 30) * needleLen} width={12} height={(BEZEL_IN - 30) * needleLen + 60 * needleLen} fill={C.orange} />
                <circle r={24 * needleLen} fill={C.orange} />
                <circle r={7 * needleLen} fill={C.black} />
              </g>
            )}
            </g>
          </g>
        )}
      </g>
      {f >= S.limit + 2 && f < S.dive + 12 && (
        <g transform={`translate(${440 - 2600 * ramp(f, S.dive, S.dive + 10, 0, 1, (x) => x * x * x)} ${540 + dialY}) scale(${maxPunch})`}>
          {/* MAX: huge, M cropped by the left edge, X clear of the dial */}
          <text x={0} y={0} textAnchor="middle" dominantBaseline="central" textLength={1200}
            lengthAdjust="spacingAndGlyphs" fill={C.off} style={{fontFamily: FONT, fontSize: 1000}}>
            MAX
          </text>
        </g>
      )}
    </svg>
  );
};

