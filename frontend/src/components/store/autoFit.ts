import { drawGarmentLayer, isInNeckOpening } from './bodyTryOnEngine';
import type { BodyAnchors, GarmentSource, NormPoint, PersonAnalysis, TryOnFitOptions } from './bodyTryOnEngine';

export type GarmentFit = Pick<
  TryOnFitOptions,
  'widthScale' | 'lengthScale' | 'verticalOffset' | 'sleeveScale' | 'shadowBlend'
>;

export const DEFAULT_FIT: GarmentFit = {
  widthScale: 1.04,
  lengthScale: 1.02,
  verticalOffset: 0,
  shadowBlend: 0.58,
};

const WORK_SIZE = 420;
const BODY_SKIN = 2;
const FACE = 3;
// Belts, straps and heavy pieces come out as accessories, and they need hiding too
const isOutfit = (cls: number) => cls === 4 || cls === 5;

/** The part of the body the piece has to hide, as a polygon in 0..1 coordinates. */
function bodyArea(type: string, a: BodyAnchors): NormPoint[] | null {
  const widen = (l: NormPoint, r: NormPoint, by: number): [NormPoint, NormPoint] => {
    const dx = (r.x - l.x) * by;
    const dy = (r.y - l.y) * by;
    return [
      { ...l, x: l.x - dx, y: l.y - dy },
      { ...r, x: r.x + dx, y: r.y + dy },
    ];
  };
  if (type === 'cap' || type === 'skate') return null;
  if (type === 'pants') {
    const [hl, hr] = widen(a.hipL, a.hipR, 0.4);
    const [al, ar] = widen(a.ankleL, a.ankleR, 0.3);
    return [hl, hr, ar, al];
  }
  const [sl, sr] = widen(a.shoulderL, a.shoulderR, 0.16);
  const [hl, hr] = widen(a.hipL, a.hipR, 0.7);
  // Joints sit inside the body: the shoulder seam is above them and the hem below
  const along = (from: NormPoint, to: NormPoint, by: number) => ({ ...from, y: from.y + (from.y - to.y) * by });
  return [
    along(sl, a.hipL, 0.13),
    along(sr, a.hipR, 0.13),
    along(hr, a.shoulderR, 0.14),
    along(hl, a.shoulderL, 0.14),
  ];
}

/**
 * Transfers less of the photo's light when the clothes in it have a print or strong pattern,
 * which would show through the new piece, and more when they are smooth.
 */
function pickShade(person: HTMLImageElement, wanted: Uint8Array, w: number, h: number): number {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_FIT.shadowBlend;
  const lum = (blur: number) => {
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(person, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    return (i: number) => (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
  };
  const fine = lum(1);
  const broad = lum(10);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < wanted.length; i++) {
    if (!wanted[i]) continue;
    sum += (fine(i) - broad(i)) ** 2;
    n++;
  }
  if (!n) return DEFAULT_FIT.shadowBlend;
  const contrast = Math.sqrt(sum / n);
  return Math.min(0.78, Math.max(0.3, 0.035 / Math.max(0.02, contrast)));
}

/** Widens each sleeve until it covers the arm in the photo, which may be thicker than the model's. */
function fitSleeves(
  ctx: CanvasRenderingContext2D,
  classes: Uint8Array,
  { anchors: a }: PersonAnalysis,
  garment: GarmentSource,
  type: string,
  fit: GarmentFit
): [number, number] {
  const { width: w, height: h } = ctx.canvas;
  const long = garment.longSleeves ?? (type === 'hoodie' || type === 'jacket');
  const span = Math.hypot((a.shoulderR.x - a.shoulderL.x) * w, (a.shoulderR.y - a.shoulderL.y) * h);
  const arms = [
    [a.shoulderL, a.elbowL, a.wristL],
    [a.shoulderR, a.elbowR, a.wristR],
  ].map(([shoulder, elbow, wrist]) => {
    const towards = (from: NormPoint, to: NormPoint, t: number) => ({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    });
    const end = long ? towards(elbow, wrist, 0.7) : towards(shoulder, elbow, 0.45);
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = span * 0.7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulder.x * w, shoulder.y * h);
    if (long) ctx.lineTo(elbow.x * w, elbow.y * h);
    ctx.lineTo(end.x * w, end.y * h);
    ctx.stroke();
    ctx.restore();
    return ctx.getImageData(0, 0, w, h).data;
  });
  const best: [number, number] = [1, 1];
  const bestCost = [Infinity, Infinity];
  for (let scale = 1; scale <= 2.21; scale += 0.1) {
    ctx.clearRect(0, 0, w, h);
    drawGarmentLayer(ctx, garment, a, type, { ...fit, sleeveScale: [scale, scale] });
    const d = ctx.getImageData(0, 0, w, h).data;
    arms.forEach((near, side) => {
      let total = 1;
      let missed = 0;
      let spill = 0;
      for (let i = 0; i < classes.length; i++) {
        if (near[i * 4 + 3] < 128) continue;
        const on = d[i * 4 + 3] > 127;
        if (classes[i] === BODY_SKIN || isOutfit(classes[i])) {
          total++;
          if (!on) missed++;
        } else if (on && classes[i] === 0) spill++;
      }
      // Background past the arm is trimmed later by the body outline, a bare arm is not
      const cost = (missed + spill * 0.2) / total + (scale - 1) * 0.03;
      if (cost < bestCost[side]) {
        bestCost[side] = cost;
        best[side] = scale;
      }
    });
  }
  // On a raised arm the outside of the sleeve is its top: extra room there would stand up as a point
  const hangs = (shoulder: NormPoint, elbow: NormPoint) =>
    (elbow.y - shoulder.y) * h > Math.abs(elbow.x - shoulder.x) * w * 0.6;
  return [hangs(a.shoulderL, a.elbowL) ? best[0] : 1, hangs(a.shoulderR, a.elbowR) ? best[1] : 1];
}

