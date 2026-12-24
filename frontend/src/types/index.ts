export interface Site {
  id: string;
  slug: string;
  name: string;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  accentColor: string;
  isDefault?: boolean;
  isTemplate?: boolean;
  isFixed?: boolean;
  hasAgenda?: boolean;
  hasWhatsappCard?: boolean;
  whatsappCardTitle?: string | null;
  whatsappCardText?: string | null;
  whatsappCardMessage?: string | null;
  hasMusicPlayer?: boolean;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateSitePayload extends Partial<Site> {
  adminUser?: {
    name: string;
    email: string;
    password: string;
  };
}

export interface CreateSiteResponse extends Site {
  createdAdminUser?: User | null;
}

export interface SiteMusicLink {
  id: string;
  title: string;
  artist?: string | null;
  url: string;
  type: 'audio' | 'spotify' | 'soundcloud' | 'youtube' | string;
  siteId: string;
  active: boolean;
  order: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'SUPER_ADMIN' | 'SITE_ADMIN';
  siteId?: string | null;
  siteSlug?: string | null;
  siteName?: string | null;
  createdAt?: string;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  siteId: string;
  active: boolean;
  order: number;
}

export interface Professional {
  id: string;
  name: string;
  bio: string;
  imageUrl: string;
  specialty: string | null;
  siteId: string;
  active: boolean;
}

export interface Event {
  id: string;
  title: string;
  description: string;
  imageUrl: string | null;
  date: string;
  location: string | null;
  siteId: string;
  active: boolean;
}

export interface ContactInfo {
  id?: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  instagram: string | null;
  siteId?: string;
}

export interface HeroImage {
  id: string;
  imageUrl: string;
  altText: string | null;
  order: number;
  siteId: string;
  active: boolean;
}

export type RadioSourceType = 'audio' | 'youtube' | 'spotify';

export interface RadioTrack {
  id: string;
  title: string;
  artist: string | null;
  audioUrl: string;
  sourceType?: RadioSourceType;
  order: number;
  active: boolean;
}

export interface RadioConfig {
  id: string;
  isOnAir: boolean;
}

export interface BrandConfig {
  id?: string;
  logoImageUrl: string | null;
  faviconImageUrl: string | null;
  brandName: string;
}

export interface Appointment {
  id: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string | null;
  professionalId: string;
  professional?: { name: string; imageUrl?: string };
  date: string;
  time: string;
  service: string | null;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string | null;
}

export interface WorkDay {
  dayOfWeek: number; // 0 = Sunday
  active: boolean;
  startTime: string;
  endTime: string;
  slotDuration: number;
  breakStart: string | null;
  breakEnd: string | null;
}

export interface AvailableSlots {
  available: boolean;
  slots: string[];
  message?: string;
}

export type ProductModel3DType =
  | 'tshirt'
  | 'hoodie'
  | 'jacket'
  | 'cap'
  | 'pants'
  | 'skate';

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  sizes: string;
  badge?: string | null;
  /** Line beside the price (instalments, PIX...); empty hides it */
  paymentNote?: string | null;
  model3dType: ProductModel3DType | string;
  primaryColor: string;
  secondaryColor: string;
  imageUrl: string;
  backImageUrl?: string | null;
  modelGlbUrl?: string | null;
  model3dStatus?: 'none' | 'queued' | 'processing' | 'ready' | 'failed' | string;
  model3dError?: string | null;
  inStock: boolean;
  featured: boolean;
  active: boolean;
  order: number;
  siteId: string;
  createdAt?: string;
  updatedAt?: string;
}

export type SiteSectionKey =
  | 'hero'
  | 'services'
  | 'professionals'
  | 'agenda'
  | 'whatsapp'
  | 'music'
  | 'events'
  | 'contact';

export interface SiteSectionConfig {
  id?: string;
  siteId: string;
  sectionKey: SiteSectionKey;
  enabled: boolean;
  order: number;
  backgroundImageUrl: string | null;
}
