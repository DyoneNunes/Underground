import { Router } from 'express';
import prisma from '../lib/prisma';
import {
  authMiddleware,
  AuthRequest,
  canAccessSite,
  forbid,
  scopeSiteId,
} from '../middlewares/auth.middleware';
import { requireSiteOwnership, discardUpload } from '../lib/siteAccess';
import { uploadProductImages, uploadGlbModel } from '../middlewares/upload.middleware';
import { deleteUploadFile } from '../lib/files';
import {
  enqueueProduct3DRender,
  isGpuWorkerConfigured,
  isValidGlbBuffer,
  saveRenderedGlbFile,
  verifyWorkerSecret,
} from '../lib/gpuWorkerClient';

const router = Router();
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_PAYMENT_NOTE = 120;
const ALLOWED_MODEL_3D_TYPES = new Set([
  'tshirt',
  'hoodie',
  'jacket',
  'cap',
  'pants',
  'skate',
]);

async function resolveSiteId(siteParam?: unknown): Promise<string | undefined> {
  if (!siteParam) return undefined;
  const str = String(siteParam).trim();
  if (!str) return undefined;
  const site = await prisma.site.findFirst({
    where: {
      OR: [{ id: str }, { slug: str.toLowerCase() }],
    },
    select: { id: true },
  });
  return site?.id;
}

function getUploadedFiles(req: AuthRequest) {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return {
    frontFile: files?.image?.[0],
    backFile: files?.backImage?.[0],
  };
}

// GET /api/products?site=store (public)
router.get('/', async (req, res) => {
  try {
    const { site } = req.query;
    const siteId = await resolveSiteId(site || 'store');

    const where: Record<string, unknown> = { active: true };
    if (siteId) where.siteId = siteId;

    const products = await prisma.product.findMany({
      where,
      orderBy: [{ featured: 'desc' }, { order: 'asc' }, { createdAt: 'desc' }],
    });

    res.json(products);
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({ error: 'Erro ao buscar produtos' });
  }
});

// GET /api/products/gpu-status (admin)
router.get('/gpu-status', authMiddleware, (_req, res) => {
  res.json({ configured: isGpuWorkerConfigured() });
});

// GET /api/products/all?site=... (admin)
router.get('/all', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { site } = req.query;
    const siteId = scopeSiteId(req, await resolveSiteId(site));

    const where: Record<string, unknown> = {};
    if (siteId) where.siteId = siteId;

    const products = await prisma.product.findMany({
      where,
      orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
    });

    res.json(products);
  } catch (error) {
    console.error('Get all products error:', error);
    res.status(500).json({ error: 'Erro ao buscar produtos' });
  }
});

// POST /api/products
router.post(
  '/',
  authMiddleware,
  uploadProductImages.fields([
    { name: 'image', maxCount: 1 },
    { name: 'backImage', maxCount: 1 },
  ]),
  async (req: AuthRequest, res) => {
    try {
      const {
        name,
        description,
        price,
        category,
        sizes,
        badge,
        paymentNote,
        model3dType,
        primaryColor,
        secondaryColor,
        inStock,
        featured,
        order,
        siteId,
        siteType,
      } = req.body;

      const { frontFile, backFile } = getUploadedFiles(req);
      const targetSiteId = await resolveSiteId(siteId || siteType || 'store');

      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanDesc = typeof description === 'string' ? description.trim() : '';

      if (!cleanName || !targetSiteId) {
        discardUpload(req);
        res.status(400).json({ error: 'Nome do produto e unidade são obrigatórios' });
        return;
      }

      if (!canAccessSite(req, targetSiteId)) {
        discardUpload(req);
        forbid(res);
        return;
      }

      if (primaryColor && !HEX_COLOR.test(String(primaryColor))) {
        discardUpload(req);
        res.status(400).json({ error: 'Cor principal inválida. Use #RRGGBB.' });
        return;
      }

      if (secondaryColor && !HEX_COLOR.test(String(secondaryColor))) {
        discardUpload(req);
        res.status(400).json({ error: 'Cor secundária inválida. Use #RRGGBB.' });
        return;
      }

      const parsedPrice = price !== undefined && price !== '' ? Number(price) : 0;
      const parsedOrder = order !== undefined && order !== '' ? parseInt(String(order), 10) : 0;
      const safeModelType =
        typeof model3dType === 'string' && ALLOWED_MODEL_3D_TYPES.has(model3dType)
          ? model3dType
          : 'tshirt';

      const product = await prisma.product.create({
        data: {
          name: cleanName,
          description: cleanDesc || 'Peça autoral Underground 027 em modelagem street.',
          price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
          category: typeof category === 'string' && category.trim() ? category.trim() : 'camiseta',
          sizes: typeof sizes === 'string' && sizes.trim() ? sizes.trim() : 'P, M, G, GG',
          badge: typeof badge === 'string' && badge.trim() ? badge.trim() : null,
          // Left out = the schema's default sentence; empty = no sentence
          paymentNote:
            paymentNote === undefined
              ? undefined
              : String(paymentNote).trim().slice(0, MAX_PAYMENT_NOTE),
          model3dType: safeModelType,
          primaryColor: primaryColor ? String(primaryColor) : '#141312',
          secondaryColor: secondaryColor ? String(secondaryColor) : '#FF2E4C',
          imageUrl: frontFile ? `/uploads/images/${frontFile.filename}` : '',
          backImageUrl: backFile ? `/uploads/images/${backFile.filename}` : null,
          model3dStatus: frontFile && isGpuWorkerConfigured() ? 'queued' : 'none',
          inStock: inStock === undefined ? true : inStock === 'true' || inStock === true,
          featured: featured === 'true' || featured === true,
          order: Number.isFinite(parsedOrder) ? parsedOrder : 0,
          siteId: targetSiteId,
        },
      });

      if (frontFile && isGpuWorkerConfigured()) {
        void enqueueProduct3DRender(product.id);
      }

      res.status(201).json(product);
    } catch (error) {
      discardUpload(req);
      console.error('Create product error:', error);
      res.status(500).json({ error: 'Erro ao cadastrar produto' });
    }
  }
);

