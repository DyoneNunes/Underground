import * as THREE from 'three';
import {
  FilesetResolver,
  ImageSegmenter,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import { disposeThreeGroup } from './garment3d';
import { detectGarmentTorsoBounds } from './photoTo3DGarment';
import { createGarment, GarmentRequest } from './garmentFactory';
import { wornTopFor } from './wornGarment';
import { captureParts, dressTop, GarmentPart } from './garmentFit';

export interface NormPoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface BodyAnchors {
  detectedPose: boolean;
  hasSegmentation: boolean;
  // Normalized [0..1] in image coordinates (left/right sorted by image X)
  neck: NormPoint;
  shoulderL: NormPoint;
  shoulderR: NormPoint;
  elbowL: NormPoint;
  elbowR: NormPoint;
  wristL: NormPoint;
  wristR: NormPoint;
  hipL: NormPoint;
  hipR: NormPoint;
  kneeL: NormPoint;
  kneeR: NormPoint;
  ankleL: NormPoint;
  ankleR: NormPoint;
  headCenter: NormPoint;
  headWidth: number;
  headTiltRad: number;
  yawRad: number;
}

export interface PersonAnalysis {
  width: number;
  height: number;
  anchors: BodyAnchors;
  maskWidth: number;
  maskHeight: number;
  /** Multiclass IDs: 0=bg, 1=hair, 2=body-skin, 3=face-skin, 4=clothes, 5=accessories */
  maskClasses: Uint8Array | null;
  ambientRgb: [number, number, number];
}

export interface TryOnFitOptions {
  sourceMode: '3d' | 'photo';
  widthScale: number;      // 0.8 .. 1.45
  lengthScale: number;     // 0.8 .. 1.4
  verticalOffset: number;  // -0.12 .. 0.12
  sleeveScale?: [left: number, right: number]; // 1 .. 2.2
  shadowBlend: number;     // 0 .. 1
  bgRemoveStrength: number; // 0 .. 1 (for 'photo' mode)
  opacity: number;         // 0.7 .. 1
}

let visionPromise: Promise<{
  pose: PoseLandmarker;
  segmenter: ImageSegmenter;
}> | null = null;

const VISION_MAX_SIDE = 768;

/** Draws the photo at the size the vision models work with, over `background` if it is transparent. */
export function downscaleForVision(img: HTMLImageElement, background?: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, VISION_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export async function getVisionModels() {
  if (!visionPromise) {
    visionPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');

      let pose: PoseLandmarker;
      try {
        pose = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/pose_landmarker_lite.task',
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          numPoses: 1,
        });
      } catch {
        pose = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/pose_landmarker_lite.task',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numPoses: 1,
        });
      }

      let segmenter: ImageSegmenter;
      try {
        segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/selfie_multiclass_256x256.tflite',
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch {
        segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/selfie_multiclass_256x256.tflite',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      }

      return { pose, segmenter };
    })().catch((err) => {
      visionPromise = null;
      throw err;
    });
  }
  return visionPromise;
}

export function getDefaultBodyAnchors(): BodyAnchors {
  return {
    detectedPose: false,
    hasSegmentation: false,
    neck: { x: 0.5, y: 0.31 },
    shoulderL: { x: 0.35, y: 0.35 },
    shoulderR: { x: 0.65, y: 0.35 },
    elbowL: { x: 0.28, y: 0.52 },
    elbowR: { x: 0.72, y: 0.52 },
    wristL: { x: 0.26, y: 0.66 },
    wristR: { x: 0.74, y: 0.66 },
    hipL: { x: 0.38, y: 0.68 },
    hipR: { x: 0.62, y: 0.68 },
    kneeL: { x: 0.4, y: 0.84 },
    kneeR: { x: 0.6, y: 0.84 },
    ankleL: { x: 0.41, y: 0.96 },
    ankleR: { x: 0.59, y: 0.96 },
    headCenter: { x: 0.5, y: 0.16 },
    headWidth: 0.18,
    headTiltRad: 0,
    yawRad: 0,
  };
}

function clamp01(v: number) {
  return Math.max(0.01, Math.min(0.99, v));
}

/** Limbs often end outside the photo: pulling them to its edge would bend arms and legs that are not bent. */
function limb(v: number) {
  return Math.max(-1, Math.min(2.5, v));
}

function sortImgPair(a: NormPoint, b: NormPoint): [NormPoint, NormPoint] {
  return a.x <= b.x ? [a, b] : [b, a];
}

/** From behind or sideways the detector often squeezes the shoulders together: that pose cannot be dressed. */
function shouldersMatchBody(a: BodyAnchors, mask: Uint8Array, w: number, h: number): boolean {
  const row = Math.min(h - 1, Math.round(((a.shoulderL.y + a.shoulderR.y) / 2) * h));
  let body = 0;
  for (let x = 0; x < w; x++) {
    const cls = mask[row * w + x];
    if (cls === 2 || cls === 4 || cls === 5) body++;
  }
  return body / w < Math.abs(a.shoulderR.x - a.shoulderL.x) * 3.2;
}

