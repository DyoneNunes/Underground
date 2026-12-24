import * as THREE from 'three';

export type LightingMood = 'studio' | 'day' | 'night';

const DEFAULT_PRIMARY = '#161515';

function safeColor(hex?: string, fallback = DEFAULT_PRIMARY): THREE.Color {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return new THREE.Color(hex.trim());
  }
  return new THREE.Color(fallback);
}

/**
 * Generates a tileable 256x256 twill/jersey woven cloth normal map.
 * Follows thread-level weave relief rather than flat noise so close-ups read as textile.
 */
export function createClothWeaveNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const cell = 8; // 32 threads across tile

  const heightAt = (x: number, y: number): number => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    const fx = (x % cell) / cell;
    const fy = (y % cell) / cell;

    // 2/1 twill interlacement
    const warpOver = (gx + gy) % 3 < 2;
    const uProfile = Math.sin(fx * Math.PI);
    const vProfile = Math.sin(fy * Math.PI);

    // Subtle spun-yarn twist ripple
    const twist = 0.08 * Math.sin((fx * 4 + fy * 1.5) * Math.PI * 2);
    const warpH = uProfile * (warpOver ? 0.92 : 0.36) + twist;
    const weftH = vProfile * (warpOver ? 0.36 : 0.92) - twist;
    return Math.max(warpH, weftH);
  };

  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heightAt((x - 1 + size) % size, y);
      const hR = heightAt((x + 1) % size, y);
      const hU = heightAt(x, (y - 1 + size) % size);
      const hD = heightAt(x, (y + 1) % size);

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 10);
  return texture;
}

/** Skate deck: a rigid board with raised nose and tail, art on one face and grip tape on the other. */
export function buildSkateDeck(art: HTMLCanvasElement, woodHex: string): THREE.Group {
  const halfLength = 1.02;
  const halfWidth = 0.27;
  const thickness = 0.035;
  const rows = 72;
  const cols = 12;

  const halfWidthAt = (y: number) => {
    const past = Math.max(0, Math.abs(y) - (halfLength - halfWidth)) / halfWidth;
    return halfWidth * Math.sqrt(Math.max(0, 1 - past * past));
  };
  const kickAt = (y: number) => {
    const past = Math.max(0, Math.abs(y) - 0.64);
    return -(past * past) / (past + 0.14) * 0.62;
  };

  const surface = (isArt: boolean) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const y = -halfLength * Math.cos((r / rows) * Math.PI);
      const w = halfWidthAt(y);
      for (let c = 0; c <= cols; c++) {
        const s = (c / cols) * 2 - 1;
        const concave = -s * s * 0.022;
        pos.push(s * w, y, kickAt(y) + concave + (isArt ? thickness / 2 : -thickness / 2));
        uv.push(0.5 + (s * w) / halfWidth / 2, 0.5 + y / halfLength / 2);
        if (r < rows && c < cols) {
          const i = r * (cols + 1) + c;
          const j = i + cols + 1;
          if (isArt) idx.push(i, i + 1, j, i + 1, j + 1, j);
          else idx.push(i, j, i + 1, i + 1, j, j + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  const edge = new THREE.BufferGeometry();
  const edgePos: number[] = [];
  const edgeIdx: number[] = [];
  const outline: [number, number][] = [];
  for (let r = 0; r <= rows; r++) {
    const y = -halfLength * Math.cos((r / rows) * Math.PI);
    outline.push([halfWidthAt(y), y]);
  }
  for (let r = rows - 1; r > 0; r--) outline.push([-outline[r][0], outline[r][1]]);
  outline.forEach(([x, y], i) => {
    const z = kickAt(y) - (halfWidthAt(y) > 0 ? 0.022 : 0);
    edgePos.push(x, y, z + thickness / 2, x, y, z - thickness / 2);
    const a = i * 2;
    const b = ((i + 1) % outline.length) * 2;
    edgeIdx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  edge.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
  edge.setIndex(edgeIdx);
  edge.computeVertexNormals();

  const map = new THREE.CanvasTexture(art);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const group = new THREE.Group();
  const board = new THREE.Group();
  board.add(
    new THREE.Mesh(
      surface(true),
      new THREE.MeshPhysicalMaterial({ map, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 })
    ),
    new THREE.Mesh(surface(false), new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.97 })),
    new THREE.Mesh(
      edge,
      new THREE.MeshStandardMaterial({
        color: safeColor(woodHex, '#C9A96E'),
        roughness: 0.6,
        side: THREE.DoubleSide,
      })
    )
  );
  const metal = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.28 });
  for (const yOff of [-0.5, 0.5]) {
    for (const dx of [-0.07, 0.07]) {
      for (const dy of [-0.09, 0.09]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, thickness + 0.008, 12), metal);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(dx, yOff + dy, -0.001);
        board.add(bolt);
      }
    }
  }
  board.rotation.z = -0.14;
  group.add(board);
  return group;
}

export function disposeThreeGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const anyMat = mat as unknown as Record<string, unknown>;
        if (anyMat.map && typeof (anyMat.map as THREE.Texture).dispose === 'function') {
          (anyMat.map as THREE.Texture).dispose();
        }
        if (anyMat.normalMap && typeof (anyMat.normalMap as THREE.Texture).dispose === 'function') {
          (anyMat.normalMap as THREE.Texture).dispose();
        }
        mat.dispose();
      }
    }
  });
}