// PUT /api/products/:id
router.put(
  '/:id',
  authMiddleware,
  requireSiteOwnership('product'),
  uploadProductImages.fields([
    { name: 'image', maxCount: 1 },
    { name: 'backImage', maxCount: 1 },
  ]),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.product.findUnique({ where: { id } });
      if (!existing) {
        discardUpload(req);
        res.status(404).json({ error: 'Produto não encontrado' });
        return;
      }

      const {
        name,
        description,
        price,
        category,
        sizes,
        badge,
        paymentNote,
        model3dType,
        primaryColor,
        secondaryColor,
        inStock,
        featured,
        active,
        order,
        siteId,
        siteType,
      } = req.body;

      const { frontFile, backFile } = getUploadedFiles(req);
      const data: Record<string, unknown> = {};

      if (name !== undefined) {
        const cleanName = String(name).trim();
        if (!cleanName) {
          discardUpload(req);
          res.status(400).json({ error: 'Nome do produto não pode ficar vazio.' });
          return;
        }
        data.name = cleanName;
      }
      if (description !== undefined) data.description = String(description);
      if (price !== undefined && price !== '') {
        const parsedPrice = Number(price);
        if (Number.isFinite(parsedPrice) && parsedPrice >= 0) {
          data.price = parsedPrice;
        }
      }
      if (category !== undefined) data.category = String(category).trim() || 'camiseta';
      if (sizes !== undefined) data.sizes = String(sizes).trim() || 'P, M, G, GG';
      if (badge !== undefined) data.badge = String(badge).trim() || null;
      if (paymentNote !== undefined) {
        data.paymentNote = String(paymentNote ?? '').trim().slice(0, MAX_PAYMENT_NOTE);
      }
      if (model3dType !== undefined) {
        const m = String(model3dType);
        if (ALLOWED_MODEL_3D_TYPES.has(m)) data.model3dType = m;
      }
      if (primaryColor !== undefined && primaryColor !== '') {
        if (!HEX_COLOR.test(String(primaryColor))) {
          discardUpload(req);
          res.status(400).json({ error: 'Cor principal inválida. Use #RRGGBB.' });
          return;
        }
        data.primaryColor = String(primaryColor);
      }
      if (secondaryColor !== undefined && secondaryColor !== '') {
        if (!HEX_COLOR.test(String(secondaryColor))) {
          discardUpload(req);
          res.status(400).json({ error: 'Cor secundária inválida. Use #RRGGBB.' });
          return;
        }
        data.secondaryColor = String(secondaryColor);
      }
      if (inStock !== undefined) data.inStock = inStock === 'true' || inStock === true;
      if (featured !== undefined) data.featured = featured === 'true' || featured === true;
      if (active !== undefined) data.active = active === 'true' || active === true;
      if (order !== undefined && order !== '') {
        const parsedOrder = parseInt(String(order), 10);
        if (Number.isFinite(parsedOrder)) data.order = parsedOrder;
      }

      const targetSiteId = await resolveSiteId(siteId || siteType);
      if (targetSiteId) {
        if (!canAccessSite(req, targetSiteId)) {
          discardUpload(req);
          forbid(res);
          return;
        }
        data.siteId = targetSiteId;
      }

      if (frontFile) data.imageUrl = `/uploads/images/${frontFile.filename}`;
      if (backFile) data.backImageUrl = `/uploads/images/${backFile.filename}`;

      const photosChanged = Boolean(frontFile || backFile);
      const shouldRenderGpu =
        isGpuWorkerConfigured() &&
        (photosChanged || req.body.regenerate3d === 'true' || req.body.regenerate3d === true);

      if (photosChanged) {
        data.modelGlbUrl = null;
        data.model3dError = null;
        data.model3dStatus = shouldRenderGpu ? 'queued' : 'none';
      } else if (shouldRenderGpu) {
        data.model3dStatus = 'queued';
        data.model3dError = null;
      }

      const updated = await prisma.product.update({
        where: { id },
        data,
      });

      if (frontFile && existing.imageUrl && existing.imageUrl !== updated.imageUrl) {
        deleteUploadFile(existing.imageUrl);
      }
      if (backFile && existing.backImageUrl && existing.backImageUrl !== updated.backImageUrl) {
        deleteUploadFile(existing.backImageUrl);
      }
      if (photosChanged && existing.modelGlbUrl) {
        deleteUploadFile(existing.modelGlbUrl);
      }

      if (shouldRenderGpu && updated.imageUrl) {
        void enqueueProduct3DRender(updated.id);
      }

      res.json(updated);
    } catch (error) {
      discardUpload(req);
      console.error('Update product error:', error);
      res.status(500).json({ error: 'Erro ao atualizar produto' });
    }
  }
);

