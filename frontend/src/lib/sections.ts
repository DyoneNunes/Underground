import { Site, SiteSectionConfig, SiteSectionKey } from '@/types';

export interface SiteSectionMeta {
  key: SiteSectionKey;
  label: string;
  description: string;
  anchor: string;
}

export const SITE_SECTION_CATALOG: Record<SiteSectionKey, SiteSectionMeta> = {
  hero: {
    key: 'hero',
    label: 'Hero & Carrossel',
    description: 'Banner principal de boas-vindas e carrossel de fotos no topo da página.',
    anchor: '',
  },
  services: {
    key: 'services',
    label: 'Serviços / Catálogo',
    description: 'Grade de serviços, especialidades ou produtos oferecidos.',
    anchor: '#servicos',
  },
  professionals: {
    key: 'professionals',
    label: 'Equipe / Artistas',
    description: 'Apresentação dos tatuadores, barbeiros ou curadores da unidade.',
    anchor: '#profissionais',
  },
  agenda: {
    key: 'agenda',
    label: 'Agenda & Agendamento',
    description: 'Reserva online em 3 etapas com horários disponíveis por profissional.',
    anchor: '#agendamento',
  },
  whatsapp: {
    key: 'whatsapp',
    label: 'Chamada Direta WhatsApp',
    description: 'Banner de atendimento rápido com mensagem pré-preenchida.',
    anchor: '',
  },
  music: {
    key: 'music',
    label: 'Playlists & Links de Música',
    description: 'Cards de playlists do Spotify, SoundCloud, YouTube ou áudio.',
    anchor: '#musicas',
  },
  events: {
    key: 'events',
    label: 'Eventos & Convenções',
    description: 'Programação cultural, flash days e eventos com data e local.',
    anchor: '#eventos',
  },
  contact: {
    key: 'contact',
    label: 'Contato & Mapa',
    description: 'Formulário de contato via WhatsApp, dados da unidade e mapa.',
    anchor: '#contato',
  },
};

export const ORDERED_SECTION_KEYS: SiteSectionKey[] = [
  'hero',
  'services',
  'professionals',
  'agenda',
  'whatsapp',
  'music',
  'events',
  'contact',
];

export function getFallbackSections(site: Site): SiteSectionConfig[] {
  return [
    {
      siteId: site.id,
      sectionKey: 'hero',
      enabled: true,
      order: 0,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'services',
      enabled: true,
      order: 1,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'professionals',
      enabled: true,
      order: 2,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'agenda',
      enabled: Boolean(site.hasAgenda || site.slug === 'barber'),
      order: 3,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'whatsapp',
      enabled: site.hasWhatsappCard !== false,
      order: 4,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'music',
      enabled: site.hasMusicPlayer !== false,
      order: 5,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'events',
      enabled: true,
      order: 6,
      backgroundImageUrl: null,
    },
    {
      siteId: site.id,
      sectionKey: 'contact',
      enabled: true,
      order: 7,
      backgroundImageUrl: null,
    },
  ];
}
