import { Router } from 'express';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest, requireSuperAdmin } from '../middlewares/auth.middleware';
import { uploadAudio } from '../middlewares/upload.middleware';
import { deleteUploadFile } from '../lib/files';
import { discardUpload, isSafeMediaUrl } from '../lib/siteAccess';
import { isRadioSourceType, parseYouTubeUrl, parseSpotifyUrl } from '../lib/radioMedia';

const router = Router();

// GET /api/radio/tracks
router.get('/tracks', async (_req, res) => {
  try {
    const tracks = await prisma.radioTrack.findMany({
      where: { active: true },
      orderBy: { order: 'asc' },
    });

    res.json(tracks);
  } catch (error) {
    console.error('Get radio tracks error:', error);
    res.status(500).json({ error: 'Erro ao buscar faixas' });
  }
});

// GET /api/radio/tracks/all (admin)
router.get('/tracks/all', authMiddleware, async (_req, res) => {
  try {
    const tracks = await prisma.radioTrack.findMany({
      orderBy: { order: 'asc' },
    });

    res.json(tracks);
  } catch (error) {
    console.error('Get all radio tracks error:', error);
    res.status(500).json({ error: 'Erro ao buscar faixas' });
  }
});

// POST /api/radio/tracks
router.post('/tracks', authMiddleware, requireSuperAdmin, uploadAudio.single('audio'), async (req: AuthRequest, res) => {
  try {
    const { title, artist, order, sourceType = 'audio', url, audioUrl } = req.body;
    const cleanTitle = typeof title === 'string' ? title.trim() : '';

    if (!cleanTitle) {
      discardUpload(req);
      res.status(400).json({ error: 'Título é obrigatório' });
      return;
    }

    if (!isRadioSourceType(sourceType)) {
      discardUpload(req);
      res.status(400).json({ error: 'Tipo de origem inválido. Use audio, youtube ou spotify.' });
      return;
    }

    const rawUrl =
      typeof url === 'string' ? url : typeof audioUrl === 'string' ? audioUrl : '';
    let resolvedUrl = '';

    if (sourceType === 'audio') {
      if (req.file) {
        resolvedUrl = `/uploads/audio/${req.file.filename}`;
      } else if (isSafeMediaUrl(rawUrl)) {
        resolvedUrl = rawUrl.trim();
      } else {
        res.status(400).json({ error: 'Arquivo de áudio (MP3) e título são obrigatórios' });
        return;
      }
    } else if (sourceType === 'youtube') {
      discardUpload(req);
      const parsed = parseYouTubeUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({
          error: 'Link do YouTube inválido. Informe um link de vídeo ou playlist do YouTube.',
        });
        return;
      }
      resolvedUrl = parsed.canonicalUrl;
    } else if (sourceType === 'spotify') {
      discardUpload(req);
      const parsed = parseSpotifyUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({
          error:
            'Link do Spotify inválido. Informe um link de música, álbum, playlist ou episódio do open.spotify.com.',
        });
        return;
      }
      resolvedUrl = parsed.canonicalUrl;
    }

    const parsedOrder = parseInt(String(order ?? '0'), 10);
    const track = await prisma.radioTrack.create({
      data: {
        title: cleanTitle,
        artist: typeof artist === 'string' && artist.trim() ? artist.trim() : null,
        audioUrl: resolvedUrl,
        sourceType,
        order: Number.isNaN(parsedOrder) ? 0 : parsedOrder,
      },
    });

    res.status(201).json(track);
  } catch (error) {
    console.error('Create radio track error:', error);
    res.status(500).json({ error: 'Erro ao adicionar faixa' });
  }
});

