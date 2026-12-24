import { downscaleForVision, getVisionModels } from './bodyTryOnEngine';

/** 'unknown' = the check could not run on this device; the photo is neither approved nor refused. */
export type GarmentPhotoVerdict = 'garment' | 'person' | 'unknown';

const HAIR = 1;
const BODY_SKIN = 2;
const FACE_SKIN = 3;

/**
 * Tells a product photo (piece laid flat, on a hanger or ghost mannequin) from a photo of someone.
 *
 * A pose plus some skin or hair means a person, from the front or the back. Streetwear prints often
 * are people too, so the figure also has to be about as tall as the subject itself: a printed one
 * only fills part of the garment around it.
 */
export function isPerson(opts: { skinShare: number; hasPose: boolean; figureShare: number }): boolean {
  return opts.hasPose && opts.skinShare > 0.03 && opts.figureShare > 0.75;
}

/** Share of the non-background pixels that are hair or skin. */
function skinShareOf(mask: Uint8Array): number {
  let subject = 0;
  let skin = 0;
  for (const c of mask) {
    if (c === 0) continue;
    subject++;
    if (c === HAIR || c === BODY_SKIN || c === FACE_SKIN) skin++;
  }
  return subject ? skin / subject : 0;
}

/** Vertical extent (0..1) of whatever differs from the photo's own border color. */
function subjectSpan(ctx: CanvasRenderingContext2D): [number, number] {
  const { width: w, height: h } = ctx.canvas;
  const px = ctx.getImageData(0, 0, w, h).data;
  // Each row is compared to its own left edge, so a floor or a gradient wall is still background
  const differs = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    const ref = (y * w + 1) * 4;
    return Math.abs(px[i] - px[ref]) + Math.abs(px[i + 1] - px[ref + 1]) + Math.abs(px[i + 2] - px[ref + 2]) > 90;
  };
  let top = h;
  let bottom = 0;
  for (let y = 0; y < h; y++) {
    let count = 0;
    for (let x = 0; x < w; x += 2) if (differs(x, y)) count++;
    if (count * 2 < w * 0.03) continue;
    top = Math.min(top, y);
    bottom = y;
  }
  return bottom > top ? [top / h, bottom / h] : [0, 1];
}

export async function checkGarmentPhoto(url: string): Promise<GarmentPhotoVerdict> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();

    // Transparent PNGs reach the model as black: put them on a neutral wall first
    const canvas = downscaleForVision(img, '#d6d6d6');
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'unknown';

    const { pose, segmenter } = await getVisionModels();
    const landmarks = pose.detect(canvas).landmarks?.[0];
    const hasPose =
      !!landmarks && [11, 12].every((i) => (landmarks[i]?.visibility ?? 0) > 0.6);

    const result = segmenter.segment(canvas);
    const mask = result.categoryMask;
    if (!mask) {
      result.close();
      return 'unknown';
    }
    const data = mask.getAsUint8Array();
    let first = -1;
    let last = -1;
    for (let i = 0; i < data.length; i++) {
      if (data[i] === 0) continue;
      if (first < 0) first = i;
      last = i;
    }
    const figure = first < 0 ? 0 : (Math.floor(last / mask.width) - Math.floor(first / mask.width)) / mask.height;
    const [top, bottom] = subjectSpan(ctx);
    const stats = { skinShare: skinShareOf(data), hasPose, figureShare: figure / Math.max(0.05, bottom - top) };
    const verdict: GarmentPhotoVerdict = isPerson(stats) ? 'person' : 'garment';
    mask.close();
    result.close();
    return verdict;
  } catch (err) {
    console.warn('Não foi possível checar a foto da peça:', err);
    return 'unknown';
  }
}