/** Tries fits on a small copy and keeps the one that best hides the clothes in the photo. */
export function findBestFit(
  person: HTMLImageElement,
  analysis: PersonAnalysis,
  garment: GarmentSource,
  modelType: string
): GarmentFit {
  const { anchors, maskClasses, maskWidth: mw, maskHeight: mh } = analysis;
  const type = (modelType || 'tshirt').toLowerCase();
  const area = bodyArea(type, anchors);
  if (!anchors.detectedPose || !maskClasses || !mw || !mh || !area) return DEFAULT_FIT;

  const scale = WORK_SIZE / Math.max(analysis.width, analysis.height);
  const w = Math.max(1, Math.round(analysis.width * scale));
  const h = Math.max(1, Math.round(analysis.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_FIT;

  ctx.beginPath();
  area.forEach((p, i) => (i ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h)));
  ctx.closePath();
  ctx.fill();
  const inside = ctx.getImageData(0, 0, w, h).data;

  const classes = new Uint8Array(w * h);
  const wanted = new Uint8Array(w * h);
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      classes[i] = maskClasses[Math.floor((y / h) * mh) * mw + Math.floor((x / w) * mw)];
      // Bare skin counts for tops: someone shirtless is dressed by the shape of the body itself
      const bare =
        classes[i] === BODY_SKIN && type !== 'pants' && !isInNeckOpening(x / w, y / h, anchors, w / h, 0);
      if ((isOutfit(classes[i]) || bare) && inside[i * 4 + 3] > 127) {
        wanted[i] = 1;
        total++;
      }
    }
  }
  if (total < w * h * 0.01) return DEFAULT_FIT;

  const cost = (fit: GarmentFit): number => {
    ctx.clearRect(0, 0, w, h);
    drawGarmentLayer(ctx, garment, anchors, type, fit);
    const d = ctx.getImageData(0, 0, w, h).data;
    let missed = 0;
    let spill = 0;
    let face = 0;
    for (let i = 0; i < classes.length; i++) {
      const on = d[i * 4 + 3] > 127;
      if (wanted[i] && !on) missed++;
      else if (on && classes[i] === 0) spill++;
      else if (on && classes[i] === FACE) face++;
    }
    // Staying near the natural fit settles ties, so a piece is never stretched for nothing
    const drift =
      Math.abs(fit.widthScale - DEFAULT_FIT.widthScale) * 0.12 +
      Math.abs(fit.lengthScale - DEFAULT_FIT.lengthScale) * 0.12 +
      Math.abs(fit.verticalOffset) * 1;
    return (missed + spill * 0.3 + face * 1.5) / total + drift;
  };

  let best = DEFAULT_FIT;
  let bestCost = cost(best);
  // Width and height depend on each other, so a coarse grid avoids stopping at the first small gain
  for (const widthScale of [1.04, 1.14, 1.24]) {
    for (const verticalOffset of [-0.032, -0.016, 0]) {
      const next = { ...DEFAULT_FIT, widthScale, verticalOffset };
      const nextCost = cost(next);
      if (nextCost < bestCost) {
        best = next;
        bestCost = nextCost;
      }
    }
  }
  const limits = { widthScale: [0.98, 1.36], lengthScale: [0.98, 1.28], verticalOffset: [-0.04, 0.04] };
  const steps = { widthScale: 0.06, lengthScale: 0.08, verticalOffset: 0.008 };
  for (let round = 0; round < 3; round++) {
    for (const key of ['widthScale', 'lengthScale', 'verticalOffset'] as const) {
      for (const dir of [1, -1]) {
        let moved = false;
        for (;;) {
          const value = best[key] + (dir * steps[key]) / 2 ** round;
          if (value < limits[key][0] || value > limits[key][1]) break;
          const next = { ...best, [key]: value };
          const nextCost = cost(next);
          if (nextCost >= bestCost) break;
          best = next;
          bestCost = nextCost;
          moved = true;
        }
        if (moved) break;
      }
    }
  }
  if (garment.parts.length > 1) {
    best = { ...best, sleeveScale: fitSleeves(ctx, classes, analysis, garment, type, best) };
  }
  return { ...best, shadowBlend: pickShade(person, wanted, w, h) };
}
