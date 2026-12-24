import * as THREE from 'three';
import type { GarmentSides } from './garmentMold';

export interface ProcessedGarmentSide {
  canvas: HTMLCanvasElement;
  mask: Uint8Array;
  maskW: number;
  maskH: number;
  dominantHex: string;
}

interface GarmentShapeMetrics {
  torsoLeftU: number;
  torsoRightU: number;
  torsoCenterU: number;
  torsoWidthU: number;
  topV: number;
  botV: number;
  shoulderTopV: number;
  rowLeftU: Float32Array;
  rowRightU: Float32Array;
  rows: number;
}

function loadImageCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Multi-pass RGB bleed using a separate filled state so RGB propagates the full `passes` pixels
 * outward while preserving alpha=0 outside the original garment cutout.
 */
function bleedColorsOutward(canvas: HTMLCanvasElement, passes = 16): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] > 60) filled[i] = 1;
  }

  for (let pass = 0; pass < passes; pass++) {
    const nextFilled = new Uint8Array(filled);
    const copy = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (filled[idx]) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const nIdx = ny * w + nx;
            if (filled[nIdx]) {
              const np = nIdx * 4;
              sr += copy[np];
              sg += copy[np + 1];
              sb += copy[np + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          const p = idx * 4;
          d[p] = Math.round(sr / cnt);
          d[p + 1] = Math.round(sg / cnt);
          d[p + 2] = Math.round(sb / cnt);
          nextFilled[idx] = 1;
        }
      }
    }
    filled.set(nextFilled);
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Estimates the studio background RGB using the median along all outer border edges
 * so an off-center garment corner or shadow never skews background removal.
 */
function estimateBorderBackgroundRgb(
  d: Uint8ClampedArray,
  w: number,
  h: number
): [number, number, number] {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const stepX = Math.max(1, Math.floor(w / 48));
  const stepY = Math.max(1, Math.floor(h / 48));

  const pushPx = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    rs.push(d[p]);
    gs.push(d[p + 1]);
    bs.push(d[p + 2]);
  };

  for (let x = 0; x < w; x += stepX) {
    pushPx(x, 1);
    pushPx(x, h - 2);
  }
  for (let y = 0; y < h; y += stepY) {
    pushPx(1, y);
    pushPx(w - 2, y);
  }

  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return [rs[mid] ?? 240, gs[mid] ?? 240, bs[mid] ?? 240];
}

/**
 * Keeps only the largest connected opaque foreground region to eliminate floating specks,
 * detached hanger tips, or stray corner background blocks before bounding-box trim.
 */
function keepLargestForegroundComponent(d: Uint8ClampedArray, w: number, h: number): void {
  const total = w * h;
  const labels = new Int32Array(total);
  const queue = new Int32Array(total);
  let bestLabel = 0;
  let bestCount = 0;
  let currentLabel = 0;

  for (let start = 0; start < total; start++) {
    if (labels[start] !== 0 || d[start * 4 + 3] <= 36) continue;
    currentLabel++;
    let head = 0;
    let tail = 0;
    labels[start] = currentLabel;
    queue[tail++] = start;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx / w) | 0;

      if (x > 0) {
        const n = idx - 1;
        if (labels[n] === 0 && d[n * 4 + 3] > 36) {
          labels[n] = currentLabel;
          queue[tail++] = n;
        }
      }
      if (x + 1 < w) {
        const n = idx + 1;
        if (labels[n] === 0 && d[n * 4 + 3] > 36) {
          labels[n] = currentLabel;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - w;
        if (labels[n] === 0 && d[n * 4 + 3] > 36) {
          labels[n] = currentLabel;
          queue[tail++] = n;
        }
      }
      if (y + 1 < h) {
        const n = idx + w;
        if (labels[n] === 0 && d[n * 4 + 3] > 36) {
          labels[n] = currentLabel;
          queue[tail++] = n;
        }
      }
    }

    if (tail > bestCount) {
      bestCount = tail;
      bestLabel = currentLabel;
    }
  }

  if (bestLabel > 0) {
    for (let i = 0; i < total; i++) {
      if (labels[i] !== bestLabel && d[i * 4 + 3] > 0) {
        d[i * 4 + 3] = 0;
      }
    }
  }
}

/**
 * Extracts a clean cutout of a clothing photo (removing border-connected studio backdrop),
 * keeps the primary garment component, trims tightly to bounds, and extracts a smoothed mask.
 */