export async function analyzePersonInPhoto(img: HTMLImageElement): Promise<PersonAnalysis> {
  const width = img.naturalWidth || img.width || 800;
  const height = img.naturalHeight || img.height || 1000;
  let anchors = getDefaultBodyAnchors();
  let maskWidth = 0;
  let maskHeight = 0;
  let maskClasses: Uint8Array | null = null;

  // Sample average ambient color in center-torso zone
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 64;
  const sCtx = sampleCanvas.getContext('2d');
  let ambientRgb: [number, number, number] = [225, 220, 215];
  if (sCtx) {
    sCtx.drawImage(img, 0, 0, 64, 64);
    const px = sCtx.getImageData(16, 16, 32, 32).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const count = px.length / 4;
    for (let i = 0; i < px.length; i += 4) {
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
    }
    ambientRgb = [r / count, g / count, b / count];
  }

  try {
    const { pose, segmenter } = await getVisionModels();

    // Landmarks and mask are normalized, so a reduced copy gives the same result: phone photos have
    // 12 MP and the mask comes back at input resolution.
    const input = downscaleForVision(img);
    const poseResult = pose.detect(input);
    const lm = poseResult.landmarks?.[0];
    if (lm && lm.length >= 29) {
      const nose = lm[0];
      const earA = lm[7];
      const earB = lm[8];
      const [shoulderL, shoulderR] = sortImgPair(lm[11], lm[12]);
      const [elbowL, elbowR] = sortImgPair(lm[13], lm[14]);
      const [wristL, wristR] = sortImgPair(lm[15], lm[16]);
      const [hipL, hipR] = sortImgPair(lm[23], lm[24]);
      const [kneeL, kneeR] = sortImgPair(lm[25], lm[26]);
      const [ankleL, ankleR] = sortImgPair(lm[27], lm[28]);

      const midShoulderX = (shoulderL.x + shoulderR.x) / 2;
      const midShoulderY = (shoulderL.y + shoulderR.y) / 2;
      // Landmarks are normalized per axis: measured in widths, then turned into heights where needed
      const aspect = width / Math.max(1, height);
      const shoulderSpan = Math.hypot(
        shoulderR.x - shoulderL.x,
        (shoulderR.y - shoulderL.y) / aspect
      );

      // Collar sits slightly above mid-shoulder toward the nose/chin
      const neckY = midShoulderY - shoulderSpan * 0.18 * aspect;
      const zDiff = (shoulderR.z ?? 0) - (shoulderL.z ?? 0);
      const yawRad = Math.max(-0.75, Math.min(0.75, Math.atan2(zDiff, Math.max(0.14, shoulderSpan)) * 0.85));

      const [earLeft, earRight] = sortImgPair(earA, earB);
      const headWidth = Math.max(0.1, Math.hypot(earRight.x - earLeft.x, earRight.y - earLeft.y) * 1.15);
      const headTiltRad = Math.atan2(earRight.y - earLeft.y, Math.max(0.02, earRight.x - earLeft.x));

      const hipsVisible = (hipL.visibility ?? 0.6) > 0.35 && (hipR.visibility ?? 0.6) > 0.35;
      const torsoHeightEstimate = shoulderSpan * 1.6 * aspect;

      anchors = {
        detectedPose: true,
        hasSegmentation: false,
        neck: { x: clamp01(midShoulderX), y: clamp01(neckY) },
        shoulderL: { x: clamp01(shoulderL.x), y: clamp01(shoulderL.y), z: shoulderL.z },
        shoulderR: { x: clamp01(shoulderR.x), y: clamp01(shoulderR.y), z: shoulderR.z },
        elbowL: { x: limb(elbowL.x), y: limb(elbowL.y) },
        elbowR: { x: limb(elbowR.x), y: limb(elbowR.y) },
        wristL: { x: limb(wristL.x), y: limb(wristL.y) },
        wristR: { x: limb(wristR.x), y: limb(wristR.y) },
        hipL: hipsVisible
          ? { x: limb(hipL.x), y: limb(hipL.y) }
          : { x: clamp01(shoulderL.x + shoulderSpan * 0.08), y: limb(midShoulderY + torsoHeightEstimate) },
        hipR: hipsVisible
          ? { x: limb(hipR.x), y: limb(hipR.y) }
          : { x: clamp01(shoulderR.x - shoulderSpan * 0.08), y: limb(midShoulderY + torsoHeightEstimate) },
        kneeL: { x: limb(kneeL.x), y: limb(kneeL.y) },
        kneeR: { x: limb(kneeR.x), y: limb(kneeR.y) },
        ankleL: { x: limb(ankleL.x), y: limb(ankleL.y) },
        ankleR: { x: limb(ankleR.x), y: limb(ankleR.y) },
        headCenter: {
          x: clamp01(nose.x),
          y: clamp01(nose.y - headWidth * 0.45 * aspect),
        },
        headWidth,
        headTiltRad,
        yawRad,
      };
    }

    const segResult = segmenter.segment(input);
    if (segResult.categoryMask) {
      maskWidth = segResult.categoryMask.width;
      maskHeight = segResult.categoryMask.height;
      const raw = segResult.categoryMask.getAsUint8Array();
      maskClasses = new Uint8Array(raw); // Copy before closing
      anchors.hasSegmentation = true;
      if (anchors.detectedPose && !shouldersMatchBody(anchors, maskClasses, maskWidth, maskHeight)) {
        anchors = { ...getDefaultBodyAnchors(), hasSegmentation: true };
      }
      segResult.categoryMask.close();
    }
    segResult.close();
  } catch (err) {
    console.warn('MediaPipe analysis fallback:', err);
  }

  return {
    width,
    height,
    anchors,
    maskWidth,
    maskHeight,
    maskClasses,
    ambientRgb,
  };
}

/** What gets dressed: the whole piece and, for tops sewn by our molds, its separate parts. */
export interface GarmentSource {
  canvas: HTMLCanvasElement;
  parts: GarmentPart[];
  /** Known only for tops cut from a photo of someone; otherwise the garment type decides. */
  longSleeves?: boolean;
}

/**
 * Renders the 3D garment rotated to match the person's body yaw, tightly cropped to its
 * non-transparent bounds for accurate skeletal mesh warping.
 * Resolves to null when the product photo cannot become a garment.
 */
export async function render3DGarmentSnapshot(
  opts: GarmentRequest & { yawRad: number; tiltRad?: number }
): Promise<GarmentSource | null> {
  const worn = await wornTopFor(opts);
  if (worn) return worn;
  const garment = await createGarment(opts);
  if (!garment) return null;

  const size = 640;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(size, size, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.04, 4.15);

    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    const key = new THREE.DirectionalLight(0xfffaf2, 1.9);
    key.position.set(2.4, 3.8, 4.5);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.95);
    fill.position.set(-2.8, -0.8, 3.2);
    const rim = new THREE.DirectionalLight(0xffffff, 0.65);
    rim.position.set(0, 2.2, -3.5);
    garment.rotation.set(opts.tiltRad ?? 0.04, opts.yawRad, 0);
    scene.add(ambient, key, fill, rim, garment);

    renderer.render(scene, camera);
    // Copy out of the WebGL canvas: its context is released below, and pixels cannot be read from it
    const flat = document.createElement('canvas');
    flat.width = size;
    flat.height = size;
    flat.getContext('2d')?.drawImage(canvas, 0, 0);
    const parts = captureParts(garment, camera, size, () => {
      renderer?.render(scene, camera);
      return canvas;
    });
    return { canvas: trimTransparentCanvas(flat, 8), parts };
  } finally {
    disposeThreeGroup(garment);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}

