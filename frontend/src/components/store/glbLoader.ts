import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { disposeThreeGroup } from './garment3d';
import type { GarmentSides } from './garmentMold';

let sharedLoader: GLTFLoader | null = null;

function getGlbLoader(): GLTFLoader {
  if (!sharedLoader) {
    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    loader.setDRACOLoader(draco);
    sharedLoader = loader;
  }
  return sharedLoader;
}

function textureToCanvas(texture: THREE.Texture): HTMLCanvasElement | null {
  const image = texture.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!image?.width) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d')?.drawImage(image, 0, 0);
  return canvas;
}

/** Repaints the garment outline from the UVs of the worker's front shell. */
function silhouetteFromUv(geometry: THREE.BufferGeometry, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const uv = geometry.getAttribute('uv');
  const index = geometry.getIndex();
  if (!ctx || !uv) return canvas;
  ctx.beginPath();
  const count = index ? index.count : uv.count;
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = index ? index.getX(i + k) : i + k;
      const x = uv.getX(v) * w;
      const y = uv.getY(v) * h;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.fill('nonzero');
  ctx.stroke();
  return canvas;
}

function averageHex(texture: HTMLCanvasElement, silhouette: HTMLCanvasElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#181615';
  ctx.drawImage(texture, 0, 0, 48, 48);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(silhouette, 0, 0, 48, 48);
  const px = ctx.getImageData(0, 0, 48, 48).data;
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    sum[0] += px[i];
    sum[1] += px[i + 1];
    sum[2] += px[i + 2];
    n++;
  }
  if (!n) return '#181615';
  return `#${sum.map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The GPU worker's `.glb` carries the AI cutouts of the front and back photos, already registered to
 * each other. Its mesh is only an inflated outline, so we take the cutouts and sew our own mold.
 */
export async function loadSidesFromGlb(glbUrl: string): Promise<GarmentSides | null> {
  const gltf = await getGlbLoader().loadAsync(glbUrl);
  try {
    let front: THREE.Mesh | null = null;
    let back: THREE.Mesh | null = null;
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      if (name.startsWith('GarmentFront')) front = mesh;
      if (name.startsWith('GarmentBack')) back = mesh;
    });
    if (!front || !back) return null;
    const frontMesh = front as THREE.Mesh;
    const frontMap = (frontMesh.material as THREE.MeshStandardMaterial).map;
    const backMap = ((back as THREE.Mesh).material as THREE.MeshStandardMaterial).map;
    const frontTexture = frontMap && textureToCanvas(frontMap);
    const backTexture = backMap && textureToCanvas(backMap);
    if (!frontTexture || !backTexture) return null;
    const silhouette = silhouetteFromUv(frontMesh.geometry, frontTexture.width, frontTexture.height);
    return {
      frontTexture,
      backTexture,
      silhouette,
      dominantHex: averageHex(frontTexture, silhouette),
    };
  } finally {
    disposeThreeGroup(gltf.scene);
  }
}