export async function processGarmentPhotoSide(
  imageUrl: string,
  maxRes = 768
): Promise<ProcessedGarmentSide | null> {
  const img = await loadImageCors(imageUrl);
  if (!img) return null;

  const scale = Math.min(1, maxRes / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  let transparentCount = 0;
  for (let i = 3; i < d.length; i += 16) {
    if (d[i] < 240) transparentCount++;
  }
  const hasNativeAlpha = transparentCount > (w * h) / 64;

  if (!hasNativeAlpha) {
    const [bgR, bgG, bgB] = estimateBorderBackgroundRgb(d, w, h);
    const threshold = 38;
    const featherBand = 24;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      const p = idx * 4;
      const dist = Math.hypot(d[p] - bgR, d[p + 1] - bgG, d[p + 2] - bgB);
      if (dist <= threshold + featherBand) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      tryEnqueue(0, y);
      tryEnqueue(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const p = idx * 4;
      const dist = Math.hypot(d[p] - bgR, d[p + 1] - bgG, d[p + 2] - bgB);
      if (dist <= threshold) {
        d[p + 3] = 0;
      } else {
        const t = (dist - threshold) / featherBand;
        d[p + 3] = Math.round(Math.min(255, Math.max(0, t * 255)));
      }

      if (dist <= threshold + featherBand * 0.65) {
        const x = idx % w;
        const y = (idx / w) | 0;
        if (x > 0) tryEnqueue(x - 1, y);
        if (x + 1 < w) tryEnqueue(x + 1, y);
        if (y > 0) tryEnqueue(x, y - 1);
        if (y + 1 < h) tryEnqueue(x, y + 1);
      }
    }
  }

  keepLargestForegroundComponent(d, w, h);
  ctx.putImageData(imgData, 0, 0);

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (d[p + 3] > 36) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        found = true;

        if ((x + y) % 4 === 0 && d[p + 3] > 200) {
          sumR += d[p];
          sumG += d[p + 1];
          sumB += d[p + 2];
          sumCount++;
        }
      }
    }
  }

  if (!found) return null;

  const pad = 6;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);

  const cw = Math.max(1, maxX - minX + 1);
  const ch = Math.max(1, maxY - minY + 1);

  const trimmed = document.createElement('canvas');
  trimmed.width = cw;
  trimmed.height = ch;
  const tCtx = trimmed.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return null;
  tCtx.drawImage(work, minX, minY, cw, ch, 0, 0, cw, ch);

  bleedColorsOutward(trimmed, 16);

  const { mask, maskW, maskH } = extractMaskFromCanvas(trimmed, 160, 192);
  const dominantHex =
    sumCount > 0 ? rgbToHex(sumR / sumCount, sumG / sumCount, sumB / sumCount) : '#181615';

  return {
    canvas: trimmed,
    mask,
    maskW,
    maskH,
    dominantHex,
  };
}

function extractMaskFromCanvas(
  canvas: HTMLCanvasElement,
  maskW = 160,
  maskH = 192
): { mask: Uint8Array; maskW: number; maskH: number } {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = maskW;
  maskCanvas.height = maskH;
  const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  const mask = new Uint8Array(maskW * maskH);

  if (mCtx) {
    mCtx.drawImage(canvas, 0, 0, maskW, maskH);
    const md = mCtx.getImageData(0, 0, maskW, maskH).data;
    for (let i = 0; i < mask.length; i++) {
      mask[i] = md[i * 4 + 3] > 64 ? 1 : 0;
    }

    // Morphological 1px hole-close + smooth jagged notches cleanly
    const filled = new Uint8Array(mask);
    for (let y = 1; y < maskH - 1; y++) {
      for (let x = 1; x < maskW - 1; x++) {
        const idx = y * maskW + x;
        const sum =
          mask[idx - 1] +
          mask[idx + 1] +
          mask[idx - maskW] +
          mask[idx + maskW];
        if (mask[idx] === 0 && sum >= 3) filled[idx] = 1;
        if (mask[idx] === 1 && sum <= 1) filled[idx] = 0;
      }
    }
    mask.set(filled);
  }
  return { mask, maskW, maskH };
}

/**
 * Estimates torso core bounds [torsoLeftU, torsoRightU] in normalized canvas coordinates
 * by scanning the lower-mid torso band where sleeves are no longer attached.
 */
export function detectGarmentTorsoBounds(canvas: HTMLCanvasElement): {
  torsoLeftU: number;
  torsoRightU: number;
} {
  const metrics = measureGarmentShape(canvas);
  return {
    torsoLeftU: metrics.torsoLeftU,
    torsoRightU: metrics.torsoRightU,
  };
}

