import { Router, Response, NextFunction } from 'express';
import prisma from '../lib/prisma';
import {
  authMiddleware,
  AuthRequest,
  canAccessSite,
  forbid,
} from '../middlewares/auth.middleware';
import { uploadImage } from '../middlewares/upload.middleware';
import { deleteUploadFile } from '../lib/files';
import {
  ALLOWED_SECTION_KEYS,
  isAllowedSectionKey,
  getDefaultSectionsForSite,
  resolveSiteSections,
  SectionKey,
  SiteDefaultsInput,
} from '../lib/sections';

interface SectionAuthRequest extends AuthRequest {
  resolvedSite?: SiteDefaultsInput;
}

const router = Router();

async function resolveSite(siteParam?: string): Promise<SiteDefaultsInput | null> {
  if (!siteParam) return null;
  const str = siteParam.trim();
  if (!str) return null;

  return prisma.site.findFirst({
    where: {
      OR: [{ id: str }, { slug: str.toLowerCase() }],
    },
    select: {
      id: true,
      slug: true,
      hasAgenda: true,
      hasWhatsappCard: true,
      hasMusicPlayer: true,
    },
  });
}

/**
 * Validates site existence, tenant authorization, and sectionKey whitelist
 * BEFORE multer writes any uploaded file to disk.
 */
