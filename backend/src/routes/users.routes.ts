import { Router } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';
import {
  authMiddleware,
  AuthRequest,
  requireSuperAdmin,
  isSuperAdmin,
  forbid,
} from '../middlewares/auth.middleware';
import {
  SAFE_USER_SELECT,
  validateUserFields,
  validateUserName,
  validateUserEmail,
  validateUserPassword,
  formatSafeUser,
} from '../lib/userValidation';

const router = Router();

async function resolveSiteId(siteParam?: unknown): Promise<string | undefined> {
  if (!siteParam || typeof siteParam !== 'string') return undefined;
  const str = siteParam.trim();
  if (!str) return undefined;
  const site = await prisma.site.findFirst({
    where: {
      OR: [{ id: str }, { slug: str.toLowerCase() }],
    },
    select: { id: true },
  });
  return site?.id;
}

// GET /api/users?site=<slugOrId> (admin)
router.get('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    if (isSuperAdmin(req)) {
      const requestedSite = req.query.site;
      if (typeof requestedSite === 'string' && requestedSite.trim()) {
        const siteId = await resolveSiteId(requestedSite);
        if (!siteId) {
          res.json([]);
          return;
        }
        const users = await prisma.user.findMany({
          where: { siteId, role: 'SITE_ADMIN' },
          select: SAFE_USER_SELECT,
          orderBy: { createdAt: 'asc' },
        });
        res.json(users.map(formatSafeUser));
        return;
      }

      const users = await prisma.user.findMany({
        select: SAFE_USER_SELECT,
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      });
      res.json(users.map(formatSafeUser));
      return;
    }

    // SITE_ADMIN: estritamente restrito aos usuários do próprio site
    const users = await prisma.user.findMany({
      where: {
        siteId: req.userSiteId || '__no_site__',
        role: 'SITE_ADMIN',
      },
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    res.json(users.map(formatSafeUser));
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

// POST /api/users (SUPER_ADMIN creates SITE_ADMIN user for a template/site)
router.post('/', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { name, email, password, siteId } = req.body;

    const validation = validateUserFields({
      name,
      email,
      password,
      requirePassword: true,
    });
    if (!validation.ok || !validation.password) {
      res.status(400).json({
        error: validation.ok ? 'Senha obrigatória.' : validation.error,
      });
      return;
    }

    const resolvedSiteId = await resolveSiteId(siteId);
    if (!resolvedSiteId) {
      res.status(404).json({ error: 'Template/unidade não encontrado' });
      return;
    }

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: validation.email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existingUser) {
      res.status(409).json({ error: 'Já existe um usuário cadastrado com este email.' });
      return;
    }

    const hashedPassword = await bcrypt.hash(validation.password, 10);

    const created = await prisma.user.create({
      data: {
        name: validation.name,
        email: validation.email,
        password: hashedPassword,
        role: 'SITE_ADMIN',
        siteId: resolvedSiteId,
      },
      select: SAFE_USER_SELECT,
    });

    res.status(201).json(formatSafeUser(created));
  } catch (error: unknown) {
    const prismaCode = (error as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      res.status(409).json({ error: 'Já existe um usuário cadastrado com este email.' });
      return;
    }
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Erro ao criar usuário' });
  }
});

// PUT /api/users/:id
router.put('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, password: true, role: true, siteId: true },
    });

    if (!target) {
      res.status(404).json({ error: 'Usuário não encontrado' });
      return;
    }

    const { name, email, password, currentPassword, siteId, role } = req.body;
    const updateData: {
      name?: string;
      email?: string;
      password?: string;
      siteId?: string;
    } = {};

    if (isSuperAdmin(req)) {
      if (role !== undefined && role !== target.role) {
        res.status(403).json({ error: 'Não é permitido alterar o perfil do usuário por esta rota.' });
        return;
      }

      if (name !== undefined) {
        const nameCheck = validateUserName(name);
        if (!nameCheck.ok) {
          res.status(400).json({ error: nameCheck.error });
          return;
        }
        updateData.name = nameCheck.value;
      }

      if (email !== undefined) {
        const emailCheck = validateUserEmail(email);
        if (!emailCheck.ok) {
          res.status(400).json({ error: emailCheck.error });
          return;
        }
        const duplicate = await prisma.user.findFirst({
          where: {
            email: { equals: emailCheck.value, mode: 'insensitive' },
            NOT: { id },
          },
          select: { id: true },
        });
        if (duplicate) {
          res.status(409).json({ error: 'Já existe um usuário cadastrado com este email.' });
          return;
        }
        updateData.email = emailCheck.value;
      }

      if (typeof password === 'string' && password.length > 0) {
        const passCheck = validateUserPassword(password);
        if (!passCheck.ok) {
          res.status(400).json({ error: passCheck.error });
          return;
        }
        updateData.password = await bcrypt.hash(passCheck.value, 10);
      }

      if (siteId !== undefined) {
        if (target.role !== 'SITE_ADMIN') {
          res.status(400).json({ error: 'Apenas administradores de template podem ser vinculados a uma unidade.' });
          return;
        }
        const resolvedSiteId = await resolveSiteId(siteId);
        if (!resolvedSiteId) {
          res.status(404).json({ error: 'Template/unidade não encontrado' });
          return;
        }
        updateData.siteId = resolvedSiteId;
      }
    } else {
      // SITE_ADMIN: somente própria conta, sem alterar email, siteId ou role
      if (req.userId !== id) {
        forbid(res);
        return;
      }

      if (email !== undefined || siteId !== undefined || role !== undefined) {
        res.status(403).json({ error: 'Apenas o super admin pode alterar email ou template vinculado.' });
        return;
      }

      if (name !== undefined) {
        const nameCheck = validateUserName(name);
        if (!nameCheck.ok) {
          res.status(400).json({ error: nameCheck.error });
          return;
        }
        updateData.name = nameCheck.value;
      }

      if (typeof password === 'string' && password.length > 0) {
        if (typeof currentPassword !== 'string' || !currentPassword) {
          res.status(400).json({ error: 'Informe a senha atual para definir uma nova senha.' });
          return;
        }
        const matchesCurrent = await bcrypt.compare(currentPassword, target.password);
        if (!matchesCurrent) {
          res.status(401).json({ error: 'Senha atual incorreta.' });
          return;
        }
        const passCheck = validateUserPassword(password);
        if (!passCheck.ok) {
          res.status(400).json({ error: passCheck.error });
          return;
        }
        updateData.password = await bcrypt.hash(passCheck.value, 10);
      }
    }

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ error: 'Nenhum campo válido informado para atualização.' });
      return;
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      select: SAFE_USER_SELECT,
    });

    res.json(formatSafeUser(updated));
  } catch (error: unknown) {
    const prismaCode = (error as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      res.status(409).json({ error: 'Já existe um usuário cadastrado com este email.' });
      return;
    }
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Erro ao atualizar usuário' });
  }
});

// DELETE /api/users/:id
router.delete('/:id', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);

    if (req.userId === id) {
      res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
      return;
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });

    if (!target) {
      res.status(404).json({ error: 'Usuário não encontrado' });
      return;
    }

    if (target.role === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Não é possível excluir um super administrador.' });
      return;
    }

    await prisma.user.delete({ where: { id } });
    res.json({ message: 'Usuário excluído com sucesso' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Erro ao excluir usuário' });
  }
});

export default router;
