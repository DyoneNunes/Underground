import * as THREE from 'three';
import { createClothWeaveNormalMap } from './garment3d';
import type { PartRings } from './garmentFit';

/**
 * Sewn-garment molds.
 *
 * A flat product photo is treated as what it really is: the flat pattern of the piece. Every body
 * part (torso, sleeve, leg, crown) becomes a tube whose half perimeter equals the width measured in
 * the photo, and the texture is laid by arc length. The print therefore never stretches on the sides
 * and the piece has real chest depth, separate sleeves and open neck, cuffs and hem.
 */
export interface GarmentSides {
  /** Opaque textures: garment color bled past the silhouette so edges never sample background. */
  frontTexture: HTMLCanvasElement;
  /** Already registered to the mirrored front silhouette (sampled with u = 1 - uFront). */
  backTexture: HTMLCanvasElement;
  /** Alpha channel = garment silhouette, same framing as frontTexture. */
  silhouette: HTMLCanvasElement;
  dominantHex: string;
}

export interface MoldResult {
  group: THREE.Group;
  /** World-space Y of the shoulder/waist line, where the hanger rig attaches. */
  hangY: number;
  /** World-space width of that line. */
  width: number;
}

type Pt = [number, number];

interface Ring {
  /** Center of the ring, in mask pixels (y down). */
  c: Pt;
  /** In-plane unit vector running from the photo-left edge to the photo-right edge. */
  n: Pt;
  /** Flat width (pixels) = half perimeter of the tube. */
  w: number;
  /** Half depth of the front and back halves (pixels). */
  front: number;
  back: number;
  /** Optional half width override; by default solved from w and depth. */
  a?: number;
  /** Photo pixel sampled at the left and right side seams. */
  uvL: Pt;
  uvR: Pt;
  /** 0..1 squeeze of the middle, used where trousers split into legs. */
  pinch?: number;
}

interface PartOptions {
  openStart?: boolean;
  openEnd?: boolean;
  /** Offsets z after the tube is shaped; receives photo pixel coordinates. */
  deform?: (x: number, y: number, z: number, front: boolean) => number;
}

const MASK_W = 260;
const HALF_SEGMENTS = 30;
const SUPERELLIPSE = 2.25;
/** Photo pixels skipped at the seams, where the cutout still carries a hint of background. */
const SEAM_INSET = 1.6;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const median = (values: number[]) => {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/* ------------------------------------------------------------------ */
/* Silhouette                                                          */
/* ------------------------------------------------------------------ */

class Silhouette {
  readonly w = MASK_W;
  readonly h: number;
  readonly top: number;
  readonly bottom: number;
  readonly centerX: number;
  private readonly data: Uint8Array;

  constructor(source: HTMLCanvasElement) {
    this.h = Math.max(24, Math.round((MASK_W * source.height) / Math.max(1, source.width)));
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.data = new Uint8Array(this.w * this.h);
    let top = this.h;
    let bottom = -1;
    let sumX = 0;
    let count = 0;
    if (ctx) {
      ctx.drawImage(source, 0, 0, this.w, this.h);
      const px = ctx.getImageData(0, 0, this.w, this.h).data;
      for (let i = 0; i < this.data.length; i++) this.data[i] = px[i * 4 + 3] > 96 ? 1 : 0;
    }
    for (let y = 0; y < this.h; y++) {
      const e = this.extent(y);
      if (!e || e[1] - e[0] < 4) continue;
      if (y < top) top = y;
      bottom = y;
    }
    for (let y = Math.round(lerp(top, bottom, 0.4)); y <= lerp(top, bottom, 0.8); y++) {
      const e = this.extent(y);
      if (!e) continue;
      sumX += (e[0] + e[1]) / 2;
      count++;
    }
    this.top = top;
    this.bottom = bottom;
    this.centerX = count ? sumX / count : this.w / 2;
  }

  get span() {
    return this.bottom - this.top;
  }

  at(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.data[y * this.w + x] === 1;
  }

  runs(y: number): Pt[] {
    const out: Pt[] = [];
    let start = -1;
    for (let x = 0; x <= this.w; x++) {
      const on = this.at(x, y);
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= 3) out.push([start, x]);
        start = -1;
      }
    }
    return out;
  }

  extent(y: number): Pt | null {
    const r = this.runs(y);
    return r.length ? [r[0][0], r[r.length - 1][1]] : null;
  }

  /** Run crossing (or nearest to) the garment's center line. */
  central(y: number): Pt | null {
    let best: Pt | null = null;
    let bestDist = Infinity;
    for (const run of this.runs(y)) {
      const dist =
        this.centerX < run[0] ? run[0] - this.centerX : this.centerX > run[1] ? this.centerX - run[1] : 0;
      if (dist < bestDist) {
        best = run;
        bestDist = dist;
      }
    }
    return best;
  }
}

