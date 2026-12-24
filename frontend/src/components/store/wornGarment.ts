import { analyzePersonInPhoto, BodyAnchors, drawTexturedTriangle, GarmentSource, NormPoint } from './bodyTryOnEngine';
import { GarmentRequest, loadSides } from './garmentFactory';
import { disposeThreeGroup } from './garment3d';
import { dressTop, FitPoint, GarmentPart } from './garmentFit';
import { buildGarmentMold, GarmentSides } from './garmentMold';
import { loadSidesFromPhotos } from './photoTo3DGarment';

/**
 * Tops photographed on a person.
 *
 * Such a photo cannot be sewn into a mold, but it can still be worn: the clothing pixels are cut out
 * (no face, hair, hands or trousers) and described with the same rings a mold has, measured along the
 * model's own skeleton. The fitting room then moves them joint by joint onto the customer.
 */
type Ring = GarmentPart['rings'][number];

const CLOTHES = 4;
const ACCESSORIES = 5;
/** How far above the shoulders a high collar can reach, in shoulder widths. */
const COLLAR = 0.46;

interface WornTop {
  front: GarmentSource;
  /** Null when there is no usable photo of the back. */
  back: GarmentSource | null;
  flat?: Promise<GarmentSides | null>;
}

const cache = new WeakMap<GarmentSides, Promise<WornTop | null>>();

async function cutBothSides(req: GarmentRequest): Promise<WornTop | null> {
  const modelType = (req.modelType || 'tshirt').toLowerCase();
  if (!['tshirt', 'hoodie', 'jacket'].includes(modelType)) return null;
  const sides = await loadSides({ ...req, modelType });
  if (!sides) return null;
  let pending = cache.get(sides);
  if (!pending) {
    pending = (async () => {
      const mold = buildGarmentMold(sides, modelType);
      if (mold) {
        disposeThreeGroup(mold.group);
        return null;
      }
      const front = await cutWornTop(sides.frontTexture, sides.silhouette);
      if (!front) return null;
      // The back texture is registered to the front outline seen from behind, so the front's joints
      // hold for it too: poses read from someone's back are often wrong
      const back = req.backImageUrl
        ? await cutWornTop(sides.backTexture, mirror(sides.silhouette), seenFromBehind(front.anchors))
        : null;
      return { front, back };
    })();
    cache.set(sides, pending);
    pending.catch(() => cache.delete(sides));
  }
  return pending;
}

/** The same body seen from the other side. */
function seenFromBehind(a: BodyAnchors): BodyAnchors {
  const flip = (p: NormPoint): NormPoint => ({ ...p, x: 1 - p.x });
  return {
    ...a,
    shoulderL: flip(a.shoulderR),
    shoulderR: flip(a.shoulderL),
    elbowL: flip(a.elbowR),
    elbowR: flip(a.elbowL),
    wristL: flip(a.wristR),
    wristR: flip(a.wristL),
    hipL: flip(a.hipR),
    hipR: flip(a.hipL),
  };
}

/** Resolves to null when the photo is of the garment alone, or when no top can be cut out of it. */
export async function wornTopFor(req: GarmentRequest): Promise<GarmentSource | null> {
  return (await cutBothSides(req))?.front ?? null;
}

/**
 * Lays a top photographed on a person out flat, arms open, as if it had been taken off: from there it
 * is an ordinary product photo and our molds can sew it into a piece that turns all the way around.
 */
export async function layOutWornTop(req: GarmentRequest): Promise<GarmentSides | null> {
  const worn = await cutBothSides(req);
  if (!worn) return null;
  worn.flat ??= loadSidesFromPhotos(
    layFlat(worn.front),
    worn.back ? layFlat(worn.back) : undefined,
    req.accentColor || '#FF2E4C'
  );
  return worn.flat;
}