// PUT /api/radio/tracks/:id
router.put('/tracks/:id', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.radioTrack.findUnique({ where: { id } });

    if (!existing) {
      res.status(404).json({ error: 'Faixa não encontrada' });
      return;
    }

    const { title, artist, order, active, sourceType, url, audioUrl } = req.body;
    const data: Record<string, unknown> = {};

    if (typeof title === 'string' && title.trim()) data.title = title.trim();
    if (artist !== undefined) {
      data.artist = typeof artist === 'string' && artist.trim() ? artist.trim() : null;
    }
    if (order !== undefined) {
      const parsedOrder = parseInt(String(order), 10);
      data.order = Number.isNaN(parsedOrder) ? 0 : parsedOrder;
    }
    if (active !== undefined) data.active = active === 'true' || active === true;

    if (sourceType !== undefined || url !== undefined || audioUrl !== undefined) {
      const nextType = sourceType !== undefined ? sourceType : existing.sourceType;
      if (!isRadioSourceType(nextType)) {
        res.status(400).json({ error: 'Tipo de origem inválido.' });
        return;
      }

      const rawUrl =
        typeof url === 'string' ? url : typeof audioUrl === 'string' ? audioUrl : '';

      if (nextType === 'youtube') {
        const candidateUrl =
          rawUrl || (existing.sourceType === 'youtube' ? existing.audioUrl : '');
        const parsed = parseYouTubeUrl(candidateUrl);
        if (!parsed) {
          res.status(400).json({
            error: 'Link do YouTube inválido. Informe um link de vídeo ou playlist do YouTube.',
          });
          return;
        }
        data.sourceType = 'youtube';
        data.audioUrl = parsed.canonicalUrl;
      } else if (nextType === 'spotify') {
        const candidateUrl =
          rawUrl || (existing.sourceType === 'spotify' ? existing.audioUrl : '');
        const parsed = parseSpotifyUrl(candidateUrl);
        if (!parsed) {
          res.status(400).json({
            error:
              'Link do Spotify inválido. Informe um link de música, álbum, playlist ou episódio do open.spotify.com.',
          });
          return;
        }
        data.sourceType = 'spotify';
        data.audioUrl = parsed.canonicalUrl;
      } else {
        data.sourceType = 'audio';
        if (rawUrl) {
          if (!isSafeMediaUrl(rawUrl)) {
            res.status(400).json({ error: 'URL de áudio inválida.' });
            return;
          }
          data.audioUrl = rawUrl.trim();
        } else if (existing.sourceType !== 'audio') {
          res.status(400).json({
            error: 'Para usar áudio MP3, cadastre um arquivo MP3 ou informe uma URL válida.',
          });
          return;
        }
      }
    }

    const track = await prisma.radioTrack.update({
      where: { id },
      data,
    });

    if (typeof data.audioUrl === 'string' && existing.audioUrl !== data.audioUrl) {
      deleteUploadFile(existing.audioUrl);
    }

    res.json(track);
  } catch (error) {
    console.error('Update radio track error:', error);
    res.status(500).json({ error: 'Erro ao atualizar faixa' });
  }
});

// DELETE /api/radio/tracks/:id
router.delete('/tracks/:id', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.radioTrack.findUnique({ where: { id } });
    await prisma.radioTrack.delete({ where: { id } });
    deleteUploadFile(existing?.audioUrl);
    res.json({ message: 'Faixa excluída com sucesso' });
  } catch (error) {
    console.error('Delete radio track error:', error);
    res.status(500).json({ error: 'Erro ao excluir faixa' });
  }
});

// GET /api/radio/config
router.get('/config', async (_req, res) => {
  try {
    let config = await prisma.radioConfig.findFirst();
    if (!config) {
      config = await prisma.radioConfig.create({ data: { isOnAir: true } });
    }
    res.json(config);
  } catch (error) {
    console.error('Get radio config error:', error);
    res.status(500).json({ error: 'Erro ao buscar configuração da rádio' });
  }
});

// PUT /api/radio/config
router.put('/config', authMiddleware, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const { isOnAir } = req.body;
    let config = await prisma.radioConfig.findFirst();

    if (!config) {
      config = await prisma.radioConfig.create({ data: { isOnAir: !!isOnAir } });
    } else {
      config = await prisma.radioConfig.update({
        where: { id: config.id },
        data: { isOnAir: !!isOnAir },
      });
    }

    res.json(config);
  } catch (error) {
    console.error('Update radio config error:', error);
    res.status(500).json({ error: 'Erro ao atualizar configuração da rádio' });
  }
});

export default router;