function smoothPairs(rows: Pt[], radius = 2): Pt[] {
  return rows.map((_, i) => {
    let l = 0;
    let r = 0;
    let n = 0;
    for (let k = -radius; k <= radius; k++) {
      const row = rows[clamp(i + k, 0, rows.length - 1)];
      l += row[0];
      r += row[1];
      n++;
    }
    return [l / n, r / n];
  });
}

/** Picks row indices evenly along the outline, so near-horizontal shoulders get enough rings. */
function sampleByOutline(rows: Pt[], count: number): number[] {
  const acc = [0];
  for (let i = 1; i < rows.length; i++) {
    const dl = rows[i][0] - rows[i - 1][0];
    const dr = rows[i][1] - rows[i - 1][1];
    acc.push(acc[i - 1] + Math.hypot(1, (Math.abs(dl) + Math.abs(dr)) / 2));
  }
  const total = acc[acc.length - 1];
  const out: number[] = [];
  let i = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    while (i < acc.length - 2 && acc[i + 1] < target) i++;
    const seg = acc[i + 1] - acc[i] || 1;
    out.push(clamp(i + (target - acc[i]) / seg, 0, rows.length - 1));
  }
  return out;
}

/** Evenly spaced points along a polyline. */
function resamplePath(path: Pt[], count: number): Pt[] {
  const acc = [0];
  for (let i = 1; i < path.length; i++) {
    acc.push(acc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  const total = acc[acc.length - 1];
  const out: Pt[] = [];
  let i = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    while (i < path.length - 2 && acc[i + 1] < target) i++;
    const f = clamp((target - acc[i]) / (acc[i + 1] - acc[i] || 1), 0, 1);
    out.push([lerp(path[i][0], path[i + 1][0], f), lerp(path[i][1], path[i + 1][1], f)]);
  }
  return out;
}

const rowAt = (rows: Pt[], f: number): Pt => {
  const i = Math.floor(f);
  const j = Math.min(rows.length - 1, i + 1);
  return [lerp(rows[i][0], rows[j][0], f - i), lerp(rows[i][1], rows[j][1], f - i)];
};

/* ------------------------------------------------------------------ */
/* Tubes                                                               */
/* ------------------------------------------------------------------ */

/** Points of a half superellipse from -a to +a, spaced by equal arc length. */
function halfArc(a: number, b: number): { pts: Pt[]; length: number } {
  const raw: Pt[] = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const t = Math.PI - (Math.PI * i) / steps;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    raw.push([
      a * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / SUPERELLIPSE),
      b * Math.pow(Math.max(0, sin), 2 / SUPERELLIPSE),
    ]);
  }
  const acc = [0];
  for (let i = 1; i <= steps; i++) {
    acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  }
  const length = acc[steps];
  const pts: Pt[] = [];
  let k = 0;
  for (let j = 0; j <= HALF_SEGMENTS; j++) {
    const target = (length * j) / HALF_SEGMENTS;
    while (k < steps - 1 && acc[k + 1] < target) k++;
    const f = (target - acc[k]) / (acc[k + 1] - acc[k] || 1);
    pts.push([lerp(raw[k][0], raw[k + 1][0], f), lerp(raw[k][1], raw[k + 1][1], f)]);
  }
  return { pts, length };
}