function layFlat(source: GarmentSource): string {
  const { canvas, ctx } = newCanvas(1100, 1000);
  const span = 300;
  const y = 210;
  const [l, r] = [550 - span / 2, 550 + span / 2];
  const arm = (kind: GarmentPart['kind'], x: number, side: -1 | 1) => {
    const own = source.parts.find((p) => p.kind === kind)?.worn;
    const scale = span / (own?.span ?? span);
    // The part starts above the joint, so its upper length already counts the shoulder cap
    const upper = (own?.arm?.upper ?? span) * scale;
    const fore = (own?.arm?.fore ?? span * 0.8) * scale;
    const at = (d: number) => ({ x: x + side * Math.sin(0.62) * d, y: y + Math.cos(0.62) * d });
    return { elbow: at(upper), wrist: at(upper + fore) };
  };
  const left = arm('sleeveL', l, -1);
  const right = arm('sleeveR', r, 1);
  dressTop(
    ctx,
    source.parts,
    {
      shoulderL: { x: l, y },
      shoulderR: { x: r, y },
      elbowL: left.elbow,
      elbowR: right.elbow,
      wristL: left.wrist,
      wristR: right.wrist,
      hipL: { x: l, y: y + span * 1.5 },
      hipR: { x: r, y: y + span * 1.5 },
    },
    { widthScale: 1, lengthScale: 1 },
    drawTexturedTriangle
  );
  return canvas.toDataURL();
}