/**
 * Loads a real product image and removes uniform studio/backdrop colors connected to borders
 * so the garment itself can be warped directly onto the person's photo.
 */
export async function prepareProductPhotoCutout(
  imageUrl: string,
  bgRemoveStrength: number
): Promise<HTMLCanvasElement | null> {
  if (!imageUrl) return null;

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = imageUrl;
  });
  if (!img) return null;

  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  if (bgRemoveStrength <= 0.02) {
    return trimTransparentCanvas(canvas, 4);
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Check if image already has real transparency
  let hasAlpha = false;
  for (let i = 3; i < d.length; i += 16) {
    if (d[i] < 245) {
      hasAlpha = true;
      break;
    }
  }

  if (!hasAlpha) {
    // Sample edge/corner background color
    const samples: [number, number, number][] = [
      [d[0], d[1], d[2]],
      [d[(w - 1) * 4], d[(w - 1) * 4 + 1], d[(w - 1) * 4 + 2]],
      [d[(h - 1) * w * 4], d[(h - 1) * w * 4 + 1], d[(h - 1) * w * 4 + 2]],
      [d[(h * w - 1) * 4], d[(h * w - 1) * 4 + 1], d[(h * w - 1) * 4 + 2]],
    ];
    const bgR = (samples[0][0] + samples[1][0] + samples[2][0] + samples[3][0]) / 4;
    const bgG = (samples[0][1] + samples[1][1] + samples[2][1] + samples[3][1]) / 4;
    const bgB = (samples[0][2] + samples[1][2] + samples[2][2] + samples[3][2]) / 4;

    // Flood-fill from borders so interior matching colors (like a white print on a black shirt) aren't erased!
    const threshold = 18 + bgRemoveStrength * 75;
    const softBand = 22;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const pushIfBg = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      const p = idx * 4;
      const dist = Math.hypot(d[p] - bgR, d[p + 1] - bgG, d[p + 2] - bgB);
      if (dist <= threshold + softBand) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushIfBg(0, y);
      pushIfBg(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const p = idx * 4;
      const dist = Math.hypot(d[p] - bgR, d[p + 1] - bgG, d[p + 2] - bgB);
      if (dist <= threshold) {
        d[p + 3] = 0;
      } else {
        const t = (dist - threshold) / softBand;
        d[p + 3] = Math.round(Math.min(255, Math.max(0, t * 255)));
      }

      if (dist <= threshold + softBand * 0.5) {
        const x = idx % w;
        const y = (idx / w) | 0;
        if (x > 0) pushIfBg(x - 1, y);
        if (x + 1 < w) pushIfBg(x + 1, y);
        if (y > 0) pushIfBg(x, y - 1);
        if (y + 1 < h) pushIfBg(x, y + 1);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return trimTransparentCanvas(canvas, 6);
}

function trimTransparentCanvas(src: HTMLCanvasElement, pad = 4): HTMLCanvasElement {
  const ctx = src.getContext('2d');
  if (!ctx) return src;
  const w = src.width;
  const h = src.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 14) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) return src;

  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);

  const cw = Math.max(1, maxX - minX + 1);
  const ch = Math.max(1, maxY - minY + 1);
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const oCtx = out.getContext('2d');
  oCtx?.drawImage(src, minX, minY, cw, ch, 0, 0, cw, ch);
  return out;
}

interface Pt2D {
  x: number;
  y: number;
}

/**
 * Draws one textured triangle from source (s0,s1,s2) to destination (d0,d1,d2)
 * using an affine transform, with a one pixel bleed to avoid seams between neighbours.
 */