function measureGarmentShape(canvas: HTMLCanvasElement): GarmentShapeMetrics {
  const w = 160;
  const rows = 192;
  const rowLeftU = new Float32Array(rows);
  const rowRightU = new Float32Array(rows);

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = rows;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    rowLeftU.fill(0.15);
    rowRightU.fill(0.85);
    return {
      torsoLeftU: 0.22,
      torsoRightU: 0.78,
      torsoCenterU: 0.5,
      torsoWidthU: 0.56,
      topV: 0.03,
      botV: 0.97,
      shoulderTopV: 0.06,
      rowLeftU,
      rowRightU,
      rows,
    };
  }

  ctx.drawImage(canvas, 0, 0, w, rows);
  const d = ctx.getImageData(0, 0, w, rows).data;

  const rawLeft = new Float32Array(rows);
  const rawRight = new Float32Array(rows);
  const validRow = new Uint8Array(rows);
  let firstRow = rows - 1;
  let lastRow = 0;

  for (let y = 0; y < rows; y++) {
    let minX = -1;
    let maxX = -1;
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 64) {
        if (minX === -1) minX = x;
        maxX = x;
      }
    }
    if (minX !== -1 && maxX - minX >= w * 0.06) {
      rawLeft[y] = minX / w;
      rawRight[y] = (maxX + 1) / w;
      validRow[y] = 1;
      if (y < firstRow) firstRow = y;
      if (y > lastRow) lastRow = y;
    }
  }

  if (lastRow <= firstRow) {
    rowLeftU.fill(0.15);
    rowRightU.fill(0.85);
    return {
      torsoLeftU: 0.22,
      torsoRightU: 0.78,
      torsoCenterU: 0.5,
      torsoWidthU: 0.56,
      topV: 0.03,
      botV: 0.97,
      shoulderTopV: 0.06,
      rowLeftU,
      rowRightU,
      rows,
    };
  }

  // Fill top/bottom margin rows safely
  for (let y = 0; y < rows; y++) {
    if (!validRow[y]) {
      const refY = y < firstRow ? firstRow : lastRow;
      rawLeft[y] = rawLeft[refY];
      rawRight[y] = rawRight[refY];
    }
  }

  // Smooth per-row bounds vertically (5-tap kernel) so tiny silhouette jitter doesn't deform seams
  for (let y = 0; y < rows; y++) {
    let lSum = 0;
    let rSum = 0;
    let wt = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const ny = Math.max(0, Math.min(rows - 1, y + dy));
      const weight = 3 - Math.abs(dy);
      lSum += rawLeft[ny] * weight;
      rSum += rawRight[ny] * weight;
      wt += weight;
    }
    rowLeftU[y] = lSum / wt;
    rowRightU[y] = rSum / wt;
  }

  // Measure torso core across lower-mid torso band [0.62 .. 0.84] of vertical garment height
  const spanRows = Math.max(10, lastRow - firstRow);
  const scanStart = Math.round(firstRow + spanRows * 0.62);
  const scanEnd = Math.round(firstRow + spanRows * 0.84);
  const leftEdges: number[] = [];
  const rightEdges: number[] = [];
  for (let y = scanStart; y <= scanEnd; y++) {
    if (validRow[y] && rowRightU[y] - rowLeftU[y] > 0.24) {
      leftEdges.push(rowLeftU[y]);
      rightEdges.push(rowRightU[y]);
    }
  }

  let torsoLeftU = 0.22;
  let torsoRightU = 0.78;
  if (leftEdges.length > 0) {
    leftEdges.sort((a, b) => a - b);
    rightEdges.sort((a, b) => a - b);
    const mid = Math.floor(leftEdges.length / 2);
    torsoLeftU = Math.max(0.05, Math.min(0.4, leftEdges[mid]));
    torsoRightU = Math.min(0.95, Math.max(0.6, rightEdges[mid]));
  }
  const torsoCenterU = (torsoLeftU + torsoRightU) * 0.5;
  const torsoWidthU = Math.max(0.18, torsoRightU - torsoLeftU);

  // Measure actual shoulder top along collar shoulders (~torsoCenter ± 0.14)
  let shoulderTopRow = firstRow;
  const shColL = Math.max(0, Math.round((torsoCenterU - torsoWidthU * 0.24) * w));
  const shColR = Math.min(w - 1, Math.round((torsoCenterU + torsoWidthU * 0.24) * w));
  for (let y = firstRow; y < rows * 0.4; y++) {
    if (d[(y * w + shColL) * 4 + 3] > 64 || d[(y * w + shColR) * 4 + 3] > 64) {
      shoulderTopRow = y;
      break;
    }
  }

  return {
    torsoLeftU,
    torsoRightU,
    torsoCenterU,
    torsoWidthU,
    topV: firstRow / rows,
    botV: (lastRow + 1) / rows,
    shoulderTopV: shoulderTopRow / rows,
    rowLeftU,
    rowRightU,
    rows,
  };
}