async function cutWornTop(
  texture: HTMLCanvasElement,
  silhouette: HTMLCanvasElement,
  knownAnchors?: BodyAnchors
): Promise<(GarmentSource & { anchors: BodyAnchors }) | null> {
  const W = texture.width;
  const H = texture.height;

  const figure = newCanvas(W, H);
  figure.ctx.drawImage(silhouette, 0, 0, W, H);
  figure.ctx.globalCompositeOperation = 'source-in';
  figure.ctx.drawImage(texture, 0, 0);

  // The models expect a photo: put the figure on a neutral wall, with some room around it
  const pad = Math.round(Math.max(W, H) * 0.08);
  const wall = newCanvas(W + pad * 2, H + pad);
  wall.ctx.fillStyle = '#d6d6d6';
  wall.ctx.fillRect(0, 0, wall.canvas.width, wall.canvas.height);
  wall.ctx.drawImage(figure.canvas, pad, pad);
  const img = new Image();
  img.src = wall.canvas.toDataURL();
  await img.decode();
  const analysis = await analyzePersonInPhoto(img);
  const { maskClasses, maskWidth, maskHeight } = analysis;
  const anchors = knownAnchors ?? analysis.anchors;
  if (!anchors.detectedPose || !maskClasses) return null;

  // Loose hair is often read as an accessory: above the lower collar only real fabric counts
  const collarY =
    ((anchors.shoulderL.y + anchors.shoulderR.y) / 2) * wall.canvas.height -
    pad -
    Math.abs(anchors.shoulderR.x - anchors.shoulderL.x) * wall.canvas.width * 0.3;
  const isCloth = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const my = Math.min(maskHeight - 1, Math.floor(((y + pad) / wall.canvas.height) * maskHeight));
    for (let x = 0; x < W; x++) {
      const mx = Math.min(maskWidth - 1, Math.floor(((x + pad) / wall.canvas.width) * maskWidth));
      const c = maskClasses[my * maskWidth + mx];
      if (c === CLOTHES || (c === ACCESSORIES && y > collarY)) isCloth[y * W + x] = 255;
    }
  }
  const cut = newCanvas(W, H);
  const alpha = cut.ctx.createImageData(W, H);
  // The outermost pixels carry the light of the studio wall: leave them out
  const rim = Math.max(1, Math.round(W / 115));
  for (let y = rim; y < H - rim; y++) {
    for (let x = rim; x < W - rim; x++) {
      const i = y * W + x;
      if (isCloth[i] && isCloth[i - rim] && isCloth[i + rim] && isCloth[i - rim * W] && isCloth[i + rim * W]) {
        alpha.data[i * 4 + 3] = 255;
      }
    }
  }
  const hard = newCanvas(W, H);
  hard.ctx.putImageData(alpha, 0, 0);
  cut.ctx.filter = 'blur(1.5px)';
  cut.ctx.drawImage(hard.canvas, 0, 0);
  cut.ctx.filter = 'none';
  cut.ctx.globalCompositeOperation = 'source-in';
  cut.ctx.drawImage(figure.canvas, 0, 0);

  const figurePixels = figure.ctx.getImageData(0, 0, W, H).data;
  const cloth = (x: number, y: number) => {
    const [ix, iy] = [Math.round(x), Math.round(y)];
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return false;
    const i = iy * W + ix;
    return isCloth[i] > 0 && figurePixels[i * 4 + 3] > 96;
  };
  const brightness = (x: number, y: number) => {
    const i = (Math.round(y) * W + Math.round(x)) * 4;
    return (figurePixels[i] + figurePixels[i + 1] + figurePixels[i + 2]) / 3;
  };
  const px = (p: NormPoint): FitPoint => ({
    x: p.x * wall.canvas.width - pad,
    y: p.y * wall.canvas.height - pad,
  });

  const [sL, sR] = [px(anchors.shoulderL), px(anchors.shoulderR)];
  const shoulders = { x: (sL.x + sR.x) / 2, y: (sL.y + sR.y) / 2 };
  const span = Math.hypot(sR.x - sL.x, sR.y - sL.y);
  const hipY = (px(anchors.hipL).y + px(anchors.hipR).y) / 2;
  if (span < W * 0.12 || hipY - shoulders.y < span * 0.6) return null;

  const arms = [
    { joint: sL, elbow: px(anchors.elbowL), wrist: px(anchors.wristL), side: -1 as const },
    { joint: sR, elbow: px(anchors.elbowR), wrist: px(anchors.wristR), side: 1 as const },
  ];
  const torsoRings = measureTorso(cloth, brightness, shoulders, span, hipY, arms, H);
  if (!torsoRings) return null;
  // The torso moves as one piece, so its outline is cut into the image and two rings carry it:
  // every extra strip would leave a faint line across the fabric
  const half =
    Math.max(...torsoRings.map((r) => Math.max(shoulders.x - r.left.x, r.right.x - shoulders.x))) + 2;
  const box = { l: shoulders.x - half, r: shoulders.x + half };
  const body = clipToRings(cut.canvas, torsoRings);
  // Whatever goes on above the collar is hair: fade it out instead of cutting it with a ruler
  const bodyCtx = body.getContext('2d');
  if (bodyCtx) {
    const top = shoulders.y - span * COLLAR;
    const fade = bodyCtx.createLinearGradient(0, top, 0, top + span * 0.08);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    bodyCtx.globalCompositeOperation = 'destination-in';
    bodyCtx.fillStyle = fade;
    bodyCtx.fillRect(0, 0, W, H);
  }
  // An arm hanging in front hides one flank: complete it with the other one
  const whole = newCanvas(W, H);
  whole.ctx.translate(shoulders.x * 2, 0);
  whole.ctx.scale(-1, 1);
  whole.ctx.drawImage(body, 0, 0);
  whole.ctx.resetTransform();
  whole.ctx.drawImage(body, 0, 0);
  const torso: GarmentPart = {
    kind: 'torso',
    canvas: whole.canvas,
    rings: [torsoRings[0], torsoRings[torsoRings.length - 1]].map(({ left: { y } }) => ({
      left: { x: box.l, y },
      right: { x: box.r, y },
    })),
    shoulderRing: 0,
    worn: { shoulders, span },
  };

  const sleeves = arms.map((arm) => {
    const sleeve = measureSleeve(cloth, arm, span);
    return sleeve && { ...sleeve, canvas: clipToRings(cut.canvas, sleeve.rings), rings: thinOut(sleeve.rings) };
  });
  const parts: GarmentPart[] = [torso];
  sleeves.forEach((own, i) => {
    const other = sleeves[1 - i];
    const kind = i === 0 ? 'sleeveL' : 'sleeveR';
    if (other?.straight && !own?.straight) {
      // A raised or folded arm hides half its sleeve: borrow the one from the other side
      const flip = (p: FitPoint) => ({ x: W - p.x, y: p.y });
      parts.push({
        kind,
        canvas: mirror(other.canvas),
        rings: other.rings.map((r) => ({ left: flip(r.left), right: flip(r.right) })),
        shoulderRing: 0,
        worn: { shoulders: flip(shoulders), span, arm: other.arm },
      });
    } else if (own) {
      parts.push({ kind, canvas: own.canvas, rings: own.rings, shoulderRing: 0, worn: { shoulders, span, arm: own.arm } });
    }
  });
  return {
    anchors,
    canvas: cut.canvas,
    parts,
    longSleeves: sleeves.some((s) => s?.long),
  };
}