// POST /api/products/:id/generate-3d (admin: enqueue remote Tailscale GPU render)
router.post(
  '/:id/generate-3d',
  authMiddleware,
  requireSiteOwnership('product'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id);
      if (!isGpuWorkerConfigured()) {
        res.status(503).json({
          error:
            'Servidor GPU não configurado. Defina GPU_WORKER_URL e GPU_WORKER_SECRET no .env do servidor.',
        });
        return;
      }

      const result = await enqueueProduct3DRender(id);
      const updated = await prisma.product.findUnique({ where: { id } });

      if (!result.dispatched) {
        res.status(502).json({
          error: result.reason || 'Não foi possível enviar o trabalho para o servidor GPU.',
          product: updated,
        });
        return;
      }

      res.status(202).json({
        message: 'Peça enviada para renderização no servidor GPU.',
        product: updated,
      });
    } catch (error) {
      console.error('Generate 3D error:', error);
      res.status(500).json({ error: 'Erro ao iniciar renderização 3D no servidor GPU' });
    }
  }
);

// POST /api/products/:id/model-3d (GPU Worker webhook via Tailscale)
router.post(
  '/:id/model-3d',
  (req, res, next) => {
    if (!verifyWorkerSecret(req.headers['x-worker-secret'])) {
      res.status(401).json({ error: 'Worker secret inválido' });
      return;
    }
    next();
  },
  uploadGlbModel.single('model'),
  async (req, res) => {
    try {
      const id = String(req.params.id);
      if (req.file) {
        if (!isValidGlbBuffer(req.file.buffer)) {
          res.status(400).json({ error: 'Arquivo enviado não é um binário glTF (.glb) válido.' });
          return;
        }
        const updated = await saveRenderedGlbFile(id, req.file.buffer);
        res.json({ status: 'ready', product: updated });
        return;
      }

      const status = typeof req.body?.status === 'string' ? req.body.status : '';
      const errMsg = typeof req.body?.error === 'string' ? req.body.error : null;

      if (status === 'failed') {
        const updated = await prisma.product.update({
          where: { id },
          data: {
            model3dStatus: 'failed',
            model3dError: errMsg || 'Falha na renderização 3D no servidor GPU.',
          },
        });
        res.json({ status: 'failed', product: updated });
        return;
      }

      res.status(400).json({ error: 'Envie o arquivo .glb no campo "model" ou status="failed".' });
    } catch (error) {
      console.error('Save GLB callback error:', error);
      res.status(500).json({ error: 'Erro ao salvar modelo 3D renderizado' });
    }
  }
);

// DELETE /api/products/:id
router.delete(
  '/:id',
  authMiddleware,
  requireSiteOwnership('product'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id);
      const existing = await prisma.product.findUnique({ where: { id } });
      await prisma.product.delete({ where: { id } });
      deleteUploadFile(existing?.imageUrl);
      deleteUploadFile(existing?.backImageUrl);
      deleteUploadFile(existing?.modelGlbUrl);
      res.json({ message: 'Produto excluído com sucesso' });
    } catch (error) {
      console.error('Delete product error:', error);
      res.status(500).json({ error: 'Erro ao excluir produto' });
    }
  }
);

export default router;
