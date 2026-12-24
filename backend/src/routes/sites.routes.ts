import { Router } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest, requireSuperAdmin, canAccessSite, isSuperAdmin, forbid } from '../middlewares/auth.middleware';
import { getDefaultSectionsForSite } from '../lib/sections';
import { deleteUploadFile } from '../lib/files';
import { SAFE_USER_SELECT, validateUserFields, formatSafeUser } from '../lib/userValidation';

// Campos com efeito global (rota pública, site padrão, visibilidade) — só SUPER_ADMIN
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const PRIVILEGED_SITE_FIELDS = ['slug', 'active', 'order', 'isDefault', 'isTemplate', 'isFixed'];
const RESERVED_SLUGS = new Set(['admin', 'api', 'login', 'uploads', '_next', 'store', 'loja']);

const router = Router();

function sanitizeSlug(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// GET /api/sites - Active sites (public)
router.get('/', async (_req, res) => {
  try {
    const sites = await prisma.site.findMany({
      where: { active: true },
      orderBy: [{ isDefault: 'desc' }, { order: 'asc' }],
    });
    res.json(sites);
  } catch (error) {
    console.error('Get sites error:', error);
    res.status(500).json({ error: 'Erro ao buscar sites' });
  }
});

// GET /api/sites/all - All sites (admin)
router.get('/all', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const sites = await prisma.site.findMany({
      where: isSuperAdmin(req) ? {} : { id: req.userSiteId || '__no_site__' },
      orderBy: [{ isDefault: 'desc' }, { order: 'asc' }],
    });
    res.json(sites);
  } catch (error) {
    console.error('Get all sites error:', error);
    res.status(500).json({ error: 'Erro ao buscar sites' });
  }
});

// GET /api/sites/:slugOrId - Get single site by slug or ID (public)
router.get('/:slugOrId', async (req, res) => {
  try {
    const { slugOrId } = req.params;
    const site = await prisma.site.findFirst({
      where: {
        OR: [
          { slug: slugOrId },
          { id: slugOrId },
        ],
      },
    });

    if (!site) {
      res.status(404).json({ error: 'Site não encontrado' });
      return;
    }

    res.json(site);
  } catch (error) {
    console.error('Get site error:', error);
    res.status(500).json({ error: 'Erro ao buscar site' });
  }
});

