import prisma from './prisma';
import { getDefaultSectionsForSite } from './sections';

export const FIXED_STORE_SLUG = 'store';

/**
 * Garante que a unidade fixa da Loja (/store) exista e esteja protegida no banco.
 * Seguro para rodar no boot e no seed em bancos novos ou já existentes.
 */
export async function ensureFixedStoreSite(): Promise<void> {
  const existing = await prisma.site.findUnique({
    where: { slug: FIXED_STORE_SLUG },
    select: { id: true, isFixed: true, isTemplate: true },
  });

  if (existing) {
    if (!existing.isFixed || existing.isTemplate) {
      await prisma.site.update({
        where: { id: existing.id },
        data: { isFixed: true, isTemplate: false },
      });
    }
    return;
  }

  const maxOrder = await prisma.site.aggregate({ _max: { order: true } });
  const nextOrder = (maxOrder._max.order ?? 1) + 1;

  await prisma.$transaction(async (tx) => {
    const site = await tx.site.create({
      data: {
        slug: FIXED_STORE_SLUG,
        name: 'Loja Underground',
        title: 'STREETWEAR // DROP 027',
        subtitle:
          'Peças autorais em algodão pesado, modelagem oversized de rua, visualização em 3D e provador virtual direto na sua foto.',
        badge: 'DROP 027 // LOJA',
        accentColor: '#FF2E4C',
        isDefault: false,
        isTemplate: false,
        isFixed: true,
        hasAgenda: false,
        hasWhatsappCard: true,
        whatsappCardTitle: 'Pedidos & Reservas na Rua 027',
        whatsappCardText:
          'Fale com nosso time no WhatsApp para fechar seu pedido, tirar dúvidas de modelagem ou reservar peças limitadas.',
        whatsappCardMessage:
          'Salve! Vim pela Loja Underground 027 e quero trocar uma ideia sobre as peças do drop.',
        hasMusicPlayer: true,
        active: true,
        order: nextOrder,
      },
    });

    await tx.contactInfo.create({
      data: { siteId: site.id },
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
  });
}
