import { Router } from 'express';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest, requireSuperAdmin } from '../middlewares/auth.middleware';
import { uploadImage, uploadFavicon } from '../middlewares/upload.middleware';
import { deleteUploadFile } from '../lib/files';
import { discardUpload } from '../lib/siteAccess';

const router = Router();

// GET /api/brand (public)
router.get('/', async (_req, res) => {
  try {
    let config = await prisma.brandConfig.findFirst();
    if (!config) {
      config = await prisma.brandConfig.create({
        data: { brandName: 'UNDERGROUND 027', logoImageUrl: null },
      });
    }
    res.json(config);
  } catch (error) {
    console.error('Get brand config error:', error);
    res.status(500).json({ error: 'Erro ao buscar configuração da marca' });
  }
});

// PUT /api/brand/logo (SUPER_ADMIN)
router.put(
  '/logo',
  authMiddleware,
  requireSuperAdmin,
  uploadImage.single('image'),
  async (req: AuthRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Selecione uma imagem para a logo do header.' });
        return;
      }

      const nextUrl = `/uploads/images/${req.file.filename}`;
      const existing = await prisma.brandConfig.findFirst();

      const updated = existing
        ? await prisma.brandConfig.update({
            where: { id: existing.id },
            data: { logoImageUrl: nextUrl },
          })
        : await prisma.brandConfig.create({
            data: { brandName: 'UNDERGROUND 027', logoImageUrl: nextUrl },
          });

      if (existing?.logoImageUrl && existing.logoImageUrl !== nextUrl) {
        deleteUploadFile(existing.logoImageUrl);
      }

      res.json(updated);
    } catch (error) {
      discardUpload(req);
      console.error('Update brand logo error:', error);
      res.status(500).json({ error: 'Erro ao salvar imagem da logo' });
    }
  }
);

// DELETE /api/brand/logo (SUPER_ADMIN)
router.delete('/logo', authMiddleware, requireSuperAdmin, async (_req, res) => {
  try {
    const existing = await prisma.brandConfig.findFirst();
    if (!existing) {
      res.json({ logoImageUrl: null, faviconImageUrl: null, brandName: 'UNDERGROUND 027' });
      return;
    }

    const oldUrl = existing.logoImageUrl;
    const updated = await prisma.brandConfig.update({
      where: { id: existing.id },
      data: { logoImageUrl: null },
    });

    if (oldUrl) {
      deleteUploadFile(oldUrl);
    }

    res.json(updated);
  } catch (error) {
    console.error('Delete brand logo error:', error);
    res.status(500).json({ error: 'Erro ao remover logo do header' });
  }
});

// PUT /api/brand/favicon (SUPER_ADMIN)
router.put(
  '/favicon',
  authMiddleware,
  requireSuperAdmin,
  uploadFavicon.single('image'),
  async (req: AuthRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Selecione uma imagem para o favicon.' });
        return;
      }

      const nextUrl = `/uploads/images/${req.file.filename}`;
      const existing = await prisma.brandConfig.findFirst();

      const updated = existing
        ? await prisma.brandConfig.update({
            where: { id: existing.id },
            data: { faviconImageUrl: nextUrl },
          })
        : await prisma.brandConfig.create({
            data: { brandName: 'UNDERGROUND 027', faviconImageUrl: nextUrl },
          });

      if (existing?.faviconImageUrl && existing.faviconImageUrl !== nextUrl) {
        deleteUploadFile(existing.faviconImageUrl);
      }

      res.json(updated);
    } catch (error) {
      discardUpload(req);
      console.error('Update brand favicon error:', error);
      res.status(500).json({ error: 'Erro ao salvar imagem do favicon' });
    }
  }
);

// DELETE /api/brand/favicon (SUPER_ADMIN)
router.delete('/favicon', authMiddleware, requireSuperAdmin, async (_req, res) => {
  try {
    const existing = await prisma.brandConfig.findFirst();
    if (!existing) {
      res.json({ logoImageUrl: null, faviconImageUrl: null, brandName: 'UNDERGROUND 027' });
      return;
    }

    const oldUrl = existing.faviconImageUrl;
    const updated = await prisma.brandConfig.update({
      where: { id: existing.id },
      data: { faviconImageUrl: null },
    });

    if (oldUrl) {
      deleteUploadFile(oldUrl);
    }

    res.json(updated);
  } catch (error) {
    console.error('Delete brand favicon error:', error);
    res.status(500).json({ error: 'Erro ao remover favicon' });
  }
});

export default router;