export function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageElementOrCanvas,
  s0: Pt2D,
  s1: Pt2D,
  s2: Pt2D,
  d0: Pt2D,
  d1: Pt2D,
  d2: Pt2D
) {
  const denom = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(denom) < 1e-4) return;

  // Push every edge out by a full pixel so neighbours overlap. Growing from the incenter moves all
  // edges equally; from the centroid, thin triangles barely grew and left light lines on the fabric.
  const la = Math.hypot(d1.x - d2.x, d1.y - d2.y);
  const lb = Math.hypot(d2.x - d0.x, d2.y - d0.y);
  const lc = Math.hypot(d0.x - d1.x, d0.y - d1.y);
  const perimeter = la + lb + lc;
  const area2 = Math.abs((d1.x - d0.x) * (d2.y - d0.y) - (d2.x - d0.x) * (d1.y - d0.y));
  if (area2 < 1e-3) return;
  const cx = (la * d0.x + lb * d1.x + lc * d2.x) / perimeter;
  const cy = (la * d0.y + lb * d1.y + lc * d2.y) / perimeter;
  const grow = 1 + Math.min(1, perimeter / area2);
  const expand = (p: Pt2D): Pt2D => ({ x: cx + (p.x - cx) * grow, y: cy + (p.y - cy) * grow });
  const e0 = expand(d0);
  const e1 = expand(d1);
  const e2 = expand(d2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e0.x, e0.y);
  ctx.lineTo(e1.x, e1.y);
  ctx.lineTo(e2.x, e2.y);
  ctx.closePath();
  ctx.clip();

  const m11 =
    (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / denom;
  const m12 =
    (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / denom;
  const m21 =
    (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / denom;
  const m22 =
    (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / denom;
  const dx =
    (d0.x * (s1.x * s2.y - s2.x * s1.y) +
      d1.x * (s2.x * s0.y - s0.x * s2.y) +
      d2.x * (s0.x * s1.y - s1.x * s0.y)) /
    denom;
  const dy =
    (d0.y * (s1.x * s2.y - s2.x * s1.y) +
      d1.y * (s2.x * s0.y - s0.x * s2.y) +
      d2.y * (s0.x * s1.y - s1.x * s0.y)) /
    denom;

  ctx.transform(m11, m21, m12, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

type CanvasImageElementOrCanvas = HTMLCanvasElement | HTMLImageElement;

function lerpPt(a: Pt2D, b: Pt2D, t: number): Pt2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function bilerpGrid(
  tl: Pt2D,
  tr: Pt2D,
  bl: Pt2D,
  br: Pt2D,
  u: number,
  v: number
): Pt2D {
  const top = lerpPt(tl, tr, u);
  const bot = lerpPt(bl, br, u);
  return lerpPt(top, bot, v);
}

function detectGarmentCollarDepthV(canvas: HTMLCanvasElement): number {
  const w = 96;
  const h = 96;
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d');
  if (!ctx) return 0.08;
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const cx = Math.floor(w / 2);
  for (let y = 0; y < Math.floor(h * 0.35); y++) {
    if (d[(y * w + cx) * 4 + 3] > 80) {
      return y / h;
    }
  }
  return 0.06;
}

/**
 * The part of the neck that shows through a collar: as wide as the neck under the chin and rounded
 * at the bottom, like a neckline. `x` and `y` are normalized.
 */
export function isInNeckOpening(
  x: number,
  y: number,
  anchors: BodyAnchors,
  aspect: number,
  verticalOffset: number
): boolean {
  const { shoulderL, shoulderR, neck } = anchors;
  const span = Math.hypot(shoulderR.x - shoulderL.x, (shoulderR.y - shoulderL.y) / aspect);
  const bottom = neck.y + verticalOffset + span * 0.05 * aspect;
  const height = span * 0.3 * aspect;
  if (y > bottom) return false;
  const k = Math.min(1, (bottom - y) / height);
  return Math.abs(x - neck.x) < span * 0.21 * Math.sqrt(1 - (1 - k) ** 2);
}

/**
 * How the room lights things, as a multiplier per channel: dim photos darken the piece and warm or
 * cold ones tint it. Never above 1, so a well lit photo leaves the product as it is.
 */
function roomLight(img: HTMLImageElement): [number, number, number] {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [1, 1, 1];
  ctx.drawImage(img, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size).data;
  const lums: number[] = [];
  const mean = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    lums.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    for (let c = 0; c < 3; c++) mean[c] += d[i + c];
  }
  lums.sort((a, b) => a - b);
  // Bright but not blown out: a lamp or window in the frame says little about the light on the body
  const bright = lums[Math.floor(lums.length * 0.85)];
  const level = Math.min(1, Math.max(0.55, 0.35 + (bright / 200) * 0.65));
  const top = Math.max(1, ...mean);
  return mean.map((m) => level * (1 - (1 - Math.max(0.6, m / top)) * 0.6)) as [number, number, number];
}

/** Fabric has no sharp points: softens the corners left where straight-edged parts meet. */
function roundCorners(layer: HTMLCanvasElement, anchors: BodyAnchors) {
  const { width: w, height: h } = layer;
  const span = Math.hypot(
    (anchors.shoulderR.x - anchors.shoulderL.x) * w,
    (anchors.shoulderR.y - anchors.shoulderL.y) * h
  );
  const radius = Math.min(16, span * 0.03);
  if (radius < 1) return;
  // Repeating the photo's last rows keeps the blur from eating the piece where the photo ends
  const pad = Math.ceil(radius * 3);
  const mask = document.createElement('canvas');
  mask.width = w + pad * 2;
  mask.height = h + pad * 2;
  const mCtx = mask.getContext('2d', { willReadFrequently: true });
  const ctx = layer.getContext('2d');
  if (!mCtx || !ctx) return;
  const wide = document.createElement('canvas');
  wide.width = mask.width;
  wide.height = mask.height;
  const wCtx = wide.getContext('2d');
  if (!wCtx) return;
  wCtx.drawImage(layer, 0, h - 1, w, 1, pad, pad + h, w, pad);
  wCtx.drawImage(layer, 0, 0, 1, h, 0, pad, pad, h);
  wCtx.drawImage(layer, w - 1, 0, 1, h, pad + w, pad, pad, h);
  wCtx.drawImage(layer, pad, pad);
  mCtx.filter = `blur(${radius}px)`;
  mCtx.drawImage(wide, 0, 0);
  mCtx.filter = 'none';
  const img = mCtx.getImageData(0, 0, mask.width, mask.height);
  for (let i = 3; i < img.data.length; i += 4) {
    img.data[i] = Math.max(0, Math.min(255, (img.data[i] - 112) * 8));
  }
  mCtx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, -pad, -pad);
  ctx.restore();
}

/** Fabric turns away from the camera at its outline: darkens it, which also hides any light rim of the cut-out. */
function shadeEdges(layer: HTMLCanvasElement, cutFromPhoto: boolean) {
  const { width: w, height: h } = layer;
  const ctx = layer.getContext('2d');
  const outside = document.createElement('canvas');
  outside.width = w;
  outside.height = h;
  const oCtx = outside.getContext('2d');
  if (!ctx || !oCtx) return;
  oCtx.fillRect(0, 0, w, h);
  oCtx.globalCompositeOperation = 'destination-out';
  oCtx.drawImage(layer, 0, 0);
  const reach = Math.max(1.5, Math.max(w, h) / 300);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.filter = `blur(${reach}px)`;
  ctx.globalAlpha = cutFromPhoto ? 0.8 : 0.3;
  ctx.drawImage(outside, 0, 0);
  ctx.filter = `blur(${reach * 3}px)`;
  ctx.globalAlpha = cutFromPhoto ? 0.35 : 0.12;
  ctx.drawImage(outside, 0, 0);
  ctx.restore();
}

/** Gives the piece the same grain as the photo, so a clean product shot does not stand out on a webcam picture. */
function addPhotoGrain(layer: HTMLCanvasElement, person: HTMLImageElement) {
  const { width: w, height: h } = layer;
  const ctx = layer.getContext('2d');
  const photo = document.createElement('canvas');
  photo.width = w;
  photo.height = h;
  const pCtx = photo.getContext('2d', { willReadFrequently: true });
  if (!ctx || !pCtx) return;
  pCtx.drawImage(person, 0, 0, w, h);
  const d = pCtx.getImageData(0, 0, w, h).data;
  const lum = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  };
  // Noise is what is left in the flattest blocks of the photo; the others hold real detail
  const block = 12;
  const levels: number[] = [];
  for (let by = 1; by + block < h; by += block) {
    for (let bx = 1; bx + block < w; bx += block) {
      let sum = 0;
      for (let y = by; y < by + block; y += 2) {
        for (let x = bx; x < bx + block; x += 2) {
          const r = lum(x, y) - (lum(x - 1, y) + lum(x + 1, y) + lum(x, y - 1) + lum(x, y + 1)) / 4;
          sum += r * r;
        }
      }
      levels.push(Math.sqrt(sum / 36));
    }
  }
  if (!levels.length) return;
  levels.sort((a, b) => a - b);
  const strength = Math.min(12, levels[Math.floor(levels.length * 0.4)] * 1.4);
  if (strength < 0.8) return;

  const img = ctx.getImageData(0, 0, w, h);
  // Fixed seed: the grain must not flicker when the picture is drawn again
  let seed = 1;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let previous = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (random() + random() + random() - 1.5) * 2 * strength;
    if (img.data[i + 3]) {
      const grain = n * 0.8 + previous * 0.4;
      img.data[i] += grain;
      img.data[i + 1] += grain;
      img.data[i + 2] += grain;
    }
    previous = n;
  }
  ctx.putImageData(img, 0, 0);
}

/** Draws only the piece, placed on the body, with no light or silhouette treatment. */
export function drawGarmentLayer(
  gCtx: CanvasRenderingContext2D,
  garment: GarmentSource,
  anchors: BodyAnchors,
  type: string,
  options: Pick<TryOnFitOptions, 'widthScale' | 'lengthScale' | 'verticalOffset' | 'sleeveScale'>
) {
  const garmentCanvas = garment.canvas;
  const W = gCtx.canvas.width;
  const H = gCtx.canvas.height;
  const toPx = (p: NormPoint): Pt2D => ({
    x: p.x * W,
    y: (p.y + options.verticalOffset) * H,
  });

  const gw = garmentCanvas.width;
  const gh = garmentCanvas.height;

  if (type === 'skate') {
    const hipL = toPx(anchors.hipL);
    const shoulderL = toPx(anchors.shoulderL);
    const shoulderR = toPx(anchors.shoulderR);
    const span = Math.max(50, Math.hypot(shoulderR.x - shoulderL.x, shoulderR.y - shoulderL.y));
    const dw = span * 0.85 * options.widthScale;
    const dh = dw * (gh / Math.max(1, gw)) * options.lengthScale;
    gCtx.save();
    gCtx.translate(hipL.x - span * 0.15, hipL.y);
    gCtx.rotate(-0.18);
    gCtx.drawImage(garmentCanvas, -dw / 2, -dh / 2, dw, dh);
    gCtx.restore();
  } else if (type === 'cap') {
    const hc = toPx(anchors.headCenter);
    const hw = anchors.headWidth * W * 1.22 * options.widthScale;
    const hh = hw * (gh / Math.max(1, gw)) * options.lengthScale;
    gCtx.save();
    gCtx.translate(hc.x, hc.y);
    gCtx.rotate(anchors.headTiltRad);
    gCtx.drawImage(garmentCanvas, -hw / 2, -hh * 0.54, hw, hh);
    gCtx.restore();
  } else if (type === 'pants') {
    const hipL = toPx(anchors.hipL);
    const hipR = toPx(anchors.hipR);
    const ankleL = toPx(anchors.ankleL);
    const ankleR = toPx(anchors.ankleR);

    const hipMid = lerpPt(hipL, hipR, 0.5);
    const hipLen = Math.max(1, Math.hypot(hipR.x - hipL.x, hipR.y - hipL.y));
    const halfHip = Math.max(36, hipLen * 0.68 * options.widthScale);
    const hipDirX = (hipR.x - hipL.x) / hipLen;
    const hipDirY = (hipR.y - hipL.y) / hipLen;

    const tl: Pt2D = {
      x: hipMid.x - hipDirX * halfHip,
      y: hipMid.y - hipDirY * halfHip - halfHip * 0.14,
    };
    const tr: Pt2D = {
      x: hipMid.x + hipDirX * halfHip,
      y: hipMid.y + hipDirY * halfHip - halfHip * 0.14,
    };
    const ankleMid = lerpPt(ankleL, ankleR, 0.5);
    const legSpan = Math.max(
      halfHip * 1.05,
      Math.hypot(ankleR.x - ankleL.x, ankleR.y - ankleL.y) * 0.72 * options.widthScale
    );
    const bl: Pt2D = {
      x: ankleMid.x - legSpan,
      y: hipMid.y + (ankleMid.y - hipMid.y) * options.lengthScale,
    };
    const br: Pt2D = {
      x: ankleMid.x + legSpan,
      y: hipMid.y + (ankleMid.y - hipMid.y) * options.lengthScale,
    };

    warpGridQuad(gCtx, garmentCanvas, tl, tr, bl, br, 6, 6);
  } else if (garment.parts.length) {
    dressTop(
      gCtx,
      garment.parts,
      {
        shoulderL: toPx(anchors.shoulderL),
        shoulderR: toPx(anchors.shoulderR),
        elbowL: toPx(anchors.elbowL),
        elbowR: toPx(anchors.elbowR),
        wristL: toPx(anchors.wristL),
        wristR: toPx(anchors.wristR),
        hipL: toPx(anchors.hipL),
        hipR: toPx(anchors.hipR),
      },
      options,
      drawTexturedTriangle
    );
  } else {
    // Flat photo of a top: separate torso core [torsoLeftU..torsoRightU] from sleeves [0..torsoLeftU] & [torsoRightU..1]
    const { torsoLeftU, torsoRightU } = detectGarmentTorsoBounds(garmentCanvas);
    const collarV = detectGarmentCollarDepthV(garmentCanvas);

    const sL = toPx(anchors.shoulderL);
    const sR = toPx(anchors.shoulderR);
    const eL = toPx(anchors.elbowL);
    const eR = toPx(anchors.elbowR);
    const hL = toPx(anchors.hipL);
    const hR = toPx(anchors.hipR);
    const neck = toPx(anchors.neck);

    const sDx = sR.x - sL.x;
    const sDy = sR.y - sL.y;
    const shoulderSpan = Math.max(40, Math.hypot(sDx, sDy));
    const ux = sDx / shoulderSpan;
    const uy = sDy / shoulderSpan;
    const downX = -uy;
    const downY = ux;

    const shoulderMid = lerpPt(sL, sR, 0.5);
    const hipMid = lerpPt(hL, hR, 0.5);
    const hipSpan = Math.max(shoulderSpan * 0.78, Math.hypot(hR.x - hL.x, hR.y - hL.y));

    const torsoLen = Math.max(
      shoulderSpan * 1.18,
      Math.hypot(hipMid.x - shoulderMid.x, hipMid.y - shoulderMid.y) * 1.08 * options.lengthScale
    );

    const halfShoulderOut = shoulderSpan * 0.56 * options.widthScale;
    const halfWaistOut = Math.max(halfShoulderOut * 0.88, hipSpan * 0.62 * options.widthScale);

    const collarTopOffset = collarV * torsoLen + shoulderSpan * (type === 'hoodie' ? 0.16 : 0.05);
    const torsoTL: Pt2D = {
      x: shoulderMid.x - ux * halfShoulderOut,
      y: Math.min(sL.y, neck.y) - collarTopOffset,
    };
    const torsoTR: Pt2D = {
      x: shoulderMid.x + ux * halfShoulderOut,
      y: Math.min(sR.y, neck.y) - collarTopOffset,
    };
    const torsoBL: Pt2D = {
      x: hipMid.x - ux * halfWaistOut,
      y: shoulderMid.y + downY * torsoLen,
    };
    const torsoBR: Pt2D = {
      x: hipMid.x + ux * halfWaistOut,
      y: shoulderMid.y + downY * torsoLen,
    };

    const cols = 6;
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows;
      const v1 = (r + 1) / rows;
      for (let c = 0; c < cols; c++) {
        const t0 = c / cols;
        const t1 = (c + 1) / cols;
        const u0 = torsoLeftU + (torsoRightU - torsoLeftU) * t0;
        const u1 = torsoLeftU + (torsoRightU - torsoLeftU) * t1;

        const s00 = { x: u0 * gw, y: v0 * gh };
        const s10 = { x: u1 * gw, y: v0 * gh };
        const s01 = { x: u0 * gw, y: v1 * gh };
        const s11 = { x: u1 * gw, y: v1 * gh };

        const d00 = bilerpGrid(torsoTL, torsoTR, torsoBL, torsoBR, t0, v0);
        const d10 = bilerpGrid(torsoTL, torsoTR, torsoBL, torsoBR, t1, v0);
        const d01 = bilerpGrid(torsoTL, torsoTR, torsoBL, torsoBR, t0, v1);
        const d11 = bilerpGrid(torsoTL, torsoTR, torsoBL, torsoBR, t1, v1);

        drawTexturedTriangle(gCtx, garmentCanvas, s00, s10, s11, d00, d10, d11);
        drawTexturedTriangle(gCtx, garmentCanvas, s00, s11, s01, d00, d11, d01);
      }
    }

    const isLongSleeve = type === 'hoodie' || type === 'jacket';
    const sleeveVMax = isLongSleeve ? 0.85 : 0.62;
    const armLVec = { x: eL.x - sL.x, y: eL.y - sL.y };
    const armRVec = { x: eR.x - sR.x, y: eR.y - sR.y };
    const armLLen = Math.max(shoulderSpan * 0.42, Math.hypot(armLVec.x, armLVec.y));
    const armRLen = Math.max(shoulderSpan * 0.42, Math.hypot(armRVec.x, armRVec.y));
    const dirLX = armLVec.x / armLLen;
    const dirLY = Math.max(0.25, armLVec.y / armLLen);
    const dirRX = armRVec.x / armRLen;
    const dirRY = Math.max(0.25, armRVec.y / armRLen);

    const sleeveLenL = Math.min(armLLen * (isLongSleeve ? 0.94 : 0.52), shoulderSpan * (isLongSleeve ? 1.15 : 0.56));
    const sleeveLenR = Math.min(armRLen * (isLongSleeve ? 0.94 : 0.52), shoulderSpan * (isLongSleeve ? 1.15 : 0.56));
    const outPush = shoulderSpan * 0.22 * options.widthScale;

    const sleeveOutL: Pt2D = {
      x: Math.min(torsoTL.x - outPush, torsoTL.x + dirLX * sleeveLenL - ux * outPush * 0.65),
      y: torsoTL.y + dirLY * sleeveLenL * 0.42,
    };
    const sleeveOutR: Pt2D = {
      x: Math.max(torsoTR.x + outPush, torsoTR.x + dirRX * sleeveLenR + ux * outPush * 0.65),
      y: torsoTR.y + dirRY * sleeveLenR * 0.42,
    };

    // Match armpit corner strictly to the torso seam row at `sleeveVMax` so torso & sleeve meet 1:1
    const sleevePitL = lerpPt(torsoTL, torsoBL, sleeveVMax);
    const sleevePitR = lerpPt(torsoTR, torsoBR, sleeveVMax);

    const cuffDrop = shoulderSpan * (isLongSleeve ? 0.26 : 0.31) * options.lengthScale;
    const sleeveBotL: Pt2D = {
      x: sleeveOutL.x + downX * cuffDrop * 0.55,
      y: sleeveOutL.y + Math.max(downY * cuffDrop, shoulderSpan * 0.22),
    };
    const sleeveBotR: Pt2D = {
      x: sleeveOutR.x + downX * cuffDrop * 0.55,
      y: sleeveOutR.y + Math.max(downY * cuffDrop, shoulderSpan * 0.22),
    };

    warpSubRect(
      gCtx,
      garmentCanvas,
      0,
      torsoLeftU,
      0,
      sleeveVMax,
      sleeveOutL,
      torsoTL,
      sleeveBotL,
      sleevePitL,
      4,
      4
    );

    warpSubRect(
      gCtx,
      garmentCanvas,
      torsoRightU,
      1,
      0,
      sleeveVMax,
      torsoTR,
      sleeveOutR,
      sleevePitR,
      sleeveBotR,
      4,
      4
    );
  }
}

