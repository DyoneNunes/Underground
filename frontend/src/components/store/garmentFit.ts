import * as THREE from 'three';

export interface FitPoint {
  x: number;
  y: number;
}

/** One sewn part (torso or sleeve) rendered alone, plus the outline of each of its rings. */
export interface GarmentPart {
  kind: 'torso' | 'sleeveL' | 'sleeveR';
  canvas: HTMLCanvasElement;
  /** Image-space edges of each ring, from collar to hem or from shoulder to cuff. */
  rings: { left: FitPoint; right: FitPoint }[];
  /** Torso only: index of the ring on the shoulder line. */
  shoulderRing: number;
  /** Set when the part was cut from a photo of someone wearing it: that person's own shoulders. */
  worn?: { shoulders: FitPoint; span: number; arm?: { upper: number; fore: number } };
}

/** Rings that a mold part leaves in `userData`, in the part's local space. */
export interface PartRings {
  kind: GarmentPart['kind'];
  loops: THREE.Vector3[][];
  shoulderRing: number;
}

export interface BodyFrame {
  shoulderL: FitPoint;
  shoulderR: FitPoint;
  elbowL: FitPoint;
  elbowR: FitPoint;
  wristL: FitPoint;
  wristR: FitPoint;
  hipL: FitPoint;
  hipR: FitPoint;
}

export type DrawTriangle = (
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  s0: FitPoint,
  s1: FitPoint,
  s2: FitPoint,
  d0: FitPoint,
  d1: FitPoint,
  d2: FitPoint
) => void;

/** A top cut from someone else is worn slightly larger, to cover what the customer has on. */
const WORN_EASE = 1.12;

const mix = (a: FitPoint, b: FitPoint, t: number): FitPoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
const dist = (a: FitPoint, b: FitPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (x: number, y: number): FitPoint => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};

/** Renders each tagged part on its own and records where its rings land in the image. */
export function captureParts(
  garment: THREE.Object3D,
  camera: THREE.Camera,
  size: number,
  render: () => HTMLCanvasElement
): GarmentPart[] {
  garment.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const nodes = garment.children.filter((child) => child.userData.fit);
  const out: GarmentPart[] = [];
  for (const node of nodes) {
    garment.children.forEach((child) => (child.visible = child === node));
    const source = render();
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d')?.drawImage(source, 0, 0, size, size);

    const { kind, loops, shoulderRing } = node.userData.fit as PartRings;
    // Fewer, taller strips: every seam between strips costs a faint antialiasing line
    const step = Math.max(1, Math.floor(loops.length / 14));
    const picked = loops.filter((_, i) => i % step === 0 || i === loops.length - 1 || i === shoulderRing);
    const rings = picked.map((loop) => {
      const pts = loop.map((v) => {
        const p = v.clone().applyMatrix4(node.matrixWorld).project(camera);
        return { x: (p.x * 0.5 + 0.5) * size, y: (0.5 - p.y * 0.5) * size };
      });
      // The visible rim of a turned tube is not its side seam: take the extremes across it
      const a = pts[0];
      const b = pts[Math.floor(pts.length / 2)];
      const d = unit(b.x - a.x, b.y - a.y);
      let left = a;
      let right = b;
      for (const p of pts) {
        const s = (p.x - a.x) * d.x + (p.y - a.y) * d.y;
        if (s < (left.x - a.x) * d.x + (left.y - a.y) * d.y) left = p;
        if (s > (right.x - a.x) * d.x + (right.y - a.y) * d.y) right = p;
      }
      return { left, right };
    });
    out.push({ kind, canvas, rings, shoulderRing: picked.indexOf(loops[shoulderRing]) });
  }
  garment.children.forEach((child) => (child.visible = true));
  return out;
}

function drawRings(
  ctx: CanvasRenderingContext2D,
  part: GarmentPart,
  target: { left: FitPoint; right: FitPoint }[],
  draw: DrawTriangle
) {
  const cols = 4;
  for (let i = 0; i < target.length - 1; i++) {
    const [s0, s1, d0, d1] = [part.rings[i], part.rings[i + 1], target[i], target[i + 1]];
    for (let c = 0; c < cols; c++) {
      const [a, b] = [c / cols, (c + 1) / cols];
      const s = [mix(s0.left, s0.right, a), mix(s0.left, s0.right, b), mix(s1.left, s1.right, b), mix(s1.left, s1.right, a)];
      const d = [mix(d0.left, d0.right, a), mix(d0.left, d0.right, b), mix(d1.left, d1.right, b), mix(d1.left, d1.right, a)];
      draw(ctx, part.canvas, s[0], s[1], s[2], d[0], d[1], d[2]);
      draw(ctx, part.canvas, s[0], s[2], s[3], d[0], d[2], d[3]);
    }
  }
}

/**
 * Dresses a sewn top on a body: the torso follows shoulders and hips, and each sleeve follows
 * shoulder, elbow and wrist. The garment keeps its own proportions, so oversized stays oversized.
 */