const verifySectionWriteAccess = async (
  req: SectionAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const siteParam = req.params.site ? String(req.params.site) : undefined;
    const site = await resolveSite(siteParam);

    if (!site) {
      res.status(404).json({ error: 'Site não encontrado' });
      return;
    }

    if (!canAccessSite(req, site.id)) {
      forbid(res);
      return;
    }

    if (req.params.sectionKey !== undefined && !isAllowedSectionKey(String(req.params.sectionKey))) {
      res.status(400).json({
        error: 'Seção inválida. Apenas seções existentes podem ser configuradas.',
      });
      return;
    }

    req.resolvedSite = site;
    next();
  } catch (error) {
    console.error('Verify section access error:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
};

// GET /api/sections?site=<slugOrId> (public)
router.get('/', async (req, res) => {
  try {
    const { site: siteParam } = req.query;
    if (!siteParam || typeof siteParam !== 'string') {
      res.status(400).json({ error: 'Parâmetro site é obrigatório' });
      return;
    }

    const site = await resolveSite(siteParam);
    if (!site) {
      res.status(404).json({ error: 'Site não encontrado' });
      return;
    }

    const rows = await prisma.siteSection.findMany({
      where: { siteId: site.id },
    });

    res.json(resolveSiteSections(site, rows));
  } catch (error) {
    console.error('Get sections error:', error);
    res.status(500).json({ error: 'Erro ao buscar configuração de seções' });
  }
});

// PUT /api/sections/:site (admin: update enabled flags and display order)
router.put(
  '/:site',
  authMiddleware,
  verifySectionWriteAccess,
  async (req: SectionAuthRequest, res) => {
    try {
      const site = req.resolvedSite!;
      const { sections } = req.body;

      if (
        !Array.isArray(sections) ||
        sections.length === 0 ||
        sections.length > ALLOWED_SECTION_KEYS.length
      ) {
        res.status(400).json({
          error: `Informe entre 1 e ${ALLOWED_SECTION_KEYS.length} seções válidas.`,
        });
        return;
      }

      const seen = new Set<SectionKey>();
      const normalized: Array<{
        sectionKey: SectionKey;
        enabled: boolean;
        order: number;
      }> = [];

      for (let idx = 0; idx < sections.length; idx++) {
        const entry = sections[idx];
        if (!entry || typeof entry !== 'object' || !isAllowedSectionKey(entry.sectionKey)) {
          res.status(400).json({
            error: 'Seção inválida. Apenas seções existentes podem ser configuradas.',
          });
          return;
        }
        if (seen.has(entry.sectionKey)) {
          res.status(400).json({ error: `Seção duplicada: ${entry.sectionKey}` });
          return;
        }
        seen.add(entry.sectionKey);

        const orderVal =
          typeof entry.order === 'number' && Number.isInteger(entry.order)
            ? entry.order
            : idx;

        normalized.push({
          sectionKey: entry.sectionKey,
          enabled: Boolean(entry.enabled),
          order: orderVal,
        });
      }

      await prisma.$transaction(async (tx) => {
        for (const item of normalized) {
          await tx.siteSection.upsert({
            where: {
              siteId_sectionKey: {
                siteId: site.id,
                sectionKey: item.sectionKey,
              },
            },
            update: {
              enabled: item.enabled,
              order: item.order,
            },
            create: {
              siteId: site.id,
              sectionKey: item.sectionKey,
              enabled: item.enabled,
              order: item.order,
              backgroundImageUrl: null,
            },
          });
        }

        const flagUpdates: Partial<{
          hasAgenda: boolean;
          hasWhatsappCard: boolean;
          hasMusicPlayer: boolean;
        }> = {};

        const agendaItem = normalized.find((i) => i.sectionKey === 'agenda');
        const whatsappItem = normalized.find((i) => i.sectionKey === 'whatsapp');
        const musicItem = normalized.find((i) => i.sectionKey === 'music');

        if (agendaItem !== undefined) flagUpdates.hasAgenda = agendaItem.enabled;
        if (whatsappItem !== undefined) flagUpdates.hasWhatsappCard = whatsappItem.enabled;
        if (musicItem !== undefined) flagUpdates.hasMusicPlayer = musicItem.enabled;

        if (Object.keys(flagUpdates).length > 0) {
          await tx.site.update({
            where: { id: site.id },
            data: flagUpdates,
          });
        }
      });

      const [updatedSite, updatedRows] = await Promise.all([
        prisma.site.findUnique({
          where: { id: site.id },
          select: {
            id: true,
            slug: true,
            hasAgenda: true,
            hasWhatsappCard: true,
            hasMusicPlayer: true,
          },
        }),
        prisma.siteSection.findMany({
          where: { siteId: site.id },
        }),
      ]);

      res.json(resolveSiteSections(updatedSite || site, updatedRows));
    } catch (error) {
      console.error('Update sections error:', error);
      res.status(500).json({ error: 'Erro ao salvar configuração de seções' });
    }
  }
);

// PUT /api/sections/:site/:sectionKey/background (admin: upload background image)
router.put(
  '/:site/:sectionKey/background',
  authMiddleware,
  verifySectionWriteAccess,
  uploadImage.single('image'),
  async (req: SectionAuthRequest, res) => {
    try {
      const site = req.resolvedSite!;
      const sectionKey = String(req.params.sectionKey) as SectionKey;

      if (!req.file) {
        res.status(400).json({ error: 'Imagem obrigatória' });
        return;
      }

      const existing = await prisma.siteSection.findUnique({
        where: {
          siteId_sectionKey: {
            siteId: site.id,
            sectionKey,
          },
        },
      });

      const defaultEntry = getDefaultSectionsForSite(site).find(
        (d) => d.sectionKey === sectionKey
      )!;
      const nextBgUrl = `/uploads/images/${req.file.filename}`;

      await prisma.siteSection.upsert({
        where: {
          siteId_sectionKey: {
            siteId: site.id,
            sectionKey,
          },
        },
        update: {
          backgroundImageUrl: nextBgUrl,
        },
        create: {
          siteId: site.id,
          sectionKey,
          enabled: defaultEntry.enabled,
          order: defaultEntry.order,
          backgroundImageUrl: nextBgUrl,
        },
      });

      if (existing?.backgroundImageUrl) {
        deleteUploadFile(existing.backgroundImageUrl);
      }

      const rows = await prisma.siteSection.findMany({
        where: { siteId: site.id },
      });

      res.json(resolveSiteSections(site, rows));
    } catch (error) {
      console.error('Upload section background error:', error);
      res.status(500).json({ error: 'Erro ao enviar imagem de fundo da seção' });
    }
  }
);

// DELETE /api/sections/:site/:sectionKey/background (admin: clear background image)
router.delete(
  '/:site/:sectionKey/background',
  authMiddleware,
  verifySectionWriteAccess,
  async (req: SectionAuthRequest, res) => {
    try {
      const site = req.resolvedSite!;
      const sectionKey = String(req.params.sectionKey) as SectionKey;

      const existing = await prisma.siteSection.findUnique({
        where: {
          siteId_sectionKey: {
            siteId: site.id,
            sectionKey,
          },
        },
      });

      if (existing?.backgroundImageUrl) {
        await prisma.siteSection.update({
          where: { id: existing.id },
          data: { backgroundImageUrl: null },
        });
        deleteUploadFile(existing.backgroundImageUrl);
      }

      const rows = await prisma.siteSection.findMany({
        where: { siteId: site.id },
      });

      res.json(resolveSiteSections(site, rows));
    } catch (error) {
      console.error('Delete section background error:', error);
      res.status(500).json({ error: 'Erro ao remover imagem de fundo da seção' });
    }
  }
);

export default router;
