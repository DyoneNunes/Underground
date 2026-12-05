export const ALLOWED_SECTION_KEYS = [
  'hero',
  'services',
  'professionals',
  'agenda',
  'whatsapp',
  'music',
  'events',
  'contact',
] as const;

export type SectionKey = (typeof ALLOWED_SECTION_KEYS)[number];

export interface SiteSectionLike {
  id?: string;
  siteId: string;
  sectionKey: SectionKey;
  enabled: boolean;
  order: number;
  backgroundImageUrl: string | null;
}

export interface SiteDefaultsInput {
  id: string;
  slug: string;
  hasAgenda: boolean;
  hasWhatsappCard: boolean;
  hasMusicPlayer: boolean;
}

export interface PersistedSiteSectionRow {
  id: string;
  siteId: string;
  sectionKey: string;
  enabled: boolean;
  order: number;
  backgroundImageUrl: string | null;
}

export function isAllowedSectionKey(key: unknown): key is SectionKey {
  return (
    typeof key === 'string' &&
    (ALLOWED_SECTION_KEYS as readonly string[]).includes(key)
  );
}

export function getDefaultSectionsForSite(site: SiteDefaultsInput): SiteSectionLike[] {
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

export function resolveSiteSections(
  site: SiteDefaultsInput,
  dbRows: PersistedSiteSectionRow[]
): SiteSectionLike[] {
  const defaults = getDefaultSectionsForSite(site);
  const byKey = new Map<SectionKey, SiteSectionLike>();

  for (const def of defaults) {
    byKey.set(def.sectionKey, def);
  }

  for (const row of dbRows) {
    if (!isAllowedSectionKey(row.sectionKey)) continue;
    byKey.set(row.sectionKey, {
      id: row.id,
      siteId: row.siteId,
      sectionKey: row.sectionKey,
      enabled: row.enabled,
      order: row.order,
      backgroundImageUrl: row.backgroundImageUrl ?? null,
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return (
      ALLOWED_SECTION_KEYS.indexOf(a.sectionKey) -
      ALLOWED_SECTION_KEYS.indexOf(b.sectionKey)
    );
  });
}
