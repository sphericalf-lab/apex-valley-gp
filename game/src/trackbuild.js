// Apex Valley GP — turns a track's control points into a sampled centreline
// with tangents, normals, curvature and a visual elevation profile, answers
// geometry questions (nearest sample, point at distance), and scatters the
// roadside decoration (trees, tyre stacks, grandstand) as data the chase-cam
// renderer draws as billboards.

import { ROAD, RACE } from './config.js';

const SAMPLE_SPACING = 10; // target px between centreline samples

/** Small deterministic PRNG so decorations and AI jitter are stable per seed. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One Catmull-Rom segment point at t in [0,1]. */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build a drivable track from a definition in tracks.js.
 * Returns { def, samples, length, bounds } where each sample is
 * { x, y, z, tx, ty, nx, ny, curve, s } (tangent, left normal, signed
 * curvature 1/px, arc length, visual elevation z in px).
 */
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_SPACING));
    for (let j = 0; j < steps; j++) raw.push(catmull(p0, p1, p2, p3, j / steps));
  }
  const m = raw.length;
  const samples = raw.map(([x, y], i) => {
    const prev = raw[(i - 1 + m) % m];
    const next = raw[(i + 1) % m];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    return { x, y, z: 0, tx, ty, nx: -ty, ny: tx, curve: 0, s: 0 };
  });
  let length = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 1 + m) % m];
    const b = samples[(i + 1) % m];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    const ds = Math.max(1, (samples[(i + 1) % m].s - samples[(i - 1 + m) % m].s + length) % length);
    samples[i].curve = Math.atan2(cross, dot) / ds;
  }
  // Smooth curvature over a short window so AI braking targets are stable.
  const smooth = samples.map((_, i) => {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += samples[(i + k + m) % m].curve;
    return sum / 7;
  });
  samples.forEach((s, i) => { s.curve = smooth[i]; });
  // Visual elevation: a sum of sines over arc length (rendering only).
  for (const s of samples) {
    let z = 0;
    for (const [cycles, amp, phase] of def.hills ?? []) {
      z += amp * Math.sin((s.s / length) * Math.PI * 2 * cycles + phase);
    }
    s.z = z;
  }
  const xs = samples.map((s) => s.x);
  const ys = samples.map((s) => s.y);
  const bounds = {
    minX: Math.min(...xs) - 220,
    minY: Math.min(...ys) - 220,
    maxX: Math.max(...xs) + 220,
    maxY: Math.max(...ys) + 220,
  };
  return { def, samples, length, bounds };
}

/** Wrap an index into [0, samples.length). */
export function wrapIndex(track, i) {
  const n = track.samples.length;
  return ((i % n) + n) % n;
}

/**
 * Nearest centreline sample to (x, y), searching a window around hintIndex.
 * Returns { index, lateral, dist } — lateral is signed px from the centreline.
 */
export function nearestSample(track, x, y, hintIndex) {
  const samples = track.samples;
  const n = samples.length;
  let best = hintIndex;
  let bestD = Infinity;
  for (let k = -48; k <= 48; k++) {
    const i = wrapIndex(track, hintIndex + k);
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const s = samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, dist: Math.sqrt(bestD) };
}

/** World position at arc length s (px, wraps) and lateral offset (px). */
export function pointAt(track, s, lateral) {
  const samples = track.samples;
  const wrapped = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segLen = ((b.s - a.s + track.length) % track.length) || 1;
  const t = Math.min(1, (wrapped - a.s) / segLen);
  const x = a.x + (b.x - a.x) * t + a.nx * lateral;
  const y = a.y + (b.y - a.y) * t + a.ny * lateral;
  const z = a.z + (b.z - a.z) * t;
  return { x, y, z, tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny };
}

/** The six start-grid slots behind the finish line (index 0 = pole position). */
export function gridSlots(track) {
  const slots = [];
  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -RACE.gridCol : RACE.gridCol;
    const s = track.length - 30 - row * RACE.gridGap;
    const p = pointAt(track, s, col);
    slots.push({ x: p.x, y: p.y, heading: Math.atan2(p.ty, p.tx) });
  }
  return slots;
}

/** Polyline of the centreline scaled into a w x h box, for the minimap. */
export function minimapPath(track, w, h, pad = 8) {
  const { minX, minY, maxX, maxY } = track.bounds;
  const scale = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
  const ox = (w - (maxX - minX) * scale) / 2;
  const oy = (h - (maxY - minY) * scale) / 2;
  const toMap = (x, y) => [ox + (x - minX) * scale, oy + (y - minY) * scale];
  const step = Math.max(1, Math.floor(track.samples.length / 160));
  const points = [];
  for (let i = 0; i < track.samples.length; i += step) {
    points.push(toMap(track.samples[i].x, track.samples[i].y));
  }
  return { points, toMap };
}

// ---------------------------------------------------------------- decoration

/**
 * Roadside decoration as world-space data for the chase-cam renderer:
 * trees scattered in a band beside the road, tyre stacks on the outside of
 * the sharper corners, and one grandstand by the start straight. Every item
 * carries the ground elevation z of its nearest sample so billboards sit on
 * the hills. Seeded, so the same circuit always grows the same trees.
 */
export function buildDecorations(track, seed) {
  const rand = mulberry32(seed * 31 + track.def.points.length);
  const samples = track.samples;
  const trees = [];
  const perSample = track.length / samples.length;
  const step = Math.max(4, Math.round(85 / perSample)); // a tree every ~85 px of road
  for (let i = 0; i < samples.length; i += step) {
    if (rand() < 0.28) continue; // gaps keep it natural
    const s = samples[i];
    const side = rand() < 0.5 ? -1 : 1;
    const lat = side * (ROAD.barrier + 34 + rand() * 230);
    trees.push({
      x: s.x + s.nx * lat,
      y: s.y + s.ny * lat,
      z: s.z,
      size: 26 + rand() * 26, // canopy radius, px
      shade: Math.floor(rand() * 4),
    });
  }
  // A second, sparser row further out for depth.
  for (let i = Math.floor(step / 2); i < samples.length; i += step * 2) {
    const s = samples[i];
    const side = rand() < 0.5 ? -1 : 1;
    const lat = side * (ROAD.barrier + 300 + rand() * 260);
    trees.push({
      x: s.x + s.nx * lat,
      y: s.y + s.ny * lat,
      z: s.z,
      size: 34 + rand() * 30,
      shade: Math.floor(rand() * 4),
    });
  }
  const stacks = [];
  for (let i = 0; i < samples.length; i += 3) {
    const s = samples[i];
    if (Math.abs(s.curve) < 0.0035) continue;
    const side = s.curve > 0 ? -1 : 1; // outside of the bend
    stacks.push({
      x: s.x + s.nx * side * (ROAD.barrier + 12),
      y: s.y + s.ny * side * (ROAD.barrier + 12),
      z: s.z,
    });
  }
  const g = pointAt(track, 60, -(ROAD.barrier + 82));
  const grandstand = { x: g.x, y: g.y, z: g.z, heading: Math.atan2(g.ty, g.tx) };
  return { trees, stacks, grandstand };
}