/**
 * Composites the garment directly onto the person's body in the photo:
 * 1. Separates garment torso core from sleeves so proportions & prints match the body.
 * 2. Constrains stray pixels softly to the person's silhouette.
 * 3. Uses frequency-separated lighting/crease transfer so shirt colors stay true.
 * 4. Keeps face, hair, neck above collar, and forearms/hands cleanly in front.
 */
export function compositeGarmentOnPerson(params: {
  outCanvas: HTMLCanvasElement;
  personImg: HTMLImageElement;
  analysis: PersonAnalysis;
  anchors: BodyAnchors;
  garment: GarmentSource;
  modelType: string;
  options: TryOnFitOptions;
}) {
  const { outCanvas, personImg, analysis, anchors, garment, modelType, options } = params;
  const W = outCanvas.width;
  const H = outCanvas.height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(personImg, 0, 0, W, H);

  const type = (modelType || 'tshirt').toLowerCase();
  const garmentLayer = document.createElement('canvas');
  garmentLayer.width = W;
  garmentLayer.height = H;
  const gCtx = garmentLayer.getContext('2d');
  if (!gCtx) return;

  drawGarmentLayer(gCtx, garment, anchors, type, options);

  if (garment.parts.length) roundCorners(garmentLayer, anchors);

  // Constrain outer garment halo cleanly using solid dilated Person Silhouette Mask (prevents faded ghost shoulders)
  if (analysis.maskClasses && analysis.maskWidth > 0 && analysis.maskHeight > 0 && type !== 'skate') {
    const mw = analysis.maskWidth;
    const mh = analysis.maskHeight;
    const rawMask = new Uint8Array(mw * mh);
    for (let i = 0; i < analysis.maskClasses.length; i++) {
      rawMask[i] = analysis.maskClasses[i] > 0 ? 1 : 0;
    }

    // Morphological square dilation by ~5% of mask size so baggy/streetwear fit covers body cleanly
    const rad = Math.max(3, Math.round(mw * 0.045));
    const dilatedMask = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        let on = 0;
        for (let dy = -rad; dy <= rad && !on; dy += 2) {
          const ny = y + dy;
          if (ny < 0 || ny >= mh) continue;
          for (let dx = -rad; dx <= rad; dx += 2) {
            const nx = x + dx;
            if (nx >= 0 && nx < mw && rawMask[ny * mw + nx]) {
              on = 1;
              break;
            }
          }
        }
        dilatedMask[y * mw + x] = on;
      }
    }

    const silCanvas = document.createElement('canvas');
    silCanvas.width = mw;
    silCanvas.height = mh;
    const silCtx = silCanvas.getContext('2d');
    if (silCtx) {
      const sd = silCtx.createImageData(mw, mh);
      const px = sd.data;
      for (let i = 0; i < dilatedMask.length; i++) {
        if (dilatedMask[i]) {
          const p = i * 4;
          px[p] = 255;
          px[p + 1] = 255;
          px[p + 2] = 255;
          px[p + 3] = 255;
        }
      }
      silCtx.putImageData(sd, 0, 0);

      const dilated = document.createElement('canvas');
      dilated.width = W;
      dilated.height = H;
      const dCtx = dilated.getContext('2d');
      if (dCtx) {
        dCtx.filter = 'blur(2px)';
        dCtx.drawImage(silCanvas, 0, 0, W, H);
        dCtx.filter = 'none';

        gCtx.save();
        gCtx.globalCompositeOperation = 'destination-in';
        gCtx.drawImage(dilated, 0, 0);
        gCtx.restore();
      }
    }
  }

  // Frequency-separated lighting & fold transfer (preserves white/bright shirts over dark clothing)
  if (options.shadowBlend > 0.02) {
    const lumSrc = document.createElement('canvas');
    lumSrc.width = Math.max(64, Math.round(W / 2));
    lumSrc.height = Math.max(64, Math.round(H / 2));
    const lCtx = lumSrc.getContext('2d');

    const broadSrc = document.createElement('canvas');
    broadSrc.width = lumSrc.width;
    broadSrc.height = lumSrc.height;
    const bCtx = broadSrc.getContext('2d');

    if (lCtx && bCtx) {
      const lw = lumSrc.width;
      const lh = lumSrc.height;
      lCtx.filter = 'blur(2px)';
      lCtx.drawImage(personImg, 0, 0, lw, lh);
      lCtx.filter = 'none';

      bCtx.filter = 'blur(22px)';
      bCtx.drawImage(personImg, 0, 0, lw, lh);
      bCtx.filter = 'none';

      const fineData = lCtx.getImageData(0, 0, lw, lh).data;
      const broadData = bCtx.getImageData(0, 0, lw, lh).data;
      const shadeImg = lCtx.createImageData(lw, lh);
      const sd = shadeImg.data;

      const strength = options.shadowBlend * 1.15;
      for (let i = 0; i < fineData.length; i += 4) {
        const fLum = (0.299 * fineData[i] + 0.587 * fineData[i + 1] + 0.114 * fineData[i + 2]) / 255;
        const bLum = (0.299 * broadData[i] + 0.587 * broadData[i + 1] + 0.114 * broadData[i + 2]) / 255;
        const delta = (fLum - bLum) * strength;
        const shade = Math.max(165, Math.min(255, Math.round((0.94 + delta) * 255)));
        sd[i] = shade;
        sd[i + 1] = shade;
        sd[i + 2] = shade;
        sd[i + 3] = 255;
      }
      lCtx.putImageData(shadeImg, 0, 0);

      // Blending also paints where the layer is empty, so keep the garment's shape to cut it back
      const shape = document.createElement('canvas');
      shape.width = W;
      shape.height = H;
      shape.getContext('2d')?.drawImage(garmentLayer, 0, 0);

      gCtx.save();
      gCtx.globalCompositeOperation = 'multiply';
      gCtx.drawImage(lumSrc, 0, 0, W, H);

      const [lr, lg, lb] = roomLight(personImg).map((v) => Math.round(v * 255));
      gCtx.fillStyle = `rgb(${lr}, ${lg}, ${lb})`;
      gCtx.fillRect(0, 0, W, H);

      const [ar, ag, ab] = analysis.ambientRgb;
      gCtx.globalCompositeOperation = 'soft-light';
      gCtx.globalAlpha = options.shadowBlend * 0.16;
      gCtx.fillStyle = `rgb(${Math.round(ar)}, ${Math.round(ag)}, ${Math.round(ab)})`;
      gCtx.fillRect(0, 0, W, H);
      gCtx.restore();

      gCtx.save();
      gCtx.globalCompositeOperation = 'destination-in';
      gCtx.drawImage(shape, 0, 0);
      gCtx.restore();
    }
  }

  if (garment.parts.length) {
    shadeEdges(garmentLayer, garment.parts.some((part) => part.worn));
    addPhotoGrain(garmentLayer, personImg);
  }

  // Contact shadow onto person
  ctx.save();
  ctx.filter = 'blur(5px)';
  ctx.globalAlpha = 0.22 * options.opacity;
  ctx.drawImage(garmentLayer, 0, 3);
  ctx.filter = 'none';
  ctx.restore();

  // Composite fitted garment with tiny 0.5px edge feather
  ctx.save();
  ctx.globalAlpha = options.opacity;
  ctx.filter = 'blur(0.5px)';
  ctx.drawImage(garmentLayer, 0, 0);
  ctx.filter = 'none';
  ctx.restore();

  // Multiclass Foreground Occlusion: Face, Hair, Neck above collar, Forearms/Hands IN FRONT
  if (analysis.maskClasses && analysis.maskWidth > 0 && analysis.maskHeight > 0) {
    const mw = analysis.maskWidth;
    const mh = analysis.maskHeight;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = mw;
    maskCanvas.height = mh;
    const mCtx = maskCanvas.getContext('2d');
    if (mCtx) {
      const mData = mCtx.createImageData(mw, mh);
      const md = mData.data;
      const longSleeves = garment.longSleeves ?? (type === 'hoodie' || type === 'jacket');
      const elbowLineY = Math.max(anchors.elbowL.y, anchors.elbowR.y) * mh;
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++) {
          const i = y * mw + x;
          const cls = analysis.maskClasses[i];
          let keepInFront = false;

          if (type === 'cap') {
            // Below the brow only: the visor passes in front of the forehead
            if ((cls === 3 || cls === 1) && y > (anchors.headCenter.y + options.verticalOffset) * mh) {
              keepInFront = true;
            }
          } else if (type === 'pants') {
            if (
              cls === 1 ||
              cls === 3 ||
              (cls === 2 && y < (anchors.hipL.y + options.verticalOffset) * mh)
            ) {
              keepInFront = true;
            }
          } else {
            if (cls === 1 || cls === 3) {
              keepInFront = true;
            } else if (cls === 2) {
              const nx = x / mw;
              const isInNeckZone = isInNeckOpening(nx, y / mh, anchors, W / H, options.verticalOffset);
              const isForearmOrHand =
                y > elbowLineY + (longSleeves ? mh * 0.11 : mh * 0.02);
              if (isInNeckZone || isForearmOrHand) {
                keepInFront = true;
              }
            }
          }

          if (keepInFront) {
            const p = i * 4;
            md[p] = 255;
            md[p + 1] = 255;
            md[p + 2] = 255;
            md[p + 3] = 255;
          }
        }
      }

      mCtx.putImageData(mData, 0, 0);

      const fgCanvas = document.createElement('canvas');
      fgCanvas.width = W;
      fgCanvas.height = H;
      const fgCtx = fgCanvas.getContext('2d');
      if (fgCtx) {
        fgCtx.filter = 'blur(1.5px)';
        fgCtx.drawImage(maskCanvas, 0, 0, W, H);
        fgCtx.filter = 'none';
        fgCtx.globalCompositeOperation = 'source-in';
        fgCtx.drawImage(personImg, 0, 0, W, H);
        ctx.drawImage(fgCanvas, 0, 0);
      }
    }
  }
}