export function dressTop(
  ctx: CanvasRenderingContext2D,
  parts: GarmentPart[],
  body: BodyFrame,
  opts: { widthScale: number; lengthScale: number; sleeveScale?: [left: number, right: number] },
  draw: DrawTriangle
) {
  const torso = parts.find((p) => p.kind === 'torso');
  if (!torso) return;
  const { rings, shoulderRing } = torso;
  const chest = rings[Math.round((shoulderRing + rings.length - 1) / 2)];

  const across = unit(body.shoulderR.x - body.shoulderL.x, body.shoulderR.y - body.shoulderL.y);
  const span = Math.max(30, dist(body.shoulderL, body.shoulderR));
  const shoulders = mix(body.shoulderL, body.shoulderR, 0.5);
  const hips = mix(body.hipL, body.hipR, 0.5);
  const down = unit(hips.x - shoulders.x, hips.y - shoulders.y);
  // Pose landmarks are the joints; the garment rests on the outside of the shoulder, above them
  const scaleX = torso.worn
    ? (span * WORN_EASE * opts.widthScale) / torso.worn.span
    : (span * 1.2 * opts.widthScale) / Math.max(1, dist(chest.left, chest.right));
  const scaleY = scaleX * (opts.lengthScale / Math.max(0.5, opts.widthScale));
  const lift = span * (torso.worn ? 0.07 : 0.13);

  const shoulderLine = mix(rings[shoulderRing].left, rings[shoulderRing].right, 0.5);
  const place = (p: FitPoint, shoulderSrc = shoulderLine): FitPoint => {
    const x = (p.x - shoulderSrc.x) * scaleX;
    const y = (p.y - shoulderSrc.y) * scaleY - lift;
    return {
      x: shoulders.x + across.x * x + down.x * y,
      y: shoulders.y + across.y * x + down.y * y,
    };
  };

  for (const part of parts) {
    if (part.kind === 'torso') continue;
    const isLeft = part.kind === 'sleeveL';
    const [elbow, wrist] = isLeft ? [body.elbowL, body.wristL] : [body.elbowR, body.wristR];
    const joint = isLeft ? body.shoulderL : body.shoulderR;
    const centers = part.rings.map((r) => mix(r.left, r.right, 0.5));
    const travel = [0];
    for (let i = 1; i < centers.length; i++) travel.push(travel[i - 1] + dist(centers[i - 1], centers[i]));

    // Start on the armhole as it sits on the dressed torso, then run down the arm
    const holeTop = place(part.rings[0].left, part.worn?.shoulders);
    const holeBottom = place(part.rings[0].right, part.worn?.shoulders);
    const start = mix(holeTop, holeBottom, 0.5);
    const forearm = unit(wrist.x - elbow.x, wrist.y - elbow.y);
    const upper = unit(elbow.x - joint.x, elbow.y - joint.y);
    const upperLength = Math.max(1, dist(start, elbow));
    const upperAngle = Math.atan2(upper.y, upper.x);
    const elbowTurn = Math.atan2(
      upper.x * forearm.y - upper.y * forearm.x,
      upper.x * forearm.x + upper.y * forearm.y
    );
    const hole = unit(holeBottom.x - holeTop.x, holeBottom.y - holeTop.y);
    // Which side of the arm is the inner seam: decided once, so a sharp elbow cannot flip it
    const facing = -upper.y * hole.x + upper.x * hole.y < 0 ? -1 : 1;

    const target = part.rings.map((ring, i) => {
      const t = i / (part.rings.length - 1);
      let along = travel[i] * scaleY;
      if (part.worn?.arm) {
        // Both arms are known: elbow goes to elbow and cuff to wrist, however the arm is posed
        const { upper: srcUpper, fore: srcFore } = part.worn.arm;
        const length = opts.lengthScale;
        along =
          travel[i] <= srcUpper
            ? (travel[i] / srcUpper) * upperLength
            : upperLength + ((travel[i] - srcUpper) / srcFore) * dist(elbow, wrist) * length;
      }
      const center =
        along <= upperLength
          ? mix(start, elbow, along / upperLength)
          : { x: elbow.x + forearm.x * (along - upperLength), y: elbow.y + forearm.y * (along - upperLength) };
      const bend = Math.max(0, Math.min(1, (along - upperLength) / (span * 0.3) + 0.5));
      const angle = upperAngle + elbowTurn * bend;
      // Ring direction outer -> inner edge: from the armhole's to square with the arm
      const square = { x: -Math.sin(angle), y: Math.cos(angle) };
      const blend = Math.min(1, t / 0.35);
      const n = unit(
        hole.x + (square.x * facing - hole.x) * blend,
        hole.y + (square.y * facing - hole.y) * blend
      );
      const half = (dist(ring.left, ring.right) / 2) * scaleX;
      // Extra room for a thicker arm goes to the outside; the inner seam stays against the body
      const outer = half * (2 * (opts.sleeveScale?.[isLeft ? 0 : 1] ?? 1) - 1);
      return {
        left: { x: center.x - n.x * outer, y: center.y - n.y * outer },
        right: { x: center.x + n.x * half, y: center.y + n.y * half },
      };
    });
    drawRings(ctx, part, target, draw);
  }

  drawRings(ctx, torso, rings.map((r) => ({ left: place(r.left, torso.worn?.shoulders), right: place(r.right, torso.worn?.shoulders) })), draw);
}
