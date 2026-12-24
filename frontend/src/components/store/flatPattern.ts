/**
 * Draws a plain flat pattern for pieces that have no photo yet, so the demo product and the admin
 * preview go through the same molds as real photos.
 */
export interface FlatPattern {
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
}

const SIZE = 900;

function trace(ctx: CanvasRenderingContext2D, points: number[][]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** Mirrors a right-hand outline (x measured from the center line). */
function mirrored(right: number[][]): number[][] {
  const c = SIZE / 2;
  return [
    ...right.map(([x, y]) => [c + x, y]),
    ...[...right].reverse().map(([x, y]) => [c - x, y]),
  ];
}

const OUTLINES: Record<string, number[][]> = {
  tshirt: [[78, 70], [225, 112], [418, 300], [318, 392], [232, 318], [236, 850]],
  jacket: [[84, 56], [215, 104], [300, 190], [400, 640], [318, 668], [226, 330], [232, 820]],
  hoodie: [[64, 40], [136, 100], [142, 212], [222, 250], [305, 330], [396, 740], [316, 764], [228, 450], [232, 860]],
  pants: [[178, 50], [212, 250], [222, 850], [104, 850], [14, 330]],
};

export function drawFlatPattern(modelType: string, primary: string, secondary: string): FlatPattern {
  const draw = (isBack: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    const c = SIZE / 2;
    ctx.lineJoin = 'round';

    if (modelType === 'cap') {
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.ellipse(c, 480, 300, 330, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isBack ? primary : secondary;
      ctx.beginPath();
      ctx.moveTo(c - 300, 478);
      ctx.lineTo(c + 300, 478);
      ctx.quadraticCurveTo(c + 250, 650, c, 650);
      ctx.quadraticCurveTo(c - 250, 650, c - 300, 478);
      ctx.fill();
      return canvas;
    }

    if (modelType === 'skate') {
      ctx.fillStyle = primary;
      ctx.fillRect(c - 110, 0, 220, SIZE);
      ctx.fillStyle = secondary;
      trace(ctx, [[c - 110, 250], [c + 110, 120], [c + 110, 330], [c - 110, 460]]);
      ctx.fill();
      trace(ctx, [[c - 110, 560], [c + 110, 430], [c + 110, 520], [c - 110, 650]]);
      ctx.fill();
      return canvas;
    }

    const outline = mirrored(OUTLINES[modelType] ?? OUTLINES.tshirt);
    ctx.fillStyle = primary;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 14;
    trace(ctx, outline);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    trace(ctx, outline);
    ctx.clip();
    ctx.strokeStyle = secondary;
    ctx.fillStyle = secondary;
    if (modelType === 'pants') {
      ctx.fillRect(0, 42, SIZE, 38);
    } else if (modelType === 'hoodie') {
      ctx.fillRect(0, 838, SIZE, 40);
      if (!isBack) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.ellipse(c, 156, 84, 88, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.lineWidth = 6;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(c + side * 34, 240);
          ctx.lineTo(c + side * 40, 380);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 4;
        trace(ctx, [[c - 90, 610], [c + 90, 610], [c + 150, 760], [c - 150, 760]]);
        ctx.stroke();
      }
    } else if (modelType === 'jacket') {
      ctx.fillRect(0, 792, SIZE, 40);
      if (!isBack) {
        ctx.strokeStyle = '#c9c9cf';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(c, 60);
        ctx.lineTo(c, 800);
        ctx.stroke();
      }
    } else {
      if (!isBack) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.ellipse(c, 60, 72, 52, 0, 0, Math.PI);
        ctx.fill();
      }
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.ellipse(c, 62, 80, isBack ? 16 : 60, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
    return canvas;
  };
  return { front: draw(false), back: draw(true) };
}