// POST /api/sites - Create new site/template (admin)
router.post('/', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const {
      name, slug, title, subtitle, badge, accentColor, order,
      hasAgenda, hasWhatsappCard, whatsappCardTitle, whatsappCardText, whatsappCardMessage, hasMusicPlayer,
      isTemplate, adminUser,
    } = req.body;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanTitle = typeof title === 'string' ? title.trim() : '';

    if (!cleanName || !cleanTitle) {
      res.status(400).json({ error: 'Nome e título são obrigatórios' });
      return;
    }

    if (accentColor && !HEX_COLOR.test(accentColor)) {
      res.status(400).json({ error: 'Cor inválida. Use o formato #RRGGBB.' });
      return;
    }

    const finalSlug = slug ? sanitizeSlug(String(slug)) : sanitizeSlug(cleanName);
    if (!finalSlug) {
      res.status(400).json({ error: 'Slug inválido. Use letras e números.' });
      return;
    }

    if (RESERVED_SLUGS.has(finalSlug)) {
      res.status(400).json({ error: 'Esta rota é reservada pelo sistema. Escolha outro slug.' });
      return;
    }

    const existing = await prisma.site.findUnique({ where: { slug: finalSlug } });
    if (existing) {
      res.status(409).json({ error: `Já existe um site com a rota/slug "${finalSlug}"` });
      return;
    }

    let validatedAdmin: { name: string; email: string; hashedPassword: string } | null = null;
    if (adminUser && typeof adminUser === 'object') {
      const userCheck = validateUserFields({
        name: adminUser.name,
        email: adminUser.email,
        password: adminUser.password,
        requirePassword: true,
      });

      if (!userCheck.ok || !userCheck.password) {
        res.status(400).json({
          error: userCheck.ok ? 'Senha do usuário é obrigatória.' : userCheck.error,
        });
        return;
      }

      const existingEmail = await prisma.user.findFirst({
        where: { email: { equals: userCheck.email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingEmail) {
        res.status(409).json({ error: 'Já existe um usuário cadastrado com este email.' });
        return;
      }

      validatedAdmin = {
        name: userCheck.name,
        email: userCheck.email,
        hashedPassword: await bcrypt.hash(userCheck.password, 10),
      };
    }

    const parsedOrder = order !== undefined && order !== '' ? parseInt(String(order), 10) : 0;

    const result = await prisma.$transaction(async (tx) => {
      const site = await tx.site.create({
        data: {
          name: cleanName,
          slug: finalSlug,
          title: cleanTitle,
          subtitle,
          badge,
          accentColor: accentColor || '#c41e3a',
          order: Number.isFinite(parsedOrder) ? parsedOrder : 0,
          hasAgenda: hasAgenda === 'true' || hasAgenda === true,
          hasWhatsappCard: hasWhatsappCard === undefined ? true : (hasWhatsappCard === 'true' || hasWhatsappCard === true),
          whatsappCardTitle: whatsappCardTitle || 'Atendimento Direto via WhatsApp',
          whatsappCardText: whatsappCardText || 'Fale diretamente com nossa equipe para dúvidas, agendamentos ou orçamentos.',
          whatsappCardMessage: whatsappCardMessage || `Olá! Vim pelo site da ${cleanName}.`,
          hasMusicPlayer: hasMusicPlayer === undefined ? true : (hasMusicPlayer === 'true' || hasMusicPlayer === true),
          isTemplate: isTemplate === undefined ? true : (isTemplate === 'true' || isTemplate === true),
        },
      });

      await tx.contactInfo.create({
        data: {
          siteId: site.id,
        },
      });

      await tx.siteSection.createMany({
        data: getDefaultSectionsForSite(site).map((s) => ({
          siteId: s.siteId,
          sectionKey: s.sectionKey,
          enabled: s.enabled,
          order: s.order,
          backgroundImageUrl: null,
        })),
      });

      let createdAdminUser = null;
      if (validatedAdmin) {
        const createdUser = await tx.user.create({
          data: {
            name: validatedAdmin.name,
            email: validatedAdmin.email,
            password: validatedAdmin.hashedPassword,
            role: 'SITE_ADMIN',
            siteId: site.id,
          },
          select: SAFE_USER_SELECT,
        });
        createdAdminUser = formatSafeUser(createdUser);
      }

      return { site, createdAdminUser };
    });

    res.status(201).json({
      ...result.site,
      createdAdminUser: result.createdAdminUser,
    });
  } catch (error: unknown) {
    const prismaCode = (error as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      res.status(409).json({ error: 'Já existe um template com este slug ou um usuário com este email.' });
      return;
    }
    console.error('Create site error:', error);
    res.status(500).json({ error: 'Erro ao criar novo site' });
  }
});

// PUT /api/sites/:id - Update site (admin)
router.put('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);

    if (!canAccessSite(req, id)) {
      forbid(res);
      return;
    }

    if (!isSuperAdmin(req) && PRIVILEGED_SITE_FIELDS.some(f => req.body[f] !== undefined)) {
      res.status(403).json({ error: 'Apenas o super admin pode alterar rota, visibilidade, ordem, padrão ou template do site' });
      return;
    }

    const {
      name, slug, title, subtitle, badge, accentColor, active, order,
      hasAgenda, hasWhatsappCard, whatsappCardTitle, whatsappCardText, whatsappCardMessage, hasMusicPlayer,
      isDefault, isTemplate,
    } = req.body;
    const data: Record<string, unknown> = {};

    if (name !== undefined) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) {
        res.status(400).json({ error: 'Nome da unidade/template não pode ficar vazio.' });
        return;
      }
      data.name = cleanName;
    }

    const existingSite = await prisma.site.findUnique({
      where: { id },
      select: { id: true, slug: true, isFixed: true },
    });

    if (!existingSite) {
      res.status(404).json({ error: 'Site não encontrado' });
      return;
    }

    if (slug !== undefined) {
      const finalSlug = sanitizeSlug(String(slug));
      if (!finalSlug) {
        res.status(400).json({ error: 'Slug inválido. Use letras e números.' });
        return;
      }
      if (existingSite.isFixed && finalSlug !== existingSite.slug) {
        res.status(400).json({ error: 'Não é possível alterar a rota de uma unidade fixa do sistema.' });
        return;
      }
      if (RESERVED_SLUGS.has(finalSlug) && finalSlug !== existingSite.slug) {
        res.status(400).json({ error: 'Esta rota é reservada pelo sistema. Escolha outro slug.' });
        return;
      }
      const slugConflict = await prisma.site.findFirst({
        where: { slug: finalSlug, NOT: { id } },
        select: { id: true },
      });
      if (slugConflict) {
        res.status(409).json({ error: `Já existe um site com a rota/slug "${finalSlug}"` });
        return;
      }
      data.slug = finalSlug;
    }

    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) {
        res.status(400).json({ error: 'Título do Hero não pode ficar vazio.' });
        return;
      }
      data.title = cleanTitle;
    }

    if (subtitle !== undefined) data.subtitle = subtitle;
    if (badge !== undefined) data.badge = badge;
    if (accentColor !== undefined && accentColor !== '') {
      if (!HEX_COLOR.test(accentColor)) {
        res.status(400).json({ error: 'Cor inválida. Use o formato #RRGGBB.' });
        return;
      }
      data.accentColor = accentColor;
    }
    if (active !== undefined) data.active = active === 'true' || active === true;
    if (order !== undefined && order !== '') {
      const parsedOrder = parseInt(String(order), 10);
      if (Number.isFinite(parsedOrder)) {
        data.order = parsedOrder;
      }
    }
    if (hasAgenda !== undefined) data.hasAgenda = hasAgenda === 'true' || hasAgenda === true;
    if (hasWhatsappCard !== undefined) data.hasWhatsappCard = hasWhatsappCard === 'true' || hasWhatsappCard === true;
    if (whatsappCardTitle !== undefined) data.whatsappCardTitle = whatsappCardTitle;
    if (whatsappCardText !== undefined) data.whatsappCardText = whatsappCardText;
    if (whatsappCardMessage !== undefined) data.whatsappCardMessage = whatsappCardMessage;
    if (hasMusicPlayer !== undefined) data.hasMusicPlayer = hasMusicPlayer === 'true' || hasMusicPlayer === true;
    if (isDefault !== undefined) data.isDefault = isDefault === 'true' || isDefault === true;
    if (isTemplate !== undefined) data.isTemplate = isTemplate === 'true' || isTemplate === true;

    const site = await prisma.site.update({
      where: { id },
      data,
    });

    const sectionFlagSync: Array<{
      sectionKey: 'agenda' | 'whatsapp' | 'music';
      enabled: boolean;
      defaultOrder: number;
    }> = [];

    if (data.hasAgenda !== undefined) {
      sectionFlagSync.push({ sectionKey: 'agenda', enabled: Boolean(data.hasAgenda), defaultOrder: 3 });
    }
    if (data.hasWhatsappCard !== undefined) {
      sectionFlagSync.push({ sectionKey: 'whatsapp', enabled: Boolean(data.hasWhatsappCard), defaultOrder: 4 });
    }
    if (data.hasMusicPlayer !== undefined) {
      sectionFlagSync.push({ sectionKey: 'music', enabled: Boolean(data.hasMusicPlayer), defaultOrder: 5 });
    }

    for (const syncItem of sectionFlagSync) {
      await prisma.siteSection.upsert({
        where: {
          siteId_sectionKey: {
            siteId: site.id,
            sectionKey: syncItem.sectionKey,
          },
        },
        update: { enabled: syncItem.enabled },
        create: {
          siteId: site.id,
          sectionKey: syncItem.sectionKey,
          enabled: syncItem.enabled,
          order: syncItem.defaultOrder,
          backgroundImageUrl: null,
        },
      });
    }

    res.json(site);
  } catch (error: unknown) {
    const prismaCode = (error as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      res.status(409).json({ error: 'Já existe um template com este slug.' });
      return;
    }
    if (prismaCode === 'P2025') {
      res.status(404).json({ error: 'Site não encontrado' });
      return;
    }
    console.error('Update site error:', error);
    res.status(500).json({ error: 'Erro ao atualizar site' });
  }
});

// DELETE /api/sites/:id - Delete site (admin)
router.delete('/:id', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.site.findUnique({
      where: { id },
      select: { id: true, isDefault: true, isFixed: true },
    });

    if (!existing) {
      res.status(404).json({ error: 'Template/unidade não encontrado' });
      return;
    }

    if (existing.isDefault || existing.isFixed) {
      res.status(400).json({
        error: existing.isFixed
          ? 'Não é possível excluir uma unidade fixa do sistema.'
          : 'Não é possível excluir a unidade padrão.',
      });
      return;
    }

    const sectionBgs = await prisma.siteSection.findMany({
      where: { siteId: id, backgroundImageUrl: { not: null } },
      select: { backgroundImageUrl: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.user.deleteMany({
        where: { siteId: id, role: 'SITE_ADMIN' },
      });
      await tx.site.delete({ where: { id } });
    });

    for (const row of sectionBgs) {
      deleteUploadFile(row.backgroundImageUrl);
    }
    res.json({ message: 'Site excluído com sucesso' });
  } catch (error) {
    console.error('Delete site error:', error);
    res.status(500).json({ error: 'Erro ao excluir site' });
  }
});

export default router;