/** Keeps only the pixels inside the outline the rings draw. */
function clipToRings(source: HTMLCanvasElement, rings: Ring[]): HTMLCanvasElement {
  const { canvas, ctx } = newCanvas(source.width, source.height);
  ctx.beginPath();
  for (const { left } of rings) ctx.lineTo(left.x, left.y);
  for (const { right } of [...rings].reverse()) ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(source, 0, 0);
  return canvas;
}

const thinOut = (rings: Ring[]) =>
  rings.filter((_, i) => i % 3 === 0 || i === rings.length - 1);

interface Arm {
  joint: FitPoint;
  elbow: FitPoint;
  wrist: FitPoint;
  side: -1 | 1;
}

function measureTorso(
  cloth: (x: number, y: number) => boolean,
  brightness: (x: number, y: number) => number,
  shoulders: FitPoint,
  span: number,
  hipY: number,
  arms: Arm[],
  height: number
): Ring[] | null {
  const armpitY = shoulders.y + span * 0.34;
  const length = hipY - shoulders.y;
  const edge = (y: number, arm: Arm): number => {
    const { side, joint, elbow, wrist } = arm;
    // Above the shoulders only the collar belongs to the torso
    let limit = Math.abs(joint.x - shoulders.x) + span * 0.12;
    if (y < shoulders.y) {
      const up = Math.min(1, (shoulders.y - y) / (span * 0.2));
      limit += (span * 0.3 - limit) * up;
    }
    if (y >= shoulders.y && y <= armpitY) limit = span * 0.85;
    if (y > armpitY) {
      limit = span * 0.85;
      const hand = wrist.y > elbow.y && y > wrist.y ? wrist.x : null;
      const bone = hand ?? boneX(y, joint, elbow, wrist);
      if (bone !== null) limit = Math.min(limit, (bone - shoulders.x) * side - span * 0.13);
      limit = Math.max(limit, span * 0.3);
    }
    let reach = 0;
    let gap = 0;
    for (let d = 0; d <= limit; d++) {
      if (cloth(shoulders.x + side * d, y)) {
        reach = d;
        gap = 0;
      } else if (++gap > span * 0.05 && y > armpitY) {
        break;
      }
    }
    return reach;
  };

  const hem = findHem(cloth, brightness, shoulders.x, span, hipY, length, height);

  // Right under a raised arm the outline still holds sleeve: the ribs below tell the real width
  const ribsY = armpitY + span * 0.3;
  const ribs = arms.map((arm) => edge(ribsY, arm) * 1.06);
  const side = (y: number, i: 0 | 1) => {
    const reach = edge(y, arms[i]);
    if (y >= ribsY || y < shoulders.y) return reach;
    // From the shoulder seam to the armpit the outline slopes in one line, with no step between them
    const seam = Math.abs(arms[i].joint.x - shoulders.x) + span * 0.12;
    const t = Math.min(1, (y - shoulders.y) / (armpitY - shoulders.y));
    return Math.min(reach, seam + (ribs[i] - seam) * t);
  };

  const rings: Ring[] = [];
  const top = shoulders.y - span * COLLAR;
  const count = 34;
  for (let i = 0; i <= count; i++) {
    const y = top + ((hem - top) * i) / count;
    const [l, r] = [side(y, 0), side(y, 1)];
    if (l + r < span * 0.12) {
      if (rings.length) return null;
      continue;
    }
    rings.push({ left: { x: shoulders.x - l - 1, y }, right: { x: shoulders.x + r + 1, y } });
  }
  return rings.length > count * 0.6 ? rings : null;
}

/**
 * Row where the top ends. Shirt and trousers are both clothing to the model and are often equally
 * wide, so look for the seam itself: the strongest edge across the fabric a little below the hips.
 */
