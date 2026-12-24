import * as THREE from 'three';
import { buildSkateDeck } from './garment3d';
import { buildGarmentMold, GarmentSides } from './garmentMold';
import { drawFlatPattern } from './flatPattern';
import { layOutWornTop } from './wornGarment';
import { loadSidesFromGlb } from './glbLoader';
import { buildSuspendedRig, loadSidesFromPhotos } from './photoTo3DGarment';

export interface GarmentRequest {
  modelType: string;
  primaryColor: string;
  secondaryColor: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  modelGlbUrl?: string;
  accentColor?: string;
  maxAnisotropy?: number;
  withRig?: boolean;
}

const CACHE_LIMIT = 6;
const sidesCache = new Map<string, Promise<GarmentSides | null>>();

/** Cutting out photos is the slow step; the showroom, the inspect modal and the fitting room share it. */
export function loadSides(req: GarmentRequest): Promise<GarmentSides | null> {
  const key = [
    req.modelGlbUrl,
    req.frontImageUrl,
    req.backImageUrl,
    req.frontImageUrl ? '' : `${req.modelType}${req.primaryColor}${req.secondaryColor}`,
  ].join('|');
  const cached = sidesCache.get(key);
  if (cached) return cached;

  const load = async (): Promise<GarmentSides | null> => {
    const accent = req.accentColor || '#FF2E4C';
    if (req.modelGlbUrl) {
      const fromWorker = await loadSidesFromGlb(req.modelGlbUrl).catch((err) => {
        console.warn('GLB indisponível, recortando a foto no navegador:', err);
        return null;
      });
      if (fromWorker) return fromWorker;
    }
    if (req.frontImageUrl) return loadSidesFromPhotos(req.frontImageUrl, req.backImageUrl, accent);
    const flat = drawFlatPattern(req.modelType, req.primaryColor, req.secondaryColor);
    return loadSidesFromPhotos(flat.front.toDataURL(), flat.back.toDataURL(), accent);
  };

  const pending = load();
  sidesCache.set(key, pending);
  pending.then(
    (sides) => {
      if (!sides) sidesCache.delete(key);
    },
    () => sidesCache.delete(key)
  );
  if (sidesCache.size > CACHE_LIMIT) {
    const oldest = sidesCache.keys().next().value;
    if (oldest !== undefined) sidesCache.delete(oldest);
  }
  return pending;
}

/**
 * Single entry point for every 3D view of a product.
 * Resolves to null when the photo cannot become a garment, so callers show the photo instead.
 */
export async function createGarment(req: GarmentRequest): Promise<THREE.Group | null> {
  const modelType = (req.modelType || 'tshirt').toLowerCase();
  const sides = await loadSides({ ...req, modelType });
  if (modelType === 'skate') return sides && buildSkateDeck(sides.frontTexture, '#C9A96E');

  let mold = sides && buildGarmentMold(sides, modelType, req.maxAnisotropy);
  if (sides && !mold) {
    // Photographed on someone: take the piece off the person first
    const flat = await layOutWornTop(req).catch((err) => {
      console.warn('Não foi possível separar a peça da pessoa:', err);
      return null;
    });
    mold = flat && buildGarmentMold(flat, modelType, req.maxAnisotropy);
  }
  if (!mold) return null;

  if (req.withRig && modelType !== 'cap') {
    mold.group.add(buildSuspendedRig(mold.hangY - 0.03, mold.width, req.accentColor || '#FF2E4C'));
  }
  return mold.group;
}