/**
 * Registers the back photo onto the mirrored front silhouette using 3-zone anatomical alignment:
 * - Rigidly centers and scales the torso core so back prints never warp or drift.
 * - Smoothly fits outer left & right sleeve/side contours row-by-row so back left & right sides
 *   meet the front seams 1:1 with zero clipped gap on the right side.
 * - Outpaints opaque back fabric across any subtle boundary residual before SDF clipping.
 */
function alignBackToFront(
  front: ProcessedGarmentSide,
  back: ProcessedGarmentSide
): HTMLCanvasElement {
  const fw = front.canvas.width;
  const fh = front.canvas.height;
  const bw = back.canvas.width;
  const bh = back.canvas.height;

  const fCtx = front.canvas.getContext('2d', { willReadFrequently: true });
  const bCtx = back.canvas.getContext('2d', { willReadFrequently: true });
  if (!fCtx || !bCtx) return back.canvas;

  const fMetrics = measureGarmentShape(front.canvas);
  const bMetrics = measureGarmentShape(back.canvas);

  const out = document.createElement('canvas');
  out.width = fw;
  out.height = fh;
  const oCtx = out.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return back.canvas;

  const fData = fCtx.getImageData(0, 0, fw, fh).data;
  const bData = bCtx.getImageData(0, 0, bw, bh).data;
  const outImg = oCtx.createImageData(fw, fh);
  const od = outImg.data;

  // Target mirrored torso core on backCanvas (since Three.js back shell samples uv.x = 1 - uWorld)
  const targetTorsoL = 1 - fMetrics.torsoRightU;
  const targetTorsoR = 1 - fMetrics.torsoLeftU;
  const fVSpan = Math.max(0.2, fMetrics.botV - fMetrics.topV);
  const bVSpan = Math.max(0.2, bMetrics.botV - bMetrics.topV);

  const sampleRowBound = (arr: Float32Array, rows: number, v: number) => {
    const fy = Math.max(0, Math.min(rows - 1, v * (rows - 1)));
    const y0 = Math.floor(fy);
    const y1 = Math.min(rows - 1, y0 + 1);
    const frac = fy - y0;
    return arr[y0] * (1 - frac) + arr[y1] * frac;
  };

  const sampleBackBilinear = (sx: number, sy: number, outIdx: number) => {
    const cx = Math.max(0, Math.min(bw - 1.001, sx));
    const cy = Math.max(0, Math.min(bh - 1.001, sy));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const x1 = Math.min(bw - 1, x0 + 1);
    const y1 = Math.min(bh - 1, y0 + 1);
    const fx = cx - x0;
    const fy = cy - y0;

    const p00 = (y0 * bw + x0) * 4;
    const p10 = (y0 * bw + x1) * 4;
    const p01 = (y1 * bw + x0) * 4;
    const p11 = (y1 * bw + x1) * 4;

    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;

    od[outIdx] = Math.round(bData[p00] * w00 + bData[p10] * w10 + bData[p01] * w01 + bData[p11] * w11);
    od[outIdx + 1] = Math.round(
      bData[p00 + 1] * w00 + bData[p10 + 1] * w10 + bData[p01 + 1] * w01 + bData[p11 + 1] * w11
    );
    od[outIdx + 2] = Math.round(
      bData[p00 + 2] * w00 + bData[p10 + 2] * w10 + bData[p01 + 2] * w01 + bData[p11 + 2] * w11
    );
    od[outIdx + 3] = Math.round(
      bData[p00 + 3] * w00 + bData[p10 + 3] * w10 + bData[p01 + 3] * w01 + bData[p11 + 3] * w11
    );
  };

  for (let y = 0; y < fh; y++) {
    const vOut = (y + 0.5) / fh;
    const vRel = (vOut - fMetrics.topV) / fVSpan;
    const vBack = Math.max(0, Math.min(1, bMetrics.topV + vRel * bVSpan));
    const sy = vBack * (bh - 1);

    // Front row mirrored bounds -> target bounds on backCanvas [targetL .. targetR]
    const fRowL = sampleRowBound(fMetrics.rowLeftU, fMetrics.rows, vOut);
    const fRowR = sampleRowBound(fMetrics.rowRightU, fMetrics.rows, vOut);
    const targetL = 1 - fRowR;
    const targetR = 1 - fRowL;

    const bRowL = sampleRowBound(bMetrics.rowLeftU, bMetrics.rows, vBack);
    const bRowR = sampleRowBound(bMetrics.rowRightU, bMetrics.rows, vBack);

    const hasLeftWing = targetTorsoL - targetL > 0.035 && bMetrics.torsoLeftU - bRowL > 0.025;
    const hasRightWing = targetR - targetTorsoR > 0.035 && bRowR - bMetrics.torsoRightU > 0.025;

    for (let x = 0; x < fw; x++) {
      const uOut = (x + 0.5) / fw;
      // Front silhouette alpha at mirrored X coordinate
      const mx = Math.max(0, Math.min(fw - 1, fw - 1 - x));
      const fAlpha = fData[(y * fw + mx) * 4 + 3];
      const outIdx = (y * fw + x) * 4;

      if (fAlpha <= 12) {
        od[outIdx + 3] = 0;
        continue;
      }

      let uBack: number;
      if (uOut < targetTorsoL && hasLeftWing) {
        const t = Math.max(0, Math.min(1.15, (uOut - targetL) / Math.max(0.02, targetTorsoL - targetL)));
        uBack = bRowL + t * (bMetrics.torsoLeftU - bRowL);
      } else if (uOut > targetTorsoR && hasRightWing) {
        const t = Math.max(-0.15, Math.min(1, (uOut - targetTorsoR) / Math.max(0.02, targetR - targetTorsoR)));
        uBack = bMetrics.torsoRightU + t * (bRowR - bMetrics.torsoRightU);
      } else if (uOut <= targetTorsoL || uOut >= targetTorsoR) {
        // Side hem outside sleeves: map proportional torso row edge cleanly so left/right borders match 1:1
        const t = (uOut - targetL) / Math.max(0.05, targetR - targetL);
        uBack = bRowL + Math.max(0, Math.min(1, t)) * (bRowR - bRowL);
      } else {
        // Center torso core: strict proportional mapping with zero shear distortion
        const t = (uOut - targetTorsoL) / Math.max(0.05, targetTorsoR - targetTorsoL);
        uBack = bMetrics.torsoLeftU + t * bMetrics.torsoWidthU;
      }

      sampleBackBilinear(uBack * (bw - 1), sy, outIdx);

      // Guarantee opaque back cloth up to the mirrored front silhouette boundary
      if (od[outIdx + 3] < fAlpha) {
        od[outIdx + 3] = fAlpha;
      }
    }
  }

  // Propagate real opaque fabric inward into any residual low-opacity edge pixel inside mirrored(front)
  for (let pass = 0; pass < 10; pass++) {
    const copy = new Uint8ClampedArray(od);
    for (let y = 1; y < fh - 1; y++) {
      for (let x = 1; x < fw - 1; x++) {
        const p = (y * fw + x) * 4;
        if (copy[p + 3] >= 220) continue;
        const mx = Math.max(0, Math.min(fw - 1, fw - 1 - x));
        if (fData[(y * fw + mx) * 4 + 3] <= 20) continue;

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const np = ((y + dy) * fw + (x + dx)) * 4;
            if (copy[np + 3] >= 215) {
              sr += copy[np];
              sg += copy[np + 1];
              sb += copy[np + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          od[p] = Math.round(sr / cnt);
          od[p + 1] = Math.round(sg / cnt);
          od[p + 2] = Math.round(sb / cnt);
          od[p + 3] = 255;
        }
      }
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  bleedColorsOutward(out, 16);
  return out;
}

function synthesizeBackCanvas(
  front: ProcessedGarmentSide,
  accentHex: string
): HTMLCanvasElement {
  const w = front.canvas.width;
  const h = front.canvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return front.canvas;

  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(front.canvas, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = front.dominantHex;
  ctx.globalAlpha = 0.94;
  ctx.fillRect(0, 0, w, h);

  const tagW = Math.round(w * 0.14);
  const tagH = Math.round(h * 0.075);
  const tx = Math.round((w - tagW) / 2);
  const ty = Math.round(h * 0.11);
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#0D0C0C';
  ctx.fillRect(tx, ty, tagW, tagH);
  ctx.strokeStyle = accentHex || '#FF2E4C';
  ctx.lineWidth = Math.max(2, Math.round(w * 0.004));
  ctx.strokeRect(tx, ty, tagW, tagH);
  ctx.fillStyle = '#F2ECE2';
  ctx.font = `700 ${Math.max(10, Math.round(w * 0.022))}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('UDG 027', w / 2, ty + tagH * 0.62);
  ctx.restore();

  bleedColorsOutward(out, 16);
  return out;
}

export function buildSuspendedRig(topY: number, shoulderSpan: number, accentHex: string): THREE.Group {
  const rig = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x262528,
    metalness: 0.85,
    roughness: 0.28,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.92,
    roughness: 0.18,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex || '#FF2E4C'),
    metalness: 0.5,
    roughness: 0.35,
    emissive: new THREE.Color(accentHex || '#FF2E4C'),
    emissiveIntensity: 0.25,
  });

  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.2, 8), chromeMat);
  wire.position.set(0, topY + 1.18, 0);
  rig.add(wire);

  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.07), steelMat);
  clamp.position.set(0, topY + 0.09, 0);
  rig.add(clamp);

  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 12), accentMat);
  pin.rotation.x = Math.PI / 2;
  pin.position.set(0, topY + 0.09, 0);
  rig.add(pin);

  const hangerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-shoulderSpan * 0.28, topY - 0.12, 0),
    new THREE.Vector3(-shoulderSpan * 0.14, topY - 0.02, 0),
    new THREE.Vector3(0, topY + 0.05, 0),
    new THREE.Vector3(shoulderSpan * 0.14, topY - 0.02, 0),
    new THREE.Vector3(shoulderSpan * 0.28, topY - 0.12, 0),
  ]);
  const hangerGeo = new THREE.TubeGeometry(hangerCurve, 24, 0.016, 10, false);
  const hanger = new THREE.Mesh(hangerGeo, steelMat);
  rig.add(hanger);

  return rig;
}

/**
 * Copies a cutout onto an opaque canvas with the garment color spread past its silhouette, so texture
 * filtering at the seams never picks up background or transparent black.
 */
function toOpaqueTexture(cutout: HTMLCanvasElement, fillHex: string): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = cutout.width;
  out.height = cutout.height;
  const ctx = out.getContext('2d');
  if (!ctx) return cutout;
  const around = (radius: number, draw: (dx: number, dy: number) => void) => {
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4;
      draw(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  };

  // Shave the rim first: those pixels are a blend of fabric and photo background.
  const core = document.createElement('canvas');
  core.width = cutout.width;
  core.height = cutout.height;
  const coreCtx = core.getContext('2d');
  if (!coreCtx) return cutout;
  coreCtx.drawImage(cutout, 0, 0);
  coreCtx.globalCompositeOperation = 'destination-in';
  around(3, (dx, dy) => coreCtx.drawImage(cutout, dx, dy));

  ctx.drawImage(core, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  for (const r of [1, 2, 4, 7, 11, 16]) around(r, (dx, dy) => ctx.drawImage(core, dx, dy));
  ctx.fillStyle = fillHex;
  ctx.fillRect(0, 0, out.width, out.height);
  return out;
}

function sidesFromProcessed(
  front: ProcessedGarmentSide,
  back: ProcessedGarmentSide | null,
  accentHex: string
): GarmentSides {
  const backCutout = back ? alignBackToFront(front, back) : synthesizeBackCanvas(front, accentHex);
  return {
    frontTexture: toOpaqueTexture(front.canvas, front.dominantHex),
    backTexture: toOpaqueTexture(backCutout, back?.dominantHex ?? front.dominantHex),
    silhouette: front.canvas,
    dominantHex: front.dominantHex,
  };
}

/** Cuts the garment out of its front/back photos in the browser. */
export async function loadSidesFromPhotos(
  frontUrl: string,
  backUrl: string | undefined,
  accentHex: string
): Promise<GarmentSides | null> {
  const [front, back] = await Promise.all([
    processGarmentPhotoSide(frontUrl, 768),
    backUrl ? processGarmentPhotoSide(backUrl, 768) : Promise.resolve(null),
  ]);
  return front ? sidesFromProcessed(front, back, accentHex) : null;
}