function findHem(
  cloth: (x: number, y: number) => boolean,
  brightness: (x: number, y: number) => number,
  centerX: number,
  span: number,
  hipY: number,
  length: number,
  height: number
): number {
  const expected = hipY + length * 0.18;
  const step = Math.max(1, Math.round(span * 0.012));
  const reach = step * 2;
  let hem = expected;
  let best = 0;
  for (let y = Math.round(hipY + length * 0.03); y < Math.min(height - reach, hipY + length * 0.42); y++) {
    let sum = 0;
    let count = 0;
    for (let x = centerX - span * 0.55; x <= centerX + span * 0.55; x += step) {
      if (!cloth(x, y - reach) || !cloth(x, y + reach)) continue;
      sum += Math.min(60, Math.abs(brightness(x, y + reach) - brightness(x, y - reach)));
      count++;
    }
    const far = (y - expected) / (length * 0.16);
    const score = count > 10 ? (sum / count) * Math.exp(-far * far * 0.5) : 0;
    if (score > best) {
      best = score;
      hem = y;
    }
  }
  return Math.min(hem, height - 1);
}

/** X of the arm at a given height, or null where the arm does not pass. */
function boneX(y: number, ...points: FitPoint[]): number | null {
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y) && a.y !== b.y) {
      return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
    }
  }
  return null;
}

function measureSleeve(
  cloth: (x: number, y: number) => boolean,
  arm: Arm,
  span: number
): { rings: Ring[]; straight: boolean; long: boolean; arm: { upper: number; fore: number } } | null {
  const { joint, elbow, wrist, side } = arm;
  const upperLen = Math.hypot(elbow.x - joint.x, elbow.y - joint.y);
  const foreLen = Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y);
  if (upperLen < span * 0.2 || foreLen < 1) return null;
  const upper = { x: (elbow.x - joint.x) / upperLen, y: (elbow.y - joint.y) / upperLen };
  const fore = { x: (wrist.x - elbow.x) / foreLen, y: (wrist.y - elbow.y) / foreLen };
  const cosBend = upper.x * fore.x + upper.y * fore.y;

  const rings: Ring[] = [];
  const step = span * 0.07;
  let reach = 0;
  // Start above the joint, where the shoulder cap begins
  const cap = span * 0.14;
  for (let along = -cap; along <= upperLen + foreLen; along += step) {
    const onFore = along > upperLen;
    const from = onFore ? elbow : joint;
    const dir = onFore ? fore : upper;
    const rest = onFore ? along - upperLen : along;
    const c = { x: from.x + dir.x * rest, y: from.y + dir.y * rest };
    // Turn the ring gradually through the elbow
    const k = Math.max(0, Math.min(1, (along - upperLen) / (span * 0.3) + 0.5));
    const tx = upper.x + (fore.x - upper.x) * k;
    const ty = upper.y + (fore.y - upper.y) * k;
    const tl = Math.hypot(tx, ty) || 1;
    // Outer side of the arm, away from the body when it hangs
    const out = { x: (ty / tl) * side, y: (-tx / tl) * side };
    const measure = (sign: 1 | -1, max: number) => {
      let last = 0;
      for (let d = 0; d <= max; d++) {
        if (cloth(c.x + out.x * d * sign, c.y + out.y * d * sign)) last = d;
        else if (d - last > span * 0.04) break;
      }
      return last;
    };
    const outer = measure(1, span * 0.32);
    const inner = measure(-1, span * 0.17);
    if (outer + inner < span * 0.08) {
      if (along > span * 0.2) break;
      continue;
    }
    reach = along;
    rings.push({
      left: { x: c.x + out.x * (outer + 1), y: c.y + out.y * (outer + 1) },
      right: { x: c.x - out.x * (inner + 1), y: c.y - out.y * (inner + 1) },
    });
  }
  if (rings.length < 4) return null;
  return {
    rings,
    straight: cosBend > 0.64 && upper.y > 0.5,
    arm: { upper: upperLen + cap, fore: foreLen },
    long: reach > upperLen + foreLen * 0.4,
  };
}

/** Flips the image; `x` becomes `width - x`. */
function mirror(source: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, ctx } = newCanvas(source.width, source.height);
  ctx.translate(source.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D indisponível');
  return { canvas, ctx };
}