function warpSubRect(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  uMin: number,
  uMax: number,
  vMin: number,
  vMax: number,
  tl: Pt2D,
  tr: Pt2D,
  bl: Pt2D,
  br: Pt2D,
  cols: number,
  rows: number
) {
  const sw = src.width;
  const sh = src.height;
  for (let r = 0; r < rows; r++) {
    const tr0 = r / rows;
    const tr1 = (r + 1) / rows;
    const v0 = vMin + (vMax - vMin) * tr0;
    const v1 = vMin + (vMax - vMin) * tr1;
    for (let c = 0; c < cols; c++) {
      const tc0 = c / cols;
      const tc1 = (c + 1) / cols;
      const u0 = uMin + (uMax - uMin) * tc0;
      const u1 = uMin + (uMax - uMin) * tc1;

      const s00 = { x: u0 * sw, y: v0 * sh };
      const s10 = { x: u1 * sw, y: v0 * sh };
      const s01 = { x: u0 * sw, y: v1 * sh };
      const s11 = { x: u1 * sw, y: v1 * sh };

      const d00 = bilerpGrid(tl, tr, bl, br, tc0, tr0);
      const d10 = bilerpGrid(tl, tr, bl, br, tc1, tr0);
      const d01 = bilerpGrid(tl, tr, bl, br, tc0, tr1);
      const d11 = bilerpGrid(tl, tr, bl, br, tc1, tr1);

      drawTexturedTriangle(ctx, src, s00, s10, s11, d00, d10, d11);
      drawTexturedTriangle(ctx, src, s00, s11, s01, d00, d11, d01);
    }
  }
}

function warpGridQuad(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  tl: Pt2D,
  tr: Pt2D,
  bl: Pt2D,
  br: Pt2D,
  cols: number,
  rows: number
) {
  warpSubRect(ctx, src, 0, 1, 0, 1, tl, tr, bl, br, cols, rows);
}
