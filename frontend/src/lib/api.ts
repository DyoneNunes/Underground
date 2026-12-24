const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3006/api';

interface FetchOptions extends RequestInit {
  token?: string;
}

async function fetchApi<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
  const { token, headers, ...rest } = options;

  const config: RequestInit = {
    ...rest,
    headers: {
      ...(!(rest.body instanceof FormData) && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
  };

  const response = await fetch(`${API_URL}${endpoint}`, config);

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Erro desconhecido' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  return response.json();
}

export const api = {
  // Sites (Multi-Tenant & Tools Templates)
  getSites: () =>
    fetchApi<import('@/types').Site[]>('/sites'),

  getAllSites: (token?: string) =>
    fetchApi<import('@/types').Site[]>('/sites/all', { token }),

  getSiteBySlug: (slug: string) =>
    fetchApi<import('@/types').Site>(`/sites/${slug}`),

  createSite: (data: import('@/types').CreateSitePayload, token?: string) =>
    fetchApi<import('@/types').CreateSiteResponse>('/sites', {
      method: 'POST',
      body: JSON.stringify(data),
      token,
    }),

  updateSite: (id: string, data: Partial<import('@/types').Site>, token?: string) =>
    fetchApi<import('@/types').Site>(`/sites/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
      token,
    }),

  deleteSite: (id: string, token?: string) =>
    fetchApi<{ message: string }>(`/sites/${id}`, {
      method: 'DELETE',
      token,
    }),

  // Users per Template / Account management
  getUsers: (siteId: string, token?: string) =>
    fetchApi<import('@/types').User[]>(`/users?site=${encodeURIComponent(siteId)}`, { token }),

  createUser: (
    data: { name: string; email: string; password: string; siteId: string },
    token?: string
  ) =>
    fetchApi<import('@/types').User>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
      token,
    }),

  updateUser: (
    id: string,
    data: {
      name?: string;
      email?: string;
      password?: string;
      currentPassword?: string;
      siteId?: string;
    },
    token?: string
  ) =>
    fetchApi<import('@/types').User>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
      token,
    }),

  deleteUser: (id: string, token?: string) =>
    fetchApi<{ message: string }>(`/users/${id}`, {
      method: 'DELETE',
      token,
    }),

  // Music Links per Site (Spotify/SoundCloud/YouTube/Audio)
  getMusicLinks: (site: string) =>
    fetchApi<import('@/types').SiteMusicLink[]>(`/music?site=${site}`),

  getAllMusicLinks: (site: string, token?: string) =>
    fetchApi<import('@/types').SiteMusicLink[]>(`/music/all?site=${site}`, { token }),

  createMusicLink: (data: Partial<import('@/types').SiteMusicLink>, token?: string) =>
    fetchApi<import('@/types').SiteMusicLink>('/music', {
      method: 'POST',
      body: JSON.stringify(data),
      token,
    }),

  updateMusicLink: (id: string, data: Partial<import('@/types').SiteMusicLink>, token?: string) =>
    fetchApi<import('@/types').SiteMusicLink>(`/music/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
      token,
    }),

  deleteMusicLink: (id: string, token?: string) =>
    fetchApi<{ message: string }>(`/music/${id}`, {
      method: 'DELETE',
      token,
    }),

  // Auth
  login: (email: string, password: string) =>
    fetchApi<{ token: string; user: import('@/types').User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) =>
    fetchApi<import('@/types').User>('/auth/me', { token }),

  // Sections configuration & per-section backgrounds
  getSections: (site: string) =>
    fetchApi<import('@/types').SiteSectionConfig[]>(
      `/sections?site=${encodeURIComponent(site)}`
    ),

  updateSections: (
    site: string,
    sections: Array<{
      sectionKey: import('@/types').SiteSectionKey;
      enabled: boolean;
      order: number;
    }>,
    token?: string
  ) =>
    fetchApi<import('@/types').SiteSectionConfig[]>(
      `/sections/${encodeURIComponent(site)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ sections }),
        token,
      }
    ),

  uploadSectionBackground: (
    site: string,
    sectionKey: import('@/types').SiteSectionKey,
    file: File,
    token?: string
  ) => {
    const formData = new FormData();
    formData.append('image', file);
    return fetchApi<import('@/types').SiteSectionConfig[]>(
      `/sections/${encodeURIComponent(site)}/${sectionKey}/background`,
      {
        method: 'PUT',
        body: formData,
        token,
      }
    );
  },

  deleteSectionBackground: (
    site: string,
    sectionKey: import('@/types').SiteSectionKey,
    token?: string
  ) =>
    fetchApi<import('@/types').SiteSectionConfig[]>(
      `/sections/${encodeURIComponent(site)}/${sectionKey}/background`,
      {
        method: 'DELETE',
        token,
      }
    ),

  // Services
  getServices: (site: string) =>
    fetchApi<import('@/types').Service[]>(`/services?site=${site}`),

  // Store 3D Products
  getProducts: (site = 'store') =>
    fetchApi<import('@/types').Product[]>(`/products?site=${encodeURIComponent(site)}`),

  getAllProducts: (site: string, token?: string) =>
    fetchApi<import('@/types').Product[]>(`/products/all?site=${encodeURIComponent(site)}`, { token }),

  createProduct: (formData: FormData, token?: string) =>
    fetchApi<import('@/types').Product>('/products', {
      method: 'POST',
      body: formData,
      token,
    }),

  updateProduct: (
    id: string,
    payload: FormData | Partial<import('@/types').Product>,
    token?: string
  ) =>
    fetchApi<import('@/types').Product>(`/products/${id}`, {
      method: 'PUT',
      body: payload instanceof FormData ? payload : JSON.stringify(payload),
      token,
    }),

  deleteProduct: (id: string, token?: string) =>
    fetchApi<{ message: string }>(`/products/${id}`, {
      method: 'DELETE',
      token,
    }),

  getProductGpuStatus: (token?: string) =>
    fetchApi<{ configured: boolean }>('/products/gpu-status', { token }),

  generateProduct3d: (id: string, token?: string) =>
    fetchApi<{ message: string; product: import('@/types').Product }>(`/products/${id}/generate-3d`, {
      method: 'POST',
      token,
    }),

  // Professionals
  getProfessionals: (site: string) =>
    fetchApi<import('@/types').Professional[]>(`/professionals?site=${site}`),

  // Events
  getEvents: (site: string) =>
    fetchApi<import('@/types').Event[]>(`/events?site=${site}`),

  // Contact
  getContact: (site: string) =>
    fetchApi<import('@/types').ContactInfo>(`/contact/${site}`),

  sendContactMessage: (data: { name: string; email: string; phone?: string; message: string; siteId?: string; siteType?: string }) =>
    fetchApi('/contact/message', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Hero
  getHeroImages: (site: string) =>
    fetchApi<import('@/types').HeroImage[]>(`/hero?site=${site}`),

  // Radio
  getRadioTracks: () =>
    fetchApi<import('@/types').RadioTrack[]>('/radio/tracks'),

  getRadioConfig: () =>
    fetchApi<import('@/types').RadioConfig>('/radio/config'),

  // Brand / Header Logo
  getBrandConfig: () =>
    fetchApi<import('@/types').BrandConfig>('/brand'),

  uploadBrandLogo: (file: File, token?: string) => {
    const formData = new FormData();
    formData.append('image', file);
    return fetchApi<import('@/types').BrandConfig>('/brand/logo', {
      method: 'PUT',
      body: formData,
      token,
    });
  },

  deleteBrandLogo: (token?: string) =>
    fetchApi<import('@/types').BrandConfig>('/brand/logo', {
      method: 'DELETE',
      token,
    }),

  uploadBrandFavicon: (file: File, token?: string) => {
    const formData = new FormData();
    formData.append('image', file);
    return fetchApi<import('@/types').BrandConfig>('/brand/favicon', {
      method: 'PUT',
      body: formData,
      token,
    });
  },

  deleteBrandFavicon: (token?: string) =>
    fetchApi<import('@/types').BrandConfig>('/brand/favicon', {
      method: 'DELETE',
      token,
    }),

  // Appointments
  getAllProfessionals: (siteId: string, token?: string) =>
    fetchApi<import('@/types').Professional[]>(`/professionals/all?site=${encodeURIComponent(siteId)}`, { token }),

  getSchedule: (professionalId: string, token?: string) =>
    fetchApi<import('@/types').WorkDay[]>(`/professionals/${professionalId}/schedule`, { token }),

  saveSchedule: (
    professionalId: string,
    data: { slotDuration: number; days: Omit<import('@/types').WorkDay, 'slotDuration'>[] },
    token?: string
  ) =>
    fetchApi<import('@/types').WorkDay[]>(`/professionals/${professionalId}/schedule`, {
      method: 'PUT',
      body: JSON.stringify(data),
      token,
    }),

  getAvailableSlots: (date: string, professionalId: string) =>
    fetchApi<import('@/types').AvailableSlots>(`/appointments/available?date=${date}&professionalId=${professionalId}`),

  createAppointment: (data: {
    clientName: string;
    clientPhone: string;
    clientEmail?: string;
    professionalId: string;
    date: string;
    time: string;
    service?: string;
  }) =>
    fetchApi<import('@/types').Appointment>('/appointments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export function getImageUrl(path: string): string {
  if (!path || path.includes('placeholder')) return '';
  if (path.startsWith('http')) return path;
  const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:3006';
  return `${baseUrl}${path}`;
}

export default api;