/** Half width of a tube whose half perimeter is `w` and whose half depth is `b`. */
function solveHalfWidth(w: number, b: number): number {
  const depth = Math.min(b, w * 0.42);
  let lo = w * 0.05;
  let hi = w * 0.5;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (halfArc(mid, depth).length > w) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

interface MoldMaterials {
  front: THREE.Material;
  back: THREE.Material;
  inside: THREE.Material;
}

interface Space {
  ox: number;
  oy: number;
  scale: number;
  maskW: number;
  maskH: number;
  top: number;
  bottom: number;
}

function buildPart(
  rings: Ring[],
  space: Space,
  materials: MoldMaterials,
  { openStart, openEnd, deform }: PartOptions = {}
): THREE.Group {
  const loop = HALF_SEGMENTS * 2;
  type Loop = { p: THREE.Vector3[]; center: THREE.Vector3; ring: Ring };
  const { ox, oy, scale } = space;

  const loops: Loop[] = rings.map((ring) => {
    const a = ring.a ?? solveHalfWidth(ring.w, (ring.front + ring.back) / 2);
    const front = halfArc(a, Math.min(ring.front, ring.w * 0.42)).pts;
    const back = halfArc(a, Math.min(ring.back, ring.w * 0.42)).pts;
    const p: THREE.Vector3[] = [];
    for (let j = 0; j < loop; j++) {
      const isFront = j <= HALF_SEGMENTS;
      const src = isFront ? front[j] : back[loop - j];
      const along = src[0];
      let z = isFront ? src[1] : -src[1];
      if (ring.pinch) z *= 1 - ring.pinch * 0.6 * Math.exp(-Math.pow(along / (a * 0.2), 2));
      if (deform) {
        const t = isFront ? j / HALF_SEGMENTS : (loop - j) / HALF_SEGMENTS;
        z = deform(lerp(ring.uvL[0], ring.uvR[0], t), lerp(ring.uvL[1], ring.uvR[1], t), z, isFront);
      }
      p.push(
        new THREE.Vector3(
          (ring.c[0] + ring.n[0] * along - ox) * scale,
          (oy - ring.c[1] - ring.n[1] * along) * scale,
          z * scale
        )
      );
    }
    return {
      p,
      ring,
      center: new THREE.Vector3((ring.c[0] - ox) * scale, (oy - ring.c[1]) * scale, 0),
    };
  });

  const bodyLoops = loops.map((lp) => lp.p);

  // Turn free edges under, like a sewn hem: a zero-thickness edge is the loudest CG-cloth tell.
  const turnUnder = (edge: Loop, inner: Loop): Loop[] => {
    const axis = inner.center.clone().sub(edge.center).normalize();
    const make = (shrink: number, travel: number): Loop => ({
      ring: edge.ring,
      center: edge.center.clone().addScaledVector(axis, travel),
      p: edge.p.map((v) =>
        v.clone().sub(edge.center).multiplyScalar(shrink).add(edge.center).addScaledVector(axis, travel)
      ),
    });
    return [make(0.985, -0.006), make(0.955, 0.004), make(0.94, 0.06)];
  };
  if (openStart) loops.unshift(...turnUnder(loops[0], loops[1]).reverse());
  if (openEnd) loops.push(...turnUnder(loops[loops.length - 1], loops[loops.length - 2]));

  // Smooth normals over the closed loop, so the side seams shade continuously front to back.
  const normals = loops.map((lp, i) =>
    lp.p.map((_, j) => {
      const around = lp.p[(j + 1) % loop].clone().sub(lp.p[(j + loop - 1) % loop]);
      const next = loops[Math.min(loops.length - 1, i + 1)].p[j];
      const prev = loops[Math.max(0, i - 1)].p[j];
      return around.cross(next.clone().sub(prev)).normalize();
    })
  );
  const midIdx = Math.floor(loops.length / 2);
  const probe = loops[midIdx].p[Math.round(HALF_SEGMENTS / 2)].clone().sub(loops[midIdx].center);
  const outward = normals[midIdx][Math.round(HALF_SEGMENTS / 2)].dot(probe) >= 0;
  if (!outward) normals.forEach((row) => row.forEach((v) => v.negate()));

  const group = new THREE.Group();
  group.userData.loops = bodyLoops;
  for (const isFront of [true, false]) {
    const positions: number[] = [];
    const normalData: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    loops.forEach((lp, i) => {
      for (let k = 0; k <= HALF_SEGMENTS; k++) {
        const j = isFront ? k : (HALF_SEGMENTS + k) % loop;
        const v = lp.p[j];
        const nrm = normals[i][j];
        positions.push(v.x, v.y, v.z);
        normalData.push(nrm.x, nrm.y, nrm.z);
        const t = isFront ? k / HALF_SEGMENTS : 1 - k / HALF_SEGMENTS;
        const u = lerp(lp.ring.uvL[0], lp.ring.uvR[0], t) / space.maskW;
        const photoY = lerp(lp.ring.uvL[1], lp.ring.uvR[1], t);
        const vv = 1 - clamp(photoY, space.top + SEAM_INSET, space.bottom - SEAM_INSET) / space.maskH;
        uvs.push(isFront ? u : 1 - u, vv);
      }
    });
    const cols = HALF_SEGMENTS + 1;
    for (let i = 0; i < loops.length - 1; i++) {
      for (let k = 0; k < HALF_SEGMENTS; k++) {
        const a0 = i * cols + k;
        const b0 = a0 + cols;
        if (outward) indices.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
        else indices.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normalData, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const shell = new THREE.Mesh(geo, isFront ? materials.front : materials.back);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell, new THREE.Mesh(geo, materials.inside));
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* Molds                                                               */
/* ------------------------------------------------------------------ */

interface PartSpec {
  /** Set on tops, so the fitting room can dress each part on its own. */
  kind?: PartRings['kind'];
  shoulderRing?: number;
  rings: Ring[];
  options?: PartOptions;
}

interface MoldPlan {
  parts: PartSpec[];
  hangRow: number;
  /** Width of the shoulder or waist line, in photo pixels. */
  hangWidth: number;
}

/** Straight horizontal tube slice. */
const slice = (row: Pt, y: number, front: number, back: number, extra: Partial<Ring> = {}): Ring => ({
  c: [(row[0] + row[1]) / 2, y],
  n: [1, 0],
  w: Math.max(2, row[1] - row[0]),
  front,
  back,
  uvL: [row[0] + SEAM_INSET, y],
  uvR: [row[1] - SEAM_INSET, y],
  ...extra,
});

function planSleeve(
  sil: Silhouette,
  side: -1 | 1,
  seamX: number,
  shoulderY: number,
  armpitY: number,
  torsoW: number,
  shiftX: number
): Ring[] | null {
  const overlap = torsoW * 0.07;
  const px: Pt[] = [];
  for (let y = sil.top; y <= sil.bottom; y++) {
    const torso = y > armpitY ? sil.central(y) : null;
    for (let x = 0; x < sil.w; x++) {
      if (!sil.at(x, y)) continue;
      const limit = torso ? (side < 0 ? torso[0] - 1 : torso[1] + 1) : seamX - side * overlap;
      if (side < 0 ? x < limit : x > limit) px.push([x, y]);
    }
  }
  if (px.length < sil.w * 1.5) return null;

  const joint: Pt = [seamX, (shoulderY + armpitY) / 2];
  const outer = px.filter(([x]) => (x - seamX) * side > 0);
  if (outer.length < 30) return null;
  const mean = outer.reduce<Pt>((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  const base = Math.atan2(mean[1] / outer.length - joint[1], mean[0] / outer.length - joint[0]);

  const bins = 34;
  const measure = (angle: number) => {
    const d: Pt = [Math.cos(angle), Math.sin(angle)];
    // Keep "photo left -> photo right" pointing consistently so the texture is never mirrored.
    const n: Pt = [-d[1], d[0]];
    let max = 0;
    for (const p of outer) max = Math.max(max, (p[0] - joint[0]) * d[0] + (p[1] - joint[1]) * d[1]);
    const lo = new Array<number>(bins).fill(Infinity);
    const hi = new Array<number>(bins).fill(-Infinity);
    for (const p of px) {
      const t = ((p[0] - joint[0]) * d[0] + (p[1] - joint[1]) * d[1] + overlap) / (max + overlap);
      const b = Math.floor(t * bins);
      if (b < 0 || b >= bins) continue;
      const s = (p[0] - joint[0]) * n[0] + (p[1] - joint[1]) * n[1];
      lo[b] = Math.min(lo[b], s);
      hi[b] = Math.max(hi[b], s);
    }
    return { d, n, max, lo, hi };
  };
  const widthAt = (m: ReturnType<typeof measure>, b: number) =>
    Number.isFinite(m.lo[b]) && Number.isFinite(m.hi[b]) ? m.hi[b] - m.lo[b] : 0;

  // The right axis is the one the cuff is square to: search it around the centroid direction.
  let best = measure(base);
  let bestScore = -Infinity;
  for (let k = -9; k <= 9; k++) {
    const m = measure(base + k * 0.06);
    const typical = median(m.lo.map((_, b) => widthAt(m, b)).filter((v) => v > 0)) || 1;
    const score = Math.min(widthAt(m, bins - 1), widthAt(m, bins - 2)) / typical - Math.abs(k) * 0.012;
    if (score > bestScore) {
      best = m;
      bestScore = score;
    }
  }

  const typical = median(best.lo.map((_, b) => widthAt(best, b)).filter((v) => v > 0));
  let last = bins - 1;
  while (last > 6 && widthAt(best, last) < typical * 0.6) last--;

  // A sleeve is two seams: shoulder -> outer cuff and armpit -> inner cuff. Pairing them by length
  // makes the first ring match the armhole and the last one the cuff, whatever the sleeve angle.
  const at = (along: number, s: number): Pt => [
    joint[0] + best.d[0] * along + best.n[0] * s,
    joint[1] + best.d[1] * along + best.n[1] * s,
  ];
  const insideX = seamX - side * overlap;
  let shoulderTop = Math.round(shoulderY);
  for (let y = sil.top; y < armpitY; y++) {
    if (sil.at(Math.round(insideX), y)) {
      shoulderTop = y;
      break;
    }
  }
  const outerSeam: Pt[] = [[insideX, shoulderTop]];
  const innerSeam: Pt[] = [[insideX, armpitY]];
  for (let b = 0; b <= last; b++) {
    if (widthAt(best, b) <= 0) continue;
    const along = ((b + (b === last ? 1 : 0.5)) / bins) * (best.max + overlap) - overlap;
    const p = at(along, side < 0 ? best.hi[b] : best.lo[b]);
    const q = at(along, side < 0 ? best.lo[b] : best.hi[b]);
    const beyond = (v: Pt) => (v[0] - seamX) * side > 1;
    if (beyond(p)) outerSeam.push(p);
    if (beyond(q) && q[1] >= armpitY - 1) innerSeam.push(q);
  }
  if (outerSeam.length < 3 || innerSeam.length < 2) return null;

  const count = 30;
  const outerPath = resamplePath(smoothPairs(outerSeam, 1), count);
  const innerPath = resamplePath(smoothPairs(innerSeam, 1), count);
  return outerPath.map((o, i) => {
    const q = innerPath[i];
    const t = i / (count - 1);
    const w = Math.max(2, Math.hypot(q[0] - o[0], q[1] - o[1]));
    const n: Pt = [(q[0] - o[0]) / w, (q[1] - o[1]) / w];
    const roundness = lerp(0.36, 0.72, smooth(0, 0.8, t));
    const solved = solveHalfWidth(w, w * 0.3);
    // At the armhole the tube keeps its flat height so it closes against the torso.
    const a = lerp(w * 0.5, solved, smooth(0.1, 0.8, t));
    return {
      c: [(o[0] + q[0]) / 2 + shiftX, (o[1] + q[1]) / 2] as Pt,
      n,
      w,
      a,
      front: a * roundness,
      back: a * roundness,
      uvL: [o[0] + n[0] * SEAM_INSET, o[1] + n[1] * SEAM_INSET] as Pt,
      uvR: [q[0] - n[0] * SEAM_INSET, q[1] - n[1] * SEAM_INSET] as Pt,
    };
  });
}

function planTop(sil: Silhouette, type: string): MoldPlan | null {
  const { top, bottom, span } = sil;
  const rowsBelow: Pt[] = [];
  for (let y = Math.round(top + span * 0.62); y <= top + span * 0.92; y++) {
    const run = sil.central(y);
    if (run) rowsBelow.push(run);
  }
  if (rowsBelow.length < 8) return null;
  const tl = median(rowsBelow.map((r) => r[0]));
  const tr = median(rowsBelow.map((r) => r[1]));
  const torsoW = tr - tl;
  if (torsoW < sil.w * 0.22) return null;

  // A folded or worn-by-nobody top is already at full width right below the collar. A narrow
  // column on top means a head: the photo shows a person, which no garment mold can represent.
  const hooded = type === 'hoodie';
  const [from, to] = hooded ? [0.42, 0.56] : [0.17, 0.4];
  for (let y = Math.round(top + span * from); y <= top + span * to; y++) {
    const run = sil.central(y);
    if (!run || run[1] - run[0] < torsoW * 0.82) return null;
  }

  const findArmpit = (side: 0 | 1): number | null => {
    const tol = torsoW * 0.05;
    for (let y = Math.round(top + span * 0.7); y > top + span * 0.08; y--) {
      const run = sil.central(y);
      if (!run) continue;
      if (side === 0 ? run[0] < tl - tol : run[1] > tr + tol) return y + 1;
    }
    return null;
  };
  const armL = findArmpit(0);
  const armR = findArmpit(1);
  const seamL = tl + torsoW * 0.01;
  const seamR = tr - torsoW * 0.01;

  const rows: Pt[] = [];
  for (let y = top; y <= bottom; y++) {
    const above = y <= Math.max(armL ?? 0, armR ?? 0);
    const run = (above ? sil.extent(y) : sil.central(y)) ?? rows[rows.length - 1];
    let [l, r] = run;
    if (armL !== null && y <= armL) l = Math.max(l, seamL);
    if (armR !== null && y <= armR) r = Math.min(r, seamR);
    // Just below the armpit the photo still holds sleeve fabric touching the body.
    const under = span * 0.08;
    if (armL !== null && y > armL && y < armL + under) l = Math.max(l, seamL);
    if (armR !== null && y > armR && y < armR + under) r = Math.min(r, seamR);
    rows.push(r - l > 2 ? [l, r] : rows[rows.length - 1] ?? [sil.centerX - 1, sil.centerX + 1]);
  }
  let first = 0;
  if (!hooded) while (first < rows.length * 0.2 && rows[first][1] - rows[first][0] < torsoW * 0.3) first++;
  const body = smoothPairs(rows.slice(first), 1);

  const isShoulder = (r: Pt) => r[1] - r[0] >= torsoW * 0.93;
  const shoulderIdx = Math.max(0, body.findIndex(isShoulder));
  const shoulderY = top + first + shoulderIdx;
  const neckW = body[0][1] - body[0][0];
  const chest = torsoW * (type === 'tshirt' ? 0.2 : 0.23);

  const depthAt = (y: number, w: number) => {
    const chestward = lerp(0.62, 1, smooth(0, span * 0.26, y - shoulderY));
    const bodyDepth = chest * chestward;
    if (hooded && y < shoulderY) {
      return lerp(w * 0.4, bodyDepth, smooth(shoulderY - span * 0.07, shoulderY, y));
    }
    return Math.min(bodyDepth, w * 0.4);
  };

  const chestRow = body[clamp(Math.round(shoulderIdx + span * 0.26), 0, body.length - 1)];
  const chestHalf = solveHalfWidth(chestRow[1] - chestRow[0], chest * 0.93);
  const armpitY = Math.max(armL ?? 0, armR ?? 0);
  const rings = sampleByOutline(body, 64).map((f) => {
    const row = rowAt(body, f);
    const y = top + first + f;
    const w = row[1] - row[0];
    const depth = depthAt(y, w);
    let a = solveHalfWidth(w, depth * 0.93);
    if (y < armpitY) {
      // Shoulders are thinner than the chest and would flare out over the sleeves: narrow them by
      // the same ratio as the chest, so the slope still meets the sleeve where the photo shows it.
      const matched = (w * chestHalf) / torsoW;
      a = hooded && y < shoulderY ? Math.min(a, matched) : matched;
    }
    return slice(row, y, depth, depth * 0.86, { a });
  });
  if (hooded) {
    const cap = rings[0];
    rings.unshift({ ...cap, w: 2, a: 0.5, front: 0.5, back: 0.5, c: [cap.c[0], cap.c[1] - 0.5] });
  }

  const deform = (x: number, y: number, z: number, isFront: boolean) => {
    const u = (x - tl) / torsoW;
    const hem = smooth(shoulderY + span * 0.35, bottom, y);
    const edge = Math.sin(Math.PI * clamp(u, 0, 1));
    const drape = Math.sin(u * Math.PI * 5 + (isFront ? 0.4 : 1.7)) * torsoW * 0.013 * hem * edge;
    let out = z + (isFront ? drape : -drape);
    if (isFront && type === 'tshirt') {
      // The photo shows the inside of the back collar through the neck hole: sink that patch back.
      const dx = (x - (body[0][0] + body[0][1]) / 2) / (neckW * 0.4);
      const dy = (y - (top + first)) / (neckW * 0.3);
      out = lerp(out, -Math.abs(z) * 0.55, 1 - smooth(0.62, 1.05, Math.hypot(dx, dy)));
    }
    return out;
  };

  const parts: PartSpec[] = [
    {
      kind: 'torso',
      shoulderRing: Math.max(0, rings.findIndex((r) => r.c[1] >= shoulderY)),
      rings,
      options: { openStart: !hooded, openEnd: true, deform },
    },
  ];

  const inset = Math.max(0, torsoW / 2 - chestHalf);
  if (armL !== null) {
    const sleeve = planSleeve(sil, -1, seamL, shoulderY, armL, torsoW, inset);
    if (sleeve) parts.push({ kind: 'sleeveL', rings: sleeve, options: { openEnd: true } });
  }
  if (armR !== null) {
    const sleeve = planSleeve(sil, 1, seamR, shoulderY, armR, torsoW, -inset);
    if (sleeve) parts.push({ kind: 'sleeveR', rings: sleeve, options: { openEnd: true } });
  }
  return {
    parts,
    hangRow: hooded ? shoulderY + span * 0.02 : top + first,
    hangWidth: chestHalf * 2,
  };
}

function planPants(sil: Silhouette): MoldPlan | null {
  const { top, bottom, span } = sil;
  let crotch: number | null = null;
  for (let y = Math.round(top + span * 0.12); y < bottom - span * 0.08; y++) {
    const runs = sil.runs(y).filter((r) => r[1] - r[0] > sil.w * 0.08);
    if (runs.length === 2) {
      crotch = y;
      break;
    }
  }
  const bodyEnd = crotch ?? bottom;
  const body: Pt[] = [];
  for (let y = top; y <= bodyEnd; y++) body.push(sil.extent(y) ?? body[body.length - 1]);
  const soft = smoothPairs(body, 1);
  const hipW = Math.max(...soft.map((r) => r[1] - r[0]));
  const depthAt = (w: number) => Math.min(w * 0.27, hipW * 0.25);
  const rings = sampleByOutline(soft, 34).map((f) => {
    const row = rowAt(soft, f);
    const y = top + f;
    const w = row[1] - row[0];
    const pinch = crotch ? smooth(crotch - span * 0.13, crotch, y) : 0;
    return slice(row, y, depthAt(w) * 0.94, depthAt(w), { pinch });
  });
  const parts: PartSpec[] = [{ rings, options: { openStart: true, openEnd: crotch === null } }];

  if (crotch !== null) {
    const splitRow = soft[soft.length - 1];
    const splitW = splitRow[1] - splitRow[0];
    const bodyHalf = solveHalfWidth(splitW, depthAt(splitW) * 0.97);
    const bodyCenter = (splitRow[0] + splitRow[1]) / 2;
    for (const side of [0, 1] as const) {
      const rows: Pt[] = [];
      for (let y = crotch; y <= bottom; y++) {
        const runs = sil.runs(y).filter((r) => r[1] - r[0] > sil.w * 0.04);
        const own = side === 0 ? runs[0] : runs[runs.length - 1];
        const onSide = own && ((own[0] + own[1]) / 2 < bodyCenter) === (side === 0);
        rows.push(onSide ? own : rows[rows.length - 1]);
      }
      if (rows.some((r) => !r)) continue;
      const leg = smoothPairs(rows, 2);
      const c0 = (leg[0][0] + leg[0][1]) / 2;
      const sign = side === 0 ? -1 : 1;
      const legRings = sampleByOutline(leg, 40).map((f, i, all) => {
        const row = rowAt(leg, f);
        const t = i / (all.length - 1);
        const w = row[1] - row[0];
        const round = solveHalfWidth(w, w * 0.27);
        const a = lerp(bodyHalf * 0.5, round, smooth(0, 0.35, t));
        const depth = lerp(depthAt(splitW) * 0.96, w * 0.27, smooth(0, 0.35, t));
        const knee = Math.sin(t * Math.PI * 6) * w * 0.012 * smooth(0.2, 0.5, t);
        const ring = slice(row, crotch + f, depth + knee, depth - knee, { a });
        ring.c = [bodyCenter + sign * bodyHalf * 0.5 + ((row[0] + row[1]) / 2 - c0), crotch + f];
        return ring;
      });
      parts.push({ rings: legRings, options: { openEnd: true } });
    }
  }
  return { parts, hangRow: top, hangWidth: (soft[0][1] - soft[0][0]) * 0.86 };
}

function planCap(sil: Silhouette): { crown: PartSpec; brow: number } | null {
  const { top, span } = sil;
  const brow = Math.round(top + span * 0.66);
  const rows: Pt[] = [];
  for (let y = top; y <= brow; y++) rows.push(sil.extent(y) ?? rows[rows.length - 1]);
  if (rows.length < 8 || rows.some((r) => !r)) return null;
  const soft = smoothPairs(rows, 1);
  const rings = sampleByOutline(soft, 40).map((f) => {
    const row = rowAt(soft, f);
    const half = (row[1] - row[0]) / 2;
    // A head is longer than wide: the crown is a dome, not a flattened tube.
    return slice(row, top + f, half * 1.08, half * 1.14, { a: half, w: half * 6 });
  });
  const tip = rings[0];
  rings.unshift({ ...tip, a: 0.4, front: 0.4, back: 0.4, c: [tip.c[0], tip.c[1] - 0.4] });
  return { crown: { rings, options: { openEnd: true } }, brow };
}

function buildVisor(sil: Silhouette, brow: number, space: Space, materials: MoldMaterials): THREE.Group {
  const base = sil.extent(brow) ?? [0, sil.w];
  const half = (base[1] - base[0]) / 2;
  const cx = (base[0] + base[1]) / 2;
  const cols = 36;
  const rows = 10;
  const reach = half * 1.05;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const photoY = lerp(brow, sil.bottom - 1, t);
    const photoRow = sil.extent(Math.round(photoY)) ?? base;
    for (let c = 0; c <= cols; c++) {
      const s = (c / cols) * 2 - 1;
      const theta = s * 1.22;
      const spread = t * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s), 2.4)));
      const x = Math.sin(theta) * half * 0.985;
      const z = Math.cos(theta) * half * 1.06 + reach * spread;
      // Curved bill: it leaves the crown flush, dips forward and falls further at the sides.
      const drop = spread * half * (0.14 + 0.3 * s * s) - half * 0.015;
      pos.push(
        (cx + x - space.ox) * space.scale,
        (space.oy - brow - drop) * space.scale,
        z * space.scale
      );
      uv.push(
        lerp(photoRow[0] + 1, photoRow[1] - 1, c / cols) / space.maskW,
        1 - photoY / space.maskH
      );
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const visor = new THREE.Mesh(geo, materials.front);
  visor.castShadow = true;
  const under = new THREE.Mesh(geo, materials.inside);
  const group = new THREE.Group();
  group.add(visor, under);
  return group;
}

/**
 * Builds the sewn mold for a garment type from its flat photo.
 * Returns null when the silhouette cannot be that garment (e.g. a person wearing it).
 */
export function buildGarmentMold(
  sides: GarmentSides,
  modelType: string,
  maxAnisotropy = 4
): MoldResult | null {
  const sil = new Silhouette(sides.silhouette);
  if (sil.span < 40) return null;
  const type = modelType === 'hoodie' || modelType === 'jacket' ? modelType : 'tshirt';

  const cap = modelType === 'cap' ? planCap(sil) : null;
  const plan: MoldPlan | null =
    modelType === 'cap'
      ? cap && { parts: [cap.crown], hangRow: sil.top, hangWidth: 0 }
      : modelType === 'pants'
        ? planPants(sil)
        : planTop(sil, type);
  if (!plan) return null;

  let minX = sil.w;
  let maxX = 0;
  for (let y = sil.top; y <= sil.bottom; y++) {
    const e = sil.extent(y);
    if (!e) continue;
    minX = Math.min(minX, e[0]);
    maxX = Math.max(maxX, e[1]);
  }
  const scale =
    modelType === 'cap'
      ? 1.7 / Math.max(1, maxX - minX)
      : Math.min(1.98 / sil.span, 2.3 / Math.max(1, maxX - minX));
  const space: Space = {
    ox: sil.centerX,
    oy: (sil.top + sil.bottom) / 2,
    scale,
    maskW: sil.w,
    maskH: sil.h,
    top: sil.top,
    bottom: sil.bottom,
  };

  const weave = createClothWeaveNormalMap();
  weave.repeat.set(9, 9 * (sil.h / sil.w));
  weave.anisotropy = Math.min(8, maxAnisotropy);
  const base = new THREE.Color(sides.dominantHex);
  const cloth = (canvas: HTMLCanvasElement) => {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, maxAnisotropy);
    return new THREE.MeshPhysicalMaterial({
      map,
      normalMap: weave,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.88,
      metalness: 0,
      sheen: 0.22,
      sheenRoughness: 0.6,
      sheenColor: base.clone().lerp(new THREE.Color('#ffffff'), 0.35).multiplyScalar(0.5),
      side: THREE.FrontSide,
    });
  };
  const materials: MoldMaterials = {
    front: cloth(sides.frontTexture),
    back: cloth(sides.backTexture),
    inside: new THREE.MeshStandardMaterial({
      color: base.clone().multiplyScalar(0.45),
      roughness: 1,
      side: THREE.BackSide,
    }),
  };

  const group = new THREE.Group();
  for (const part of plan.parts) {
    const node = buildPart(part.rings, space, materials, part.options);
    if (part.kind) {
      const fit: PartRings = {
        kind: part.kind,
        loops: node.userData.loops,
        shoulderRing: part.shoulderRing ?? 0,
      };
      node.userData.fit = fit;
    }
    group.add(node);
  }
  if (cap) {
    group.add(buildVisor(sil, cap.brow, space, materials));
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), materials.front);
    button.scale.y = 0.5;
    button.position.y = (space.oy - sil.top) * scale + 0.008;
    group.add(button);
  }

  return {
    group,
    hangY: (space.oy - plan.hangRow) * scale,
    width: plan.hangWidth * scale,
  };
}
