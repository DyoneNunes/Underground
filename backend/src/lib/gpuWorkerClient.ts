import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import prisma from './prisma';
import { deleteUploadFile } from './files';

const activePollers = new Map<string, boolean>();
const UPLOADS_ROOT = path.resolve(__dirname, '..', '..', 'uploads');
const MODELS_DIR = path.join(UPLOADS_ROOT, 'models');
const GLB_MAGIC_UINT32 = 0x46546c67; // "glTF" little-endian

export function getGpuWorkerUrl(): string {
  return (process.env.GPU_WORKER_URL || '').trim().replace(/\/+$/, '');
}

export function isGpuWorkerConfigured(): boolean {
  return Boolean(getGpuWorkerUrl());
}

export function verifyWorkerSecret(provided?: string | string[]): boolean {
  const expected = (process.env.GPU_WORKER_SECRET || '').trim();
  if (!expected) return false;
  const candidate = Array.isArray(provided) ? provided[0] : provided;
  if (!candidate || typeof candidate !== 'string') return false;

  const expectedBuf = Buffer.from(expected, 'utf8');
  const candidateBuf = Buffer.from(candidate.trim(), 'utf8');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

export function isValidGlbBuffer(buf: Buffer): boolean {
  return buf.length >= 20 && buf.readUInt32LE(0) === GLB_MAGIC_UINT32;
}

function resolveUploadDiskPath(publicUrl?: string | null): string | null {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return null;
  const resolved = path.resolve(__dirname, '..', '..', `.${publicUrl}`);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return resolved;
}

async function readUploadBlob(publicUrl?: string | null): Promise<{ blob: Blob; filename: string } | null> {
  const diskPath = resolveUploadDiskPath(publicUrl);
  if (!diskPath) return null;
  try {
    const bytes = await fs.promises.readFile(diskPath);
    const ext = path.extname(diskPath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    return {
      blob: new Blob([bytes], { type: mime }),
      filename: path.basename(diskPath),
    };
  } catch {
    return null;
  }
}

/**
 * Validates and persists a rendered `.glb` binary for a product, updating PostgreSQL cleanly.
 */
export async function saveRenderedGlbFile(productId: string, glbBuffer: Buffer) {
  if (!isValidGlbBuffer(glbBuffer)) {
    throw new Error('Arquivo GLB inválido recebido do servidor GPU.');
  }

  const existing = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, modelGlbUrl: true },
  });
  if (!existing) {
    throw new Error('Produto não encontrado para salvar o modelo 3D.');
  }

  await fs.promises.mkdir(MODELS_DIR, { recursive: true });
  const filename = `${productId}-${uuidv4().slice(0, 8)}.glb`;
  const targetPath = path.join(MODELS_DIR, filename);
  await fs.promises.writeFile(targetPath, glbBuffer);

  const publicUrl = `/uploads/models/${filename}`;
  const updated = await prisma.product.update({
    where: { id: productId },
    data: {
      modelGlbUrl: publicUrl,
      model3dStatus: 'ready',
      model3dError: null,
    },
  });

  if (existing.modelGlbUrl && existing.modelGlbUrl !== publicUrl) {
    deleteUploadFile(existing.modelGlbUrl);
  }

  return updated;
}

function workerHeaders(): Record<string, string> {
  const secret = (process.env.GPU_WORKER_SECRET || '').trim();
  return secret ? { 'X-Worker-Secret': secret } : {};
}

async function pollJobUntilComplete(productId: string, jobId: string): Promise<void> {
  if (activePollers.get(productId)) return;
  activePollers.set(productId, true);

  const baseUrl = getGpuWorkerUrl();
  const maxAttempts = 120; // ~6 minutes (3s interval)

  try {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => setTimeout(r, 3000));

      const current = await prisma.product.findUnique({
        where: { id: productId },
        select: { model3dStatus: true },
      });
      if (!current || current.model3dStatus === 'ready' || current.model3dStatus === 'failed') {
        return;
      }

      const statusRes = await fetch(`${baseUrl}/jobs/${encodeURIComponent(jobId)}`, {
        headers: workerHeaders(),
      });
      if (!statusRes.ok) {
        if (statusRes.status === 404) {
          await prisma.product.update({
            where: { id: productId },
            data: { model3dStatus: 'failed', model3dError: 'Job não encontrado no servidor GPU.' },
          });
          return;
        }
        continue;
      }

      const payload = (await statusRes.json()) as {
        status?: string;
        error?: string;
      };

      if (payload.status === 'failed') {
        await prisma.product.update({
          where: { id: productId },
          data: {
            model3dStatus: 'failed',
            model3dError: payload.error || 'Erro ao renderizar peça na GPU.',
          },
        });
        return;
      }

      if (payload.status === 'ready') {
        const resultRes = await fetch(`${baseUrl}/jobs/${encodeURIComponent(jobId)}/result`, {
          headers: workerHeaders(),
        });
        if (!resultRes.ok) {
          throw new Error(`Falha ao baixar .glb do servidor GPU (HTTP ${resultRes.status}).`);
        }
        const arrayBuf = await resultRes.arrayBuffer();
        await saveRenderedGlbFile(productId, Buffer.from(arrayBuf));
        return;
      }
    }

    await prisma.product.update({
      where: { id: productId },
      data: {
        model3dStatus: 'failed',
        model3dError: 'Tempo limite excedido aguardando o servidor GPU via Tailscale.',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido no servidor GPU';
    await prisma.product
      .update({
        where: { id: productId },
        data: { model3dStatus: 'failed', model3dError: msg.slice(0, 300) },
      })
      .catch(() => {});
  } finally {
    activePollers.delete(productId);
  }
}

/**
 * Enqueues a garment 3D reconstruction + `.glb` bake job to the remote Tailscale GTX 1650 worker.
 * Safe no-op when `GPU_WORKER_URL` is not configured.
 */
export async function enqueueProduct3DRender(productId: string): Promise<{
  dispatched: boolean;
  reason?: string;
}> {
  const baseUrl = getGpuWorkerUrl();
  if (!baseUrl) {
    return { dispatched: false, reason: 'GPU_WORKER_URL não configurada no backend.' };
  }

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || !product.imageUrl) {
    return { dispatched: false, reason: 'Produto sem imagem frontal para renderizar.' };
  }

  const frontFile = await readUploadBlob(product.imageUrl);
  if (!frontFile) {
    await prisma.product.update({
      where: { id: productId },
      data: {
        model3dStatus: 'failed',
        model3dError: 'Imagem frontal não encontrada no disco do servidor.',
      },
    });
    return { dispatched: false, reason: 'Imagem frontal ausente em disco.' };
  }

  const backFile = product.backImageUrl ? await readUploadBlob(product.backImageUrl) : null;

  await prisma.product.update({
    where: { id: productId },
    data: { model3dStatus: 'queued', model3dError: null },
  });

  const form = new FormData();
  form.append('product_id', product.id);
  form.append('model_type', product.model3dType || 'tshirt');
  form.append('primary_color', product.primaryColor || '#141312');
  form.append('secondary_color', product.secondaryColor || '#FF2E4C');
  form.append('front_image', frontFile.blob, frontFile.filename);
  if (backFile) {
    form.append('back_image', backFile.blob, backFile.filename);
  }

  const internalBase = (process.env.BACKEND_INTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (internalBase) {
    form.append('callback_url', `${internalBase}/api/products/${product.id}/model-3d`);
  }

  try {
    const res = await fetch(`${baseUrl}/jobs/render-garment`, {
      method: 'POST',
      headers: workerHeaders(),
      body: form,
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GPU Worker HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }

    const data = (await res.json()) as { job_id?: string };
    await prisma.product.update({
      where: { id: productId },
      data: { model3dStatus: 'processing', model3dError: null },
    });

    if (data.job_id) {
      void pollJobUntilComplete(productId, data.job_id);
    }

    return { dispatched: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao contatar servidor GPU Tailscale.';
    console.warn(`GPU dispatch failed for product ${productId}:`, msg);
    await prisma.product.update({
      where: { id: productId },
      data: { model3dStatus: 'failed', model3dError: msg.slice(0, 300) },
    });
    return { dispatched: false, reason: msg };
  }
}
