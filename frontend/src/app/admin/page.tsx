'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  Site,
  Service,
  Professional,
  Event as EventType,
  HeroImage,
  SiteMusicLink,
  RadioTrack,
  RadioSourceType,
  Appointment,
  SiteSectionConfig,
  SiteSectionKey,
  CreateSitePayload,
  Product,
} from '@/types';
import api, { getImageUrl } from '@/lib/api';
import { formatDay, getSiteThemeVars, sanitizeHexColor } from '@/lib/theme';
import { SITE_SECTION_CATALOG, getFallbackSections } from '@/lib/sections';
import { detectTrackSourceType, getSourceLabel } from '@/lib/radioMedia';
import { useBrand } from '@/contexts/BrandContext';
import { ScheduleEditor } from '@/components/admin/ScheduleEditor';
import { AdminManual } from '@/components/admin/AdminManual';
import type { ManualTarget } from '@/components/admin/manualContent';
import { Product3DViewer } from '@/components/store/Product3DViewer';
import { checkGarmentPhoto, GarmentPhotoVerdict } from '@/components/store/garmentPhotoCheck';
import {
  BrandMark,
  LayersIcon,
  UsersIcon,
  SlidersIcon,
  CalendarIcon,
  MusicIcon,
  ImageIcon,
  MapPinIcon,
  RadioIcon,
  PlusIcon,
  EditIcon,
  TrashIcon,
  CheckIcon,
  XIcon,
  ExternalLinkIcon,
  LogOutIcon,
  MenuIcon,
  AlertCircleIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ShieldIcon,
  KeyIcon,
  EyeIcon,
  EyeOffIcon,
  Cube3DIcon,
  RefreshIcon,
  BookIcon,
  ClockIcon,
} from '@/components/shared/Icons';
import styles from './page.module.css';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3006/api';

type AdminTabKey =
  | 'products'
  | 'services'
  | 'professionals'
  | 'tools'
  | 'template'
  | 'appointments'
  | 'schedule'
  | 'music'
  | 'events'
  | 'hero'
  | 'contact'
  | 'radio'
  | 'brand'
  | 'manual';

type EditableItem =
  | Product
  | Service
  | Professional
  | SiteMusicLink
  | EventType
  | HeroImage
  | RadioTrack;

type AdminRowItem = EditableItem | Appointment;

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
};

const INITIAL_SITE_FORM = {
  name: '',
  slug: '',
  title: '',
  subtitle: '',
  badge: '',
  accentColor: '#C41E3A',
  order: '0',
  hasAgenda: false,
  hasWhatsappCard: true,
  whatsappCardTitle: 'Atendimento Direto no WhatsApp',
  whatsappCardText: 'Fale com nossa equipe para dúvidas, orçamentos ou agendamentos.',
  whatsappCardMessage: 'Olá! Vim pelo site.',
  hasMusicPlayer: true,
  createAdminUser: true,
  adminName: '',
  adminEmail: '',
  adminPassword: '',
};

type PhotoSide = 'front' | 'back';
type PhotoCheck = 'idle' | 'checking' | GarmentPhotoVerdict;

const PHOTO_CHECK_TEXT: Record<PhotoCheck, string> = {
  idle: '',
  checking: 'Checando a foto...',
  garment: 'Foto aprovada: só a peça aparece.',
  person: 'Esta foto mostra uma pessoa e não vira 3D. Envie uma foto só da peça.',
  unknown: 'Não deu para checar a foto neste aparelho. Confira se só a peça aparece.',
};

function PhotoCheckNote({ check }: { check: PhotoCheck }) {
  return (
    <span
      role={check === 'person' ? 'alert' : 'status'}
      className={`${styles.photoCheck} ${check === 'person' ? styles.photoCheckBad : ''}`}
    >
      {PHOTO_CHECK_TEXT[check]}
    </span>
  );
}

const DEFAULT_PAYMENT_NOTE = 'ou até 3x sem juros no PIX / WhatsApp';

export default function UnifiedCMSAdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [sitesLoaded, setSitesLoaded] = useState(false);
  const [selectedSite, setSelectedSite] = useState<Site | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTabKey>('services');
  const [data, setData] = useState<AdminRowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const router = useRouter();

  // Modals & feedback state
  const [showItemModal, setShowItemModal] = useState(false);
  const [showSiteModal, setShowSiteModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [photoChecks, setPhotoChecks] = useState<Record<PhotoSide, PhotoCheck>>({
    front: 'idle',
    back: 'idle',
  });
  const photoTicketRef = useRef<Record<PhotoSide, number>>({ front: 0, back: 0 });
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [brandLogoUploading, setBrandLogoUploading] = useState(false);
  const [brandFaviconUploading, setBrandFaviconUploading] = useState(false);
  const { brand, logoSrc, faviconSrc, refreshBrand } = useBrand();

  // New Site / Template form
  const [siteForm, setSiteForm] = useState(INITIAL_SITE_FORM);
  const [showNewAdminPassword, setShowNewAdminPassword] = useState(false);

  // Template identity & access state
  const [siteIdentityForm, setSiteIdentityForm] = useState({
    name: '',
    slug: '',
    title: '',
    subtitle: '',
    badge: '',
    accentColor: '#C41E3A',
    order: '0',
    active: true,
  });
  const [identityStatus, setIdentityStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [templateUsers, setTemplateUsers] = useState<User[]>([]);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    currentPassword: '',
  });
  const [showModalUserPassword, setShowModalUserPassword] = useState(false);
  const [userModalError, setUserModalError] = useState('');
  const [userSubmitLoading, setUserSubmitLoading] = useState(false);

  // Tools Config Form for active site
  const [siteToolsForm, setSiteToolsForm] = useState({
    hasAgenda: false,
    hasWhatsappCard: true,
    whatsappCardTitle: '',
    whatsappCardText: '',
    whatsappCardMessage: '',
    hasMusicPlayer: true,
  });
  const [toolsStatus, setToolsStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [siteSections, setSiteSections] = useState<SiteSectionConfig[]>([]);
  const [sectionsDirty, setSectionsDirty] = useState(false);
  const [uploadingSectionKey, setUploadingSectionKey] = useState<SiteSectionKey | null>(null);

  // Items forms
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    price: '189.90',
    category: 'camiseta',
    sizes: 'P, M, G, GG',
    badge: '',
    paymentNote: DEFAULT_PAYMENT_NOTE,
    model3dType: 'tshirt',
    primaryColor: '#151414',
    secondaryColor: '#FF2E4C',
    inStock: true,
    featured: false,
    order: '0',
  });
  const [serviceForm, setServiceForm] = useState({ name: '', description: '', order: '0' });
  const [proForm, setProForm] = useState({ name: '', specialty: '', bio: '' });
  const [eventForm, setEventForm] = useState({ title: '', description: '', date: '', location: '' });
  const [heroForm, setHeroForm] = useState({ altText: '', order: '0' });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedBackFile, setSelectedBackFile] = useState<File | null>(null);
  const [selectedFilePreview, setSelectedFilePreview] = useState<string>('');
  const [selectedBackFilePreview, setSelectedBackFilePreview] = useState<string>('');
  const frontBlobRef = React.useRef<string>('');
  const backBlobRef = React.useRef<string>('');
  const [contactForm, setContactForm] = useState({
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    instagram: '',
    latitude: '',
    longitude: '',
  });
  const [contactStatus, setContactStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [musicLinkForm, setMusicLinkForm] = useState({
    title: '',
    artist: '',
    url: '',
    type: 'spotify',
    order: '0',
  });
  const [radioForm, setRadioForm] = useState<{
    title: string;
    artist: string;
    order: string;
    sourceType: RadioSourceType;
    url: string;
  }>({
    title: '',
    artist: '',
    order: '0',
    sourceType: 'audio',
    url: '',
  });
  const [radioOnAir, setRadioOnAir] = useState(false);
  const [gpuConfigured, setGpuConfigured] = useState(false);
  const [generatingProductId, setGeneratingProductId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<EditableItem | null>(null);

  const getToken = () => localStorage.getItem('token') || '';

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const initSiteToolsForm = useCallback((site: Site) => {
    setSiteToolsForm({
      hasAgenda: !!site.hasAgenda,
      hasWhatsappCard: site.hasWhatsappCard !== false,
      whatsappCardTitle: site.whatsappCardTitle || 'Atendimento Direto no WhatsApp',
      whatsappCardText: site.whatsappCardText || 'Fale com nossa equipe para dúvidas ou orçamentos.',
      whatsappCardMessage: site.whatsappCardMessage || `Olá! Vim pelo site da ${site.name}.`,
      hasMusicPlayer: site.hasMusicPlayer !== false,
    });
  }, []);

  const initSiteIdentityForm = useCallback((site: Site) => {
    setSiteIdentityForm({
      name: site.name || '',
      slug: site.slug || '',
      title: site.title || '',
      subtitle: site.subtitle || '',
      badge: site.badge || '',
      accentColor: sanitizeHexColor(site.accentColor),
      order: String(site.order ?? 0),
      active: site.active !== false,
    });
  }, []);

  const loadSites = useCallback(
    async (currentUser: User, preferredSiteId?: string) => {
      try {
        const allSites = await api.getAllSites(getToken());
        setSites(allSites);

        if (allSites.length > 0) {
          const targetSite =
            (preferredSiteId && allSites.find((s) => s.id === preferredSiteId)) ||
            (currentUser.siteId && allSites.find((s) => s.id === currentUser.siteId)) ||
            allSites[0];
          setSelectedSite(targetSite);
          initSiteToolsForm(targetSite);
          initSiteIdentityForm(targetSite);
          setSectionsDirty(false);
          if (targetSite.slug === 'store' || targetSite.isFixed) {
            setActiveTab((prev) => (prev === 'services' ? 'products' : prev));
          }
        } else {
          setSelectedSite(null);
        }
      } catch (err) {
        console.error('Error loading sites:', err);
      } finally {
        setSitesLoaded(true);
      }
    },
    [initSiteToolsForm, initSiteIdentityForm]
  );

  useEffect(() => {
    let active = true;
    const stored = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!stored || !token) {
      router.push('/admin/login');
      return;
    }

    Promise.resolve().then(async () => {
      if (!active) return;
      try {
        const freshUser = await api.me(token);
        if (!active) return;
        localStorage.setItem('user', JSON.stringify(freshUser));
        setUser(freshUser);
        await loadSites(freshUser);
      } catch {
        if (!active) return;
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        router.push('/admin/login');
      }
    });

    return () => {
      active = false;
    };
  }, [router, loadSites]);

  /** Checks a newly picked file or, when editing, the photo already published (URL). */
  const checkProductPhoto = async (side: PhotoSide, source: File | string | null) => {
    const ticket = ++photoTicketRef.current[side];
    setPhotoChecks((prev) => ({ ...prev, [side]: source ? 'checking' : 'idle' }));
    if (!source) return;
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    const verdict = await checkGarmentPhoto(url);
    if (typeof source !== 'string') URL.revokeObjectURL(url);
    // Another file was picked meanwhile: this answer is about a photo no longer in the form
    if (photoTicketRef.current[side] !== ticket) return;
    setPhotoChecks((prev) => ({ ...prev, [side]: verdict }));
  };

  const handleProductPhotoSelect = (side: PhotoSide, file: File | null) => {
    if (side === 'front') handleFrontFileSelect(file);
    else handleBackFileSelect(file);
    void checkProductPhoto(side, file);
  };

  const handleFrontFileSelect = (file: File | null) => {
    if (frontBlobRef.current) {
      URL.revokeObjectURL(frontBlobRef.current);
      frontBlobRef.current = '';
    }
    setSelectedFile(file);
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      frontBlobRef.current = nextUrl;
      setSelectedFilePreview(nextUrl);
    } else {
      setSelectedFilePreview('');
    }
  };

  const handleBackFileSelect = (file: File | null) => {
    if (backBlobRef.current) {
      URL.revokeObjectURL(backBlobRef.current);
      backBlobRef.current = '';
    }
    setSelectedBackFile(file);
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      backBlobRef.current = nextUrl;
      setSelectedBackFilePreview(nextUrl);
    } else {
      setSelectedBackFilePreview('');
    }
  };

  useEffect(() => {
    return () => {
      if (frontBlobRef.current) URL.revokeObjectURL(frontBlobRef.current);
      if (backBlobRef.current) URL.revokeObjectURL(backBlobRef.current);
    };
  }, []);

  const productPreviewFrontUrl =
    selectedFilePreview ||
    (editingItem && 'model3dType' in editingItem ? getImageUrl(editingItem.imageUrl) : '');
  const productPreviewBackUrl =
    selectedBackFilePreview ||
    (editingItem && 'model3dType' in editingItem && editingItem.backImageUrl
      ? getImageUrl(editingItem.backImageUrl)
      : '');

  // Escape key closes open modals or mobile menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowItemModal(false);
        setShowSiteModal(false);
        setShowUserModal(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadData = useCallback(async () => {
    if (activeTab === 'manual' || activeTab === 'schedule') {
      setData([]);
      setLoading(false);
      return;
    }
    if (!selectedSite && activeTab !== 'radio' && activeTab !== 'brand') return;
    setLoading(true);
    try {
      const token = getToken();
      if (activeTab === 'brand') {
        await refreshBrand();
        setData([]);
      } else if (activeTab === 'radio') {
        const [tracksRes, cfgRes] = await Promise.all([
          fetch(`${API}/radio/tracks/all`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API}/radio/config`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const tracks = await tracksRes.json().catch(() => []);
        const cfg = await cfgRes.json().catch(() => ({ isOnAir: false }));
        setData(Array.isArray(tracks) ? tracks : []);
        setRadioOnAir(!!cfg.isOnAir);
      } else if (selectedSite) {
        if (activeTab === 'contact') {
          const res = await fetch(`${API}/contact/${selectedSite.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const c = await res.json().catch(() => ({}));
          setContactForm({
            phone: c.phone || '',
            whatsapp: c.whatsapp || '',
            email: c.email || '',
            address: c.address || '',
            instagram: c.instagram || '',
            latitude: c.latitude != null ? String(c.latitude) : '',
            longitude: c.longitude != null ? String(c.longitude) : '',
          });
          setData([]);
        } else if (activeTab === 'music') {
          const res = await fetch(`${API}/music/all?site=${selectedSite.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const json = await res.json().catch(() => []);
          setData(Array.isArray(json) ? json : []);
        } else if (activeTab === 'tools') {
          const secs = await api
            .getSections(selectedSite.id)
            .catch(() => getFallbackSections(selectedSite));
          setSiteSections(secs);
          setSectionsDirty(false);
          setData([]);
        } else if (activeTab === 'template') {
          const usersList = await api.getUsers(selectedSite.id, token).catch(() => []);
          setTemplateUsers(Array.isArray(usersList) ? usersList : []);
          setData([]);
        } else {
          const endpoint =
            activeTab === 'appointments'
              ? `/appointments?site=${encodeURIComponent(selectedSite.id)}`
              : `/${activeTab}/all?site=${selectedSite.id}`;

          const res = await fetch(`${API}${endpoint}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const json = await res.json().catch(() => []);
          setData(Array.isArray(json) ? json : []);

          if (activeTab === 'products') {
            api
              .getProductGpuStatus(token)
              .then((st) => setGpuConfigured(Boolean(st?.configured)))
              .catch(() => setGpuConfigured(false));
          }
        }
      }
    } catch (err) {
      console.error(err);
      setData([]);
    }
    setLoading(false);
  }, [selectedSite, activeTab, refreshBrand]);

  useEffect(() => {
    if (!selectedSite && activeTab !== 'radio' && activeTab !== 'brand') return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [selectedSite, activeTab, loadData]);

  // Auto-poll GPU status while any product is queued/processing on remote Tailscale GPU
  useEffect(() => {
    if (activeTab !== 'products' || !selectedSite) return;
    const products = data as Product[];
    const hasPending = products.some(
      (p) => p && (p.model3dStatus === 'queued' || p.model3dStatus === 'processing')
    );
    if (!hasPending) return;

    const timer = setInterval(async () => {
      try {
        const fresh = await api.getAllProducts(selectedSite.id, getToken());
        setData(fresh);
      } catch {
        // ignore transient network glitches while polling
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [activeTab, selectedSite, data]);

  const handleTriggerProduct3d = async (item: Product) => {
    setGeneratingProductId(item.id);
    try {
      const res = await api.generateProduct3d(item.id, getToken());
      if (res.product) {
        setData((prev) =>
          (prev as Product[]).map((p) => (p.id === item.id ? res.product : p))
        );
      }
      showToast(res.message || 'Enviado para renderização na GPU.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar para o servidor GPU.';
      showToast(msg, 'error');
      void loadData();
    } finally {
      setGeneratingProductId(null);
    }
  };

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);
    setError('');

    try {
      const payload: CreateSitePayload = {
        name: siteForm.name,
        slug: siteForm.slug,
        title: siteForm.title,
        subtitle: siteForm.subtitle,
        badge: siteForm.badge,
        accentColor: siteForm.accentColor,
        order: parseInt(siteForm.order, 10) || 0,
        hasAgenda: siteForm.hasAgenda,
        hasWhatsappCard: siteForm.hasWhatsappCard,
        whatsappCardTitle: siteForm.whatsappCardTitle,
        whatsappCardText: siteForm.whatsappCardText,
        whatsappCardMessage: siteForm.whatsappCardMessage,
        hasMusicPlayer: siteForm.hasMusicPlayer,
        isTemplate: true,
      };

      if (siteForm.createAdminUser) {
        payload.adminUser = {
          name: siteForm.adminName,
          email: siteForm.adminEmail,
          password: siteForm.adminPassword,
        };
      }

      const newSite = await api.createSite(payload, getToken());

      setShowSiteModal(false);
      setSiteForm(INITIAL_SITE_FORM);
      setShowNewAdminPassword(false);

      if (user) {
        await loadSites(user, newSite.id);
      } else {
        setSelectedSite(newSite);
        initSiteToolsForm(newSite);
        initSiteIdentityForm(newSite);
      }

      setActiveTab('template');

      if (newSite.createdAdminUser) {
        showToast(
          `Template "${newSite.name}" criado com acesso para ${newSite.createdAdminUser.email}.`
        );
      } else {
        showToast(`Template "${newSite.name}" criado com sucesso.`);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao criar template';
      setError(message);
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleSaveSiteIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite || !user) return;
    setIdentityStatus('saving');
    try {
      const payload: Partial<Site> = {
        name: siteIdentityForm.name,
        title: siteIdentityForm.title,
        subtitle: siteIdentityForm.subtitle,
        badge: siteIdentityForm.badge,
        accentColor: siteIdentityForm.accentColor,
      };

      if (user.role === 'SUPER_ADMIN') {
        payload.slug = siteIdentityForm.slug;
        payload.order = parseInt(siteIdentityForm.order, 10) || 0;
        payload.active = siteIdentityForm.active;
      }

      const updated = await api.updateSite(selectedSite.id, payload, getToken());
      setSelectedSite(updated);
      setSites((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      initSiteIdentityForm(updated);
      setIdentityStatus('saved');
      showToast('Configurações do template salvas.');
      setTimeout(() => setIdentityStatus('idle'), 2500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar template.';
      setIdentityStatus('error');
      showToast(msg, 'error');
    }
  };

  const openCreateUserModal = () => {
    setEditingUser(null);
    setUserForm({ name: '', email: '', password: '', currentPassword: '' });
    setShowModalUserPassword(false);
    setUserModalError('');
    setShowUserModal(true);
  };

  const openEditUserModal = (targetUser: User) => {
    setEditingUser(targetUser);
    setUserForm({
      name: targetUser.name || '',
      email: targetUser.email || '',
      password: '',
      currentPassword: '',
    });
    setShowModalUserPassword(false);
    setUserModalError('');
    setShowUserModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite || !user) return;
    setUserSubmitLoading(true);
    setUserModalError('');

    try {
      const token = getToken();
      if (!editingUser) {
        const created = await api.createUser(
          {
            name: userForm.name,
            email: userForm.email,
            password: userForm.password,
            siteId: selectedSite.id,
          },
          token
        );
        setTemplateUsers((prev) => [...prev, created]);
        setShowUserModal(false);
        showToast(`Usuário "${created.name}" adicionado ao template.`);
      } else {
        const isSuper = user.role === 'SUPER_ADMIN';
        const payload: {
          name?: string;
          email?: string;
          password?: string;
          currentPassword?: string;
        } = {
          name: userForm.name,
        };

        if (isSuper) {
          payload.email = userForm.email;
        }
        if (userForm.password.trim()) {
          payload.password = userForm.password;
          if (!isSuper) {
            payload.currentPassword = userForm.currentPassword;
          }
        }

        const updated = await api.updateUser(editingUser.id, payload, token);
        setTemplateUsers((prev) =>
          prev.map((u) => (u.id === updated.id ? updated : u))
        );

        if (updated.id === user.id) {
          const nextUser = { ...user, ...updated };
          setUser(nextUser);
          localStorage.setItem('user', JSON.stringify(nextUser));
        }

        setShowUserModal(false);
        showToast('Dados do usuário atualizados.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar usuário.';
      setUserModalError(msg);
    } finally {
      setUserSubmitLoading(false);
    }
  };

  const handleDeleteUser = async (targetUser: User) => {
    if (
      !confirm(
        `Remover o acesso do usuário "${targetUser.name}" (${targetUser.email}) deste template?`
      )
    ) {
      return;
    }
    try {
      await api.deleteUser(targetUser.id, getToken());
      setTemplateUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      showToast('Usuário removido com sucesso.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover usuário.';
      showToast(msg, 'error');
    }
  };

  const normalizeSectionOrder = (list: SiteSectionConfig[]): SiteSectionConfig[] => {
    const active = list
      .filter((s) => s.enabled)
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx }));
    const inactive = list
      .filter((s) => !s.enabled)
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: active.length + idx }));
    return [...active, ...inactive];
  };

  const moveSection = (sectionKey: SiteSectionKey, direction: 'up' | 'down') => {
    setSiteSections((prev) => {
      const active = prev
        .filter((s) => s.enabled)
        .sort((a, b) => a.order - b.order);
      const idx = active.findIndex((s) => s.sectionKey === sectionKey);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= active.length) return prev;

      const reordered = [...active];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);

      const inactive = prev
        .filter((s) => !s.enabled)
        .sort((a, b) => a.order - b.order);

      return [
        ...reordered.map((s, i) => ({ ...s, order: i })),
        ...inactive.map((s, i) => ({ ...s, order: reordered.length + i })),
      ];
    });
    setSectionsDirty(true);
  };

  const removeSection = (sectionKey: SiteSectionKey) => {
    setSiteSections((prev) =>
      normalizeSectionOrder(
        prev.map((s) => (s.sectionKey === sectionKey ? { ...s, enabled: false } : s))
      )
    );
    setSectionsDirty(true);
  };

  const addSection = (sectionKey: SiteSectionKey) => {
    setSiteSections((prev) => {
      const activeCount = prev.filter((s) => s.enabled).length;
      const updated = prev.map((s) =>
        s.sectionKey === sectionKey
          ? { ...s, enabled: true, order: activeCount }
          : s
      );
      return normalizeSectionOrder(updated);
    });
    setSectionsDirty(true);
  };

  const handleSectionBgUpload = async (
    sectionKey: SiteSectionKey,
    file: File | null
  ) => {
    if (!file || !selectedSite) return;
    setUploadingSectionKey(sectionKey);
    try {
      const updated = await api.uploadSectionBackground(
        selectedSite.id,
        sectionKey,
        file,
        getToken()
      );
      const uploadedEntry = updated.find((u) => u.sectionKey === sectionKey);
      setSiteSections((prev) =>
        prev.length > 0
          ? prev.map((s) =>
              s.sectionKey === sectionKey
                ? {
                    ...s,
                    backgroundImageUrl: uploadedEntry?.backgroundImageUrl ?? null,
                  }
                : s
            )
          : updated
      );
      showToast('Imagem de fundo da seção atualizada.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao enviar imagem de fundo.';
      showToast(msg, 'error');
    } finally {
      setUploadingSectionKey(null);
    }
  };

  const handleSectionBgRemove = async (sectionKey: SiteSectionKey) => {
    if (!selectedSite) return;
    setUploadingSectionKey(sectionKey);
    try {
      await api.deleteSectionBackground(selectedSite.id, sectionKey, getToken());
      setSiteSections((prev) =>
        prev.map((s) =>
          s.sectionKey === sectionKey ? { ...s, backgroundImageUrl: null } : s
        )
      );
      showToast('Imagem de fundo removida.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao remover imagem de fundo.';
      showToast(msg, 'error');
    } finally {
      setUploadingSectionKey(null);
    }
  };

  const handleSaveTools = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite) return;
    setToolsStatus('saving');
    try {
      const normalized = normalizeSectionOrder(siteSections);
      const sectionPayload = normalized.map((s) => ({
        sectionKey: s.sectionKey,
        enabled: s.enabled,
        order: s.order,
      }));

      const [savedSections, updated] = await Promise.all([
        api.updateSections(selectedSite.id, sectionPayload, getToken()),
        api.updateSite(
          selectedSite.id,
          {
            whatsappCardTitle: siteToolsForm.whatsappCardTitle,
            whatsappCardText: siteToolsForm.whatsappCardText,
            whatsappCardMessage: siteToolsForm.whatsappCardMessage,
          },
          getToken()
        ),
      ]);

      setSiteSections(savedSections);
      setSelectedSite(updated);
      setSites((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setSectionsDirty(false);
      setToolsStatus('saved');
      showToast('Seções, ordem e configurações salvas.');
      setTimeout(() => setToolsStatus('idle'), 2500);
    } catch {
      setToolsStatus('error');
      showToast('Erro ao salvar seções.', 'error');
    }
  };

  const handleDeleteSite = async (siteId: string) => {
    if (
      !confirm(
        'Tem certeza que deseja excluir este template? Todos os conteúdos, mídias e administradores exclusivos vinculados a ele serão removidos.'
      )
    ) {
      return;
    }
    try {
      await api.deleteSite(siteId, getToken());
      showToast('Unidade excluída.');
      if (user) loadSites(user);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao excluir unidade';
      showToast(message, 'error');
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este item?')) return;
    const endpoint =
      activeTab === 'radio'
        ? `/radio/tracks/${id}`
        : activeTab === 'music'
          ? `/music/${id}`
          : `/${activeTab}/${id}`;
    await fetch(`${API}${endpoint}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    showToast('Item excluído com sucesso.');
    loadData();
  };

  const handleBrandLogoUpload = async (file: File | null) => {
    if (!file) return;
    setBrandLogoUploading(true);
    try {
      await api.uploadBrandLogo(file, getToken());
      await refreshBrand();
      showToast('Logo do header atualizada.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar logo do header.';
      showToast(msg, 'error');
    } finally {
      setBrandLogoUploading(false);
    }
  };

  const handleBrandLogoRemove = async () => {
    setBrandLogoUploading(true);
    try {
      await api.deleteBrandLogo(getToken());
      await refreshBrand();
      showToast('Logo personalizada removida. Padrão restaurado.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover logo do header.';
      showToast(msg, 'error');
    } finally {
      setBrandLogoUploading(false);
    }
  };

  const handleBrandFaviconUpload = async (file: File | null) => {
    if (!file) return;
    setBrandFaviconUploading(true);
    try {
      await api.uploadBrandFavicon(file, getToken());
      await refreshBrand();
      showToast('Favicon da aba do navegador atualizado.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar favicon.';
      showToast(msg, 'error');
    } finally {
      setBrandFaviconUploading(false);
    }
  };

  const handleBrandFaviconRemove = async () => {
    setBrandFaviconUploading(true);
    try {
      await api.deleteBrandFavicon(getToken());
      await refreshBrand();
      showToast('Favicon personalizado removido. Padrão restaurado.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover favicon.';
      showToast(msg, 'error');
    } finally {
      setBrandFaviconUploading(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite) return;
    setContactStatus('saving');
    try {
      const res = await fetch(`${API}/contact/${selectedSite.id}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: contactForm.phone || null,
          whatsapp: contactForm.whatsapp || null,
          email: contactForm.email || null,
          address: contactForm.address || null,
          instagram: contactForm.instagram || null,
          latitude: contactForm.latitude ? parseFloat(contactForm.latitude) : null,
          longitude: contactForm.longitude ? parseFloat(contactForm.longitude) : null,
        }),
      });
      if (!res.ok) throw new Error('Falha ao salvar contato');
      setContactStatus('saved');
      showToast('Informações de contato salvas.');
      setTimeout(() => setContactStatus('idle'), 2500);
    } catch {
      setContactStatus('error');
      showToast('Erro ao salvar contato.', 'error');
    }
  };

  const toggleOnAir = async () => {
    const next = !radioOnAir;
    setRadioOnAir(next);
    try {
      await fetch(`${API}/radio/config`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isOnAir: next }),
      });
      showToast(next ? 'Rádio colocada no ar.' : 'Rádio colocada fora do ar.');
    } catch {
      setRadioOnAir(!next);
      showToast('Erro ao alternar status da rádio.', 'error');
    }
  };

  const resetItemForms = () => {
    setProductForm({
      name: '',
      description: '',
      price: '189.90',
      category: 'camiseta',
      sizes: 'P, M, G, GG',
      badge: '',
      paymentNote: DEFAULT_PAYMENT_NOTE,
      model3dType: 'tshirt',
      primaryColor: '#151414',
      secondaryColor: '#FF2E4C',
      inStock: true,
      featured: false,
      order: '0',
    });
    setServiceForm({ name: '', description: '', order: '0' });
    setProForm({ name: '', specialty: '', bio: '' });
    setEventForm({ title: '', description: '', date: '', location: '' });
    setHeroForm({ altText: '', order: '0' });
    setMusicLinkForm({ title: '', artist: '', url: '', type: 'spotify', order: '0' });
    setRadioForm({ title: '', artist: '', order: '0', sourceType: 'audio', url: '' });
    handleProductPhotoSelect('front', null);
    handleProductPhotoSelect('back', null);
  };

  const openCreateItem = () => {
    setError('');
    setEditingItem(null);
    resetItemForms();
    setShowItemModal(true);
  };

  const openEditItem = (item: EditableItem) => {
    setError('');
    handleProductPhotoSelect('front', null);
    handleProductPhotoSelect('back', null);
    setEditingItem(item);

    if (activeTab === 'products') {
      const prod = item as Product;
      void checkProductPhoto('front', getImageUrl(prod.imageUrl) || null);
      void checkProductPhoto('back', getImageUrl(prod.backImageUrl || '') || null);
      setProductForm({
        name: prod.name || '',
        description: prod.description || '',
        price: String(prod.price ?? 0),
        category: prod.category || 'camiseta',
        sizes: prod.sizes || 'P, M, G, GG',
        badge: prod.badge || '',
        paymentNote: prod.paymentNote ?? '',
        model3dType: prod.model3dType || 'tshirt',
        primaryColor: prod.primaryColor || '#151414',
        secondaryColor: prod.secondaryColor || '#FF2E4C',
        inStock: prod.inStock !== false,
        featured: Boolean(prod.featured),
        order: String(prod.order ?? 0),
      });
    } else if (activeTab === 'services') {
      const s = item as Service;
      setServiceForm({
        name: s.name || '',
        description: s.description || '',
        order: String(s.order ?? 0),
      });
    } else if (activeTab === 'professionals') {
      const p = item as Professional;
      setProForm({
        name: p.name || '',
        specialty: p.specialty || '',
        bio: p.bio || '',
      });
    } else if (activeTab === 'events') {
      const ev = item as EventType;
      setEventForm({
        title: ev.title || '',
        description: ev.description || '',
        date: ev.date ? String(ev.date).slice(0, 10) : '',
        location: ev.location || '',
      });
    } else if (activeTab === 'hero') {
      const h = item as HeroImage;
      setHeroForm({
        altText: h.altText || '',
        order: String(h.order ?? 0),
      });
    } else if (activeTab === 'music') {
      const m = item as SiteMusicLink;
      setMusicLinkForm({
        title: m.title || '',
        artist: m.artist || '',
        url: m.url || '',
        type: m.type || 'spotify',
        order: String(m.order ?? 0),
      });
    } else if (activeTab === 'radio') {
      const r = item as RadioTrack;
      const detectedType = detectTrackSourceType(r);
      setRadioForm({
        title: r.title || '',
        artist: r.artist || '',
        order: String(r.order ?? 0),
        sourceType: detectedType,
        url: detectedType !== 'audio' ? r.audioUrl || '' : '',
      });
    }

    setShowItemModal(true);
  };

  const toggleActive = async (item: EditableItem) => {
    const endpoint =
      activeTab === 'radio'
        ? `/radio/tracks/${item.id}`
        : activeTab === 'music'
          ? `/music/${item.id}`
          : `/${activeTab}/${item.id}`;
    await fetch(`${API}${endpoint}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${getToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ active: !item.active }),
    });
    showToast('Status atualizado.');
    loadData();
  };

  const updateAppointmentStatus = async (id: string, status: string) => {
    await fetch(`${API}/appointments/${id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${getToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status }),
    });
    showToast('Status do agendamento atualizado.');
    loadData();
  };

  const handleCreateOrUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite && activeTab !== 'radio') return;
    setSubmitLoading(true);
    setError('');

    try {
      let body: string | null = null;
      const headers: Record<string, string> = { Authorization: `Bearer ${getToken()}` };
      let isMultipart = false;
      const formData = new FormData();
      const isEdit = !!editingItem;

      if (activeTab === 'products') {
        // Only new files block: price or stock of an old product must stay editable
        const checks = [selectedFile && photoChecks.front, selectedBackFile && photoChecks.back];
        if (checks.includes('checking')) {
          setError('Aguarde a checagem das fotos terminar.');
          setSubmitLoading(false);
          return;
        }
        if (checks.includes('person')) {
          setError('Troque a foto que mostra uma pessoa: a loja precisa da peça sozinha.');
          setSubmitLoading(false);
          return;
        }
        formData.append('name', productForm.name);
        formData.append('description', productForm.description);
        formData.append('price', productForm.price);
        formData.append('category', productForm.category);
        formData.append('sizes', productForm.sizes);
        formData.append('badge', productForm.badge);
        formData.append('paymentNote', productForm.paymentNote);
        formData.append('model3dType', productForm.model3dType);
        formData.append('primaryColor', productForm.primaryColor);
        formData.append('secondaryColor', productForm.secondaryColor);
        formData.append('inStock', String(productForm.inStock));
        formData.append('featured', String(productForm.featured));
        formData.append('order', productForm.order);
        formData.append('siteId', selectedSite!.id);
        if (selectedFile) formData.append('image', selectedFile);
        if (selectedBackFile) formData.append('backImage', selectedBackFile);
        isMultipart = true;
      } else if (activeTab === 'services') {
        formData.append('name', serviceForm.name);
        formData.append('description', serviceForm.description);
        formData.append('order', serviceForm.order);
        formData.append('siteId', selectedSite!.id);
        if (selectedFile) formData.append('image', selectedFile);
        isMultipart = true;
      } else if (activeTab === 'professionals') {
        formData.append('name', proForm.name);
        formData.append('bio', proForm.bio);
        formData.append('specialty', proForm.specialty);
        formData.append('siteId', selectedSite!.id);
        if (selectedFile) formData.append('image', selectedFile);
        isMultipart = true;
      } else if (activeTab === 'events') {
        formData.append('title', eventForm.title);
        formData.append('description', eventForm.description);
        formData.append('date', eventForm.date);
        formData.append('location', eventForm.location);
        formData.append('siteId', selectedSite!.id);
        if (selectedFile) formData.append('image', selectedFile);
        isMultipart = true;
      } else if (activeTab === 'hero') {
        if (!isEdit && !selectedFile) {
          setError('Selecione uma imagem para fazer upload.');
          setSubmitLoading(false);
          return;
        }
        if (selectedFile) formData.append('image', selectedFile);
        formData.append('altText', heroForm.altText);
        formData.append('order', heroForm.order);
        formData.append('siteId', selectedSite!.id);
        isMultipart = true;
      } else if (activeTab === 'music') {
        body = JSON.stringify({
          title: musicLinkForm.title,
          artist: musicLinkForm.artist,
          url: musicLinkForm.url,
          type: musicLinkForm.type,
          order: parseInt(musicLinkForm.order, 10) || 0,
          siteId: selectedSite!.id,
        });
        headers['Content-Type'] = 'application/json';
      } else if (activeTab === 'radio') {
        if (radioForm.sourceType === 'audio') {
          if (isEdit) {
            body = JSON.stringify({
              title: radioForm.title,
              artist: radioForm.artist,
              order: parseInt(radioForm.order, 10) || 0,
            });
            headers['Content-Type'] = 'application/json';
          } else {
            if (!selectedFile) {
              setError('Selecione um arquivo de áudio para upload.');
              setSubmitLoading(false);
              return;
            }
            formData.append('audio', selectedFile);
            formData.append('title', radioForm.title);
            formData.append('artist', radioForm.artist);
            formData.append('order', radioForm.order);
            formData.append('sourceType', 'audio');
            isMultipart = true;
          }
        } else {
          const cleanUrl = radioForm.url.trim();
          if (!cleanUrl) {
            setError('Informe um link válido do YouTube ou Spotify.');
            setSubmitLoading(false);
            return;
          }
          body = JSON.stringify({
            title: radioForm.title,
            artist: radioForm.artist,
            order: parseInt(radioForm.order, 10) || 0,
            sourceType: radioForm.sourceType,
            url: cleanUrl,
          });
          headers['Content-Type'] = 'application/json';
        }
      }

      let endpoint =
        activeTab === 'radio'
          ? '/radio/tracks'
          : activeTab === 'music'
            ? '/music'
            : `/${activeTab}`;
      if (isEdit && editingItem) {
        endpoint =
          activeTab === 'radio'
            ? `/radio/tracks/${editingItem.id}`
            : activeTab === 'music'
              ? `/music/${editingItem.id}`
              : `/${activeTab}/${editingItem.id}`;
      }

      const res = await fetch(`${API}${endpoint}`, {
        method: isEdit ? 'PUT' : 'POST',
        headers: isMultipart ? { Authorization: `Bearer ${getToken()}` } : headers,
        body: isMultipart ? formData : body,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: `Erro ${res.status}` }));
        throw new Error(errData.error || 'Erro ao salvar item');
      }

      setShowItemModal(false);
      showToast(editingItem ? 'Alterações salvas.' : 'Item cadastrado com sucesso.');
      resetItemForms();
      setEditingItem(null);
      loadData();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro inesperado';
      setError(message);
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    router.push('/admin/login');
  };

  const isStoreSite = selectedSite?.slug === 'store' || Boolean(selectedSite?.isFixed);

  const tabs: {
    key: AdminTabKey;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    ...(isStoreSite
      ? [{ key: 'products' as AdminTabKey, label: 'Produtos da Loja', icon: Cube3DIcon }]
      : []),
    { key: 'services', label: 'Serviços / Produtos', icon: LayersIcon },
    { key: 'professionals', label: 'Equipe / Artistas', icon: UsersIcon },
    { key: 'tools', label: 'Seções & Fundos', icon: SlidersIcon },
    { key: 'template', label: 'Template & Acesso', icon: ShieldIcon },
    { key: 'appointments', label: 'Agendamentos', icon: CalendarIcon },
    { key: 'schedule', label: 'Horários de Atendimento', icon: ClockIcon },
    { key: 'music', label: 'Links de Música', icon: MusicIcon },
    { key: 'events', label: 'Eventos', icon: CalendarIcon },
    { key: 'hero', label: 'Hero & Carrossel', icon: ImageIcon },
    { key: 'contact', label: 'Contato & Mapa', icon: MapPinIcon },
    ...(user?.role === 'SUPER_ADMIN'
      ? [
          { key: 'radio' as AdminTabKey, label: 'Rádio Global', icon: RadioIcon },
          { key: 'brand' as AdminTabKey, label: 'Logo & Favicon', icon: ImageIcon },
        ]
      : []),
    { key: 'manual', label: 'Manual', icon: BookIcon },
  ];

  const isStoreUnit = (site: Site) => site.slug === 'store' || Boolean(site.isFixed);

  const openFromManual = (target: ManualTarget, unit?: 'store' | 'studio') => {
    if (unit && selectedSite && isStoreUnit(selectedSite) !== (unit === 'store')) {
      const next = sites.find((s) => isStoreUnit(s) === (unit === 'store'));
      if (next) {
        setSelectedSite(next);
        initSiteToolsForm(next);
        initSiteIdentityForm(next);
      }
    }
    setActiveTab(target);
    window.scrollTo(0, 0);
  };

  const renderThumb = (imageUrl?: string | null, fallbackText?: string) => {
    const src = getImageUrl(imageUrl || '');
    if (src) {
      return <img src={src} alt="" className={styles.thumbImg} />;
    }
    return (
      <div className={styles.thumbFallback} aria-hidden="true">
        {fallbackText ? fallbackText.slice(0, 2).toUpperCase() : '027'}
      </div>
    );
  };

  const renderTable = () => {
    if (activeTab === 'manual') {
      const labels: Partial<Record<ManualTarget, string>> = { products: 'Produtos da Loja' };
      tabs.forEach((t) => {
        if (t.key !== 'manual') labels[t.key] = t.label;
      });
      return (
        <AdminManual
          isSuper={user?.role === 'SUPER_ADMIN'}
          hasStore={sites.some(isStoreUnit)}
          hasStudio={sites.some((s) => !isStoreUnit(s))}
          tabLabels={labels}
          onOpen={openFromManual}
        />
      );
    }

    if (!sitesLoaded) {
      return <p className={styles.loadingText}>Carregando unidades...</p>;
    }

    if (!selectedSite && activeTab !== 'radio' && activeTab !== 'brand') {
      return (
        <div className={styles.emptyBox}>
          {user?.role === 'SUPER_ADMIN' ? (
            <div className={styles.emptyActionCol}>
              <p>
                Nenhum template cadastrado ainda. Crie seu primeiro template para começar a configurar o site.
              </p>
              <button
                type="button"
                className="btn btn--accent"
                onClick={() => {
                  setError('');
                  setSiteForm(INITIAL_SITE_FORM);
                  setShowNewAdminPassword(false);
                  setShowSiteModal(true);
                }}
              >
                <PlusIcon size={16} />
                <span>Criar Primeiro Template</span>
              </button>
            </div>
          ) : (
            <p>
              Nenhum template ou unidade vinculado a esta conta no momento. Solicite ao administrador geral o vínculo a uma unidade.
            </p>
          )}
        </div>
      );
    }

    if (loading) {
      return <p className={styles.loadingText}>Carregando dados da unidade...</p>;
    }

    if (activeTab === 'schedule' && selectedSite) {
      return (
        <ScheduleEditor
          key={selectedSite.id}
          siteId={selectedSite.id}
          onNotify={showToast}
          onOpenTeam={() => setActiveTab('professionals')}
        />
      );
    }

    if (activeTab === 'template' && selectedSite) {
      const isSuper = user?.role === 'SUPER_ADMIN';
      return (
        <div className={styles.templateLayout}>
          <form onSubmit={handleSaveSiteIdentity} className={styles.templateCard}>
            <div className={styles.templateCardHead}>
              <div>
                <h2 className={styles.panelFormTitle}>Identidade e Configurações da Tela</h2>
                <p className={styles.panelFormSub}>
                  {isSuper
                    ? 'Edite nome, título, badge, cor, slug de acesso e visibilidade deste template.'
                    : 'Personalize o título, subtítulo, etiqueta e cor principal desta unidade.'}
                </p>
              </div>
              <button
                type="submit"
                className="btn btn--accent"
                disabled={identityStatus === 'saving'}
              >
                {identityStatus === 'saving'
                  ? 'Salvando...'
                  : identityStatus === 'saved'
                    ? 'Configurações Salvas'
                    : 'Salvar Template'}
              </button>
            </div>

            <div className={styles.twoColForm}>
              <div className="form-group">
                <label className="form-label" htmlFor="tpl-name">
                  Nome do Template / Unidade *
                </label>
                <input
                  id="tpl-name"
                  className="form-input"
                  required
                  value={siteIdentityForm.name}
                  onChange={(e) =>
                    setSiteIdentityForm({ ...siteIdentityForm, name: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="tpl-badge">
                  Etiqueta / Badge
                </label>
                <input
                  id="tpl-badge"
                  className="form-input"
                  value={siteIdentityForm.badge}
                  onChange={(e) =>
                    setSiteIdentityForm({ ...siteIdentityForm, badge: e.target.value })
                  }
                  placeholder="Ex: ESTÚDIO PRIVADO"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="tpl-title">
                Título do Hero *
              </label>
              <input
                id="tpl-title"
                className="form-input"
                required
                value={siteIdentityForm.title}
                onChange={(e) =>
                  setSiteIdentityForm({ ...siteIdentityForm, title: e.target.value })
                }
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="tpl-subtitle">
                Subtítulo
              </label>
              <textarea
                id="tpl-subtitle"
                className="form-input form-textarea"
                value={siteIdentityForm.subtitle}
                onChange={(e) =>
                  setSiteIdentityForm({ ...siteIdentityForm, subtitle: e.target.value })
                }
                placeholder="Texto de apoio abaixo do título principal..."
              />
            </div>

            <div className={styles.twoColForm}>
              <div className="form-group">
                <label className="form-label" htmlFor="tpl-color">
                  Cor de Destaque (HEX)
                </label>
                <div className={styles.colorFieldRow}>
                  <input
                    type="color"
                    aria-label="Seletor visual de cor do template"
                    value={sanitizeHexColor(siteIdentityForm.accentColor)}
                    onChange={(e) =>
                      setSiteIdentityForm({
                        ...siteIdentityForm,
                        accentColor: e.target.value,
                      })
                    }
                    className={styles.colorPicker}
                  />
                  <input
                    id="tpl-color"
                    className="form-input"
                    value={siteIdentityForm.accentColor}
                    onChange={(e) =>
                      setSiteIdentityForm({
                        ...siteIdentityForm,
                        accentColor: e.target.value,
                      })
                    }
                    placeholder="#C41E3A"
                  />
                </div>
              </div>

              {isSuper && (
                <div className="form-group">
                  <label className="form-label" htmlFor="tpl-order">
                    Ordem no Portal
                  </label>
                  <input
                    id="tpl-order"
                    className="form-input"
                    type="number"
                    value={siteIdentityForm.order}
                    onChange={(e) =>
                      setSiteIdentityForm({ ...siteIdentityForm, order: e.target.value })
                    }
                  />
                </div>
              )}
            </div>

            {isSuper && (
              <>
                <div className="form-group">
                  <label className="form-label" htmlFor="tpl-slug">
                    Slug / Rota URL *
                  </label>
                  <input
                    id="tpl-slug"
                    className="form-input"
                    required
                    disabled={!!selectedSite.isFixed}
                    value={siteIdentityForm.slug}
                    onChange={(e) =>
                      setSiteIdentityForm({ ...siteIdentityForm, slug: e.target.value })
                    }
                    placeholder="Ex: studio-sul"
                  />
                  <span className={styles.helperText}>
                    {selectedSite.isFixed
                      ? `Unidade fixa do sistema — rota permanente em /${selectedSite.slug}`
                      : `URL pública do template: /${siteIdentityForm.slug || selectedSite.slug}`}
                  </span>
                </div>

                <div className={styles.toggleCard}>
                  <label className={styles.toggleLabel} htmlFor="tpl-active">
                    <input
                      id="tpl-active"
                      type="checkbox"
                      checked={siteIdentityForm.active}
                      disabled={!!selectedSite.isDefault}
                      onChange={(e) =>
                        setSiteIdentityForm({
                          ...siteIdentityForm,
                          active: e.target.checked,
                        })
                      }
                      className={styles.checkboxInput}
                    />
                    <span>Template ativo (visível no portal e menu público)</span>
                  </label>
                  {selectedSite.isDefault && (
                    <span className={styles.toggleHelp}>
                      O template padrão permanece sempre ativo no portal.
                    </span>
                  )}
                </div>
              </>
            )}
          </form>

          <section className={styles.templateCard} aria-labelledby="template-users-heading">
            <div className={styles.templateCardHead}>
              <div>
                <h2 id="template-users-heading" className={styles.panelFormTitle}>
                  Usuários com Acesso a este Template
                </h2>
                <p className={styles.panelFormSub}>
                  {isSuper
                    ? 'Administradores deste template podem fazer login em /admin/login e gerenciar conteúdo, seções e identidade da unidade.'
                    : 'Visualize os administradores vinculados a esta unidade ou atualize seus próprios dados de acesso.'}
                </p>
              </div>
              {isSuper && (
                <button
                  type="button"
                  className="btn btn--accent"
                  onClick={openCreateUserModal}
                >
                  <PlusIcon size={16} />
                  <span>Novo Usuário</span>
                </button>
              )}
            </div>

            {!templateUsers.length ? (
              <div className={styles.emptyBox}>
                <p>
                  {isSuper
                    ? 'Nenhum administrador específico vinculado a este template ainda. Clique em "Novo Usuário" para criar um acesso.'
                    : 'Nenhum usuário listado para esta unidade.'}
                </p>
              </div>
            ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Email de Login</th>
                      <th>Perfil</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {templateUsers.map((u) => {
                      const isSelf = u.id === user?.id;
                      const canEditThisUser = isSuper || isSelf;
                      return (
                        <tr key={u.id}>
                          <td className={styles.tdBold}>
                            <span>{u.name}</span>
                            {isSelf && <span className={styles.selfTag}>Você</span>}
                          </td>
                          <td className={styles.tdMono}>{u.email}</td>
                          <td>
                            <span className={styles.roleBadge}>{u.role}</span>
                          </td>
                          <td>
                            <div className={styles.actionRow}>
                              {canEditThisUser && (
                                <button
                                  type="button"
                                  className={styles.iconActionBtn}
                                  onClick={() => openEditUserModal(u)}
                                  aria-label={`Editar usuário ${u.name}`}
                                  title={isSelf && !isSuper ? 'Editar meus dados / senha' : 'Editar / Trocar senha'}
                                >
                                  <EditIcon size={15} />
                                </button>
                              )}
                              {isSuper && (
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                  onClick={() => handleDeleteUser(u)}
                                  aria-label={`Excluir usuário ${u.name}`}
                                  title="Excluir usuário"
                                >
                                  <TrashIcon size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      );
    }

    if (activeTab === 'tools') {
      const activeSections = [...siteSections]
        .filter((s) => s.enabled)
        .sort((a, b) => a.order - b.order);
      const availableSections = [...siteSections]
        .filter((s) => !s.enabled)
        .sort((a, b) => a.order - b.order);

      return (
        <form onSubmit={handleSaveTools} className={styles.sectionsManager}>
          <div className={styles.sectionsTopBar}>
            <div>
              <h2 className={styles.panelFormTitle}>Seções e Planos de Fundo</h2>
              <p className={styles.panelFormSub}>
                Adicione, remova ou reordene apenas as 8 seções existentes desta unidade e defina uma imagem de fundo opcional para cada uma.
              </p>
            </div>
            <div className={styles.sectionsSaveRow}>
              {sectionsDirty && (
                <span className={styles.dirtyBadge}>Alterações não salvas</span>
              )}
              <button
                type="submit"
                className="btn btn--accent"
                disabled={toolsStatus === 'saving'}
              >
                {toolsStatus === 'saving'
                  ? 'Salvando...'
                  : toolsStatus === 'saved'
                    ? 'Seções Salvas'
                    : 'Salvar Seções e Ordem'}
              </button>
            </div>
          </div>

          <div>
            <h3 className={styles.sectionsGroupTitle}>
              Seções Ativas no Site ({activeSections.length}/8)
            </h3>

            {activeSections.length === 0 ? (
              <div className={styles.emptyBox}>
                <p>Nenhuma seção ativa. Adicione abaixo uma das seções disponíveis.</p>
              </div>
            ) : (
              <div className={styles.sectionList}>
                {activeSections.map((section, idx) => {
                  const meta = SITE_SECTION_CATALOG[section.sectionKey];
                  const bgSrc = getImageUrl(section.backgroundImageUrl || '');
                  const isUploading = uploadingSectionKey === section.sectionKey;
                  const fileInputId = `section-bg-${section.sectionKey}`;

                  return (
                    <div key={section.sectionKey} className={styles.sectionCard}>
                      <div className={styles.sectionCardHead}>
                        <div className={styles.sectionIdentity}>
                          <span className={styles.sectionOrderBadge}>
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div>
                            <h4 className={styles.sectionCardTitle}>{meta.label}</h4>
                            <p className={styles.sectionCardDesc}>{meta.description}</p>
                          </div>
                        </div>

                        <div className={styles.sectionControls}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            disabled={idx === 0}
                            onClick={() => moveSection(section.sectionKey, 'up')}
                            aria-label={`Mover ${meta.label} para cima`}
                            title="Subir"
                          >
                            <ChevronUpIcon size={15} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            disabled={idx === activeSections.length - 1}
                            onClick={() => moveSection(section.sectionKey, 'down')}
                            aria-label={`Mover ${meta.label} para baixo`}
                            title="Descer"
                          >
                            <ChevronDownIcon size={15} />
                          </button>
                          <button
                            type="button"
                            className={styles.sectionRemoveBtn}
                            onClick={() => removeSection(section.sectionKey)}
                            aria-label={`Remover seção ${meta.label}`}
                          >
                            <XIcon size={14} />
                            <span>Remover</span>
                          </button>
                        </div>
                      </div>

                      <div className={styles.sectionBgBar}>
                        <div className={styles.sectionBgPreviewWrap}>
                          {bgSrc ? (
                            <img
                              src={bgSrc}
                              alt={`Fundo de ${meta.label}`}
                              className={styles.sectionBgThumb}
                            />
                          ) : (
                            <div className={styles.sectionBgEmpty} aria-hidden="true">
                              <ImageIcon size={16} />
                            </div>
                          )}
                          <div className={styles.sectionBgStatus}>
                            <span className={styles.sectionBgLabel}>Imagem de Fundo</span>
                            <span className={styles.sectionBgState}>
                              {bgSrc
                                ? 'Imagem personalizada configurada'
                                : 'Sem imagem (usa fundo do tema)'}
                            </span>
                          </div>
                        </div>

                        <div className={styles.sectionBgActions}>
                          <input
                            id={fileInputId}
                            type="file"
                            accept="image/*"
                            disabled={isUploading}
                            className={styles.hiddenFileInput}
                            onChange={(e) => {
                              const file = e.currentTarget.files?.[0] || null;
                              e.currentTarget.value = '';
                              void handleSectionBgUpload(section.sectionKey, file);
                            }}
                          />
                          <label
                            htmlFor={fileInputId}
                            className={`${styles.uploadLabelBtn} ${
                              isUploading ? styles.uploadLabelBtnDisabled : ''
                            }`}
                          >
                            <ImageIcon size={14} />
                            <span>
                              {isUploading
                                ? 'Enviando...'
                                : bgSrc
                                  ? 'Trocar fundo'
                                  : 'Enviar fundo'}
                            </span>
                          </label>

                          {bgSrc && (
                            <button
                              type="button"
                              className={`${styles.sectionTextBtn} ${styles.sectionTextBtnDanger}`}
                              disabled={isUploading}
                              onClick={() => handleSectionBgRemove(section.sectionKey)}
                            >
                              <TrashIcon size={13} />
                              <span>Remover fundo</span>
                            </button>
                          )}

                          {section.sectionKey === 'hero' && (
                            <button
                              type="button"
                              className={styles.sectionTextBtn}
                              onClick={() => setActiveTab('hero')}
                            >
                              <span>Abrir Hero & Carrossel</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {section.sectionKey === 'whatsapp' && (
                        <div className={styles.nestedFields}>
                          <div className="form-group">
                            <label className="form-label" htmlFor="wa-card-title">
                              Título do Card WhatsApp
                            </label>
                            <input
                              id="wa-card-title"
                              className="form-input"
                              value={siteToolsForm.whatsappCardTitle}
                              onChange={(e) => {
                                setSiteToolsForm({
                                  ...siteToolsForm,
                                  whatsappCardTitle: e.target.value,
                                });
                                setSectionsDirty(true);
                              }}
                              placeholder="Atendimento Direto no WhatsApp"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor="wa-card-text">
                              Descrição do Card
                            </label>
                            <textarea
                              id="wa-card-text"
                              className="form-input form-textarea"
                              value={siteToolsForm.whatsappCardText}
                              onChange={(e) => {
                                setSiteToolsForm({
                                  ...siteToolsForm,
                                  whatsappCardText: e.target.value,
                                });
                                setSectionsDirty(true);
                              }}
                              placeholder="Fale com nossa equipe..."
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor="wa-card-message">
                              Mensagem Pré-preenchida do WhatsApp
                            </label>
                            <input
                              id="wa-card-message"
                              className="form-input"
                              value={siteToolsForm.whatsappCardMessage}
                              onChange={(e) => {
                                setSiteToolsForm({
                                  ...siteToolsForm,
                                  whatsappCardMessage: e.target.value,
                                });
                                setSectionsDirty(true);
                              }}
                              placeholder="Olá! Vim pelo site."
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <h3 className={styles.sectionsGroupTitle}>
              Adicionar Seção Disponível ({availableSections.length})
            </h3>
            {availableSections.length === 0 ? (
              <div className={styles.emptyBox}>
                <p>Todas as 8 seções existentes já estão ativas neste site.</p>
              </div>
            ) : (
              <div className={styles.availableGrid}>
                {availableSections.map((section) => {
                  const meta = SITE_SECTION_CATALOG[section.sectionKey];
                  return (
                    <div key={section.sectionKey} className={styles.availableCard}>
                      <div>
                        <h4 className={styles.availableTitle}>{meta.label}</h4>
                        <p className={styles.availableDesc}>{meta.description}</p>
                      </div>
                      <button
                        type="button"
                        className={styles.addSectionBtn}
                        onClick={() => addSection(section.sectionKey)}
                      >
                        <PlusIcon size={14} />
                        <span>Adicionar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      );
    }

    if (activeTab === 'contact') {
      return (
        <form onSubmit={handleSaveContact} className={styles.panelForm}>
          <div className={styles.panelFormHeader}>
            <h2 className={styles.panelFormTitle}>Informações de Contato & Mapa</h2>
            <p className={styles.panelFormSub}>
              Estes dados alimentam a seção de contato, os botões de WhatsApp e o mapa da unidade.
            </p>
          </div>

          <div className={styles.twoColForm}>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-phone">
                Telefone
              </label>
              <input
                id="contact-phone"
                className="form-input"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                placeholder="(11) 99999-0000"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-whatsapp">
                WhatsApp (DDI + DDD + Número)
              </label>
              <input
                id="contact-whatsapp"
                className="form-input"
                value={contactForm.whatsapp}
                onChange={(e) => setContactForm({ ...contactForm, whatsapp: e.target.value })}
                placeholder="5511999990000"
              />
            </div>
          </div>

          <div className={styles.twoColForm}>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-email">
                Email
              </label>
              <input
                id="contact-email"
                className="form-input"
                type="email"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                placeholder="contato@underground.com"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-instagram">
                Instagram
              </label>
              <input
                id="contact-instagram"
                className="form-input"
                value={contactForm.instagram}
                onChange={(e) => setContactForm({ ...contactForm, instagram: e.target.value })}
                placeholder="@underground"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="contact-address">
              Endereço Completo
            </label>
            <input
              id="contact-address"
              className="form-input"
              value={contactForm.address}
              onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })}
              placeholder="Rua Exemplo, 123 - Centro"
            />
          </div>

          <div className={styles.twoColForm}>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-lat">
                Latitude
              </label>
              <input
                id="contact-lat"
                className="form-input"
                value={contactForm.latitude}
                onChange={(e) => setContactForm({ ...contactForm, latitude: e.target.value })}
                placeholder="-23.5505"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="contact-lng">
                Longitude
              </label>
              <input
                id="contact-lng"
                className="form-input"
                value={contactForm.longitude}
                onChange={(e) => setContactForm({ ...contactForm, longitude: e.target.value })}
                placeholder="-46.6333"
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn--accent"
            disabled={contactStatus === 'saving'}
          >
            {contactStatus === 'saving'
              ? 'Salvando...'
              : contactStatus === 'saved'
                ? 'Contato Salvo'
                : 'Salvar Contato'}
          </button>
        </form>
      );
    }

    if (activeTab === 'brand') {
      return (
        <div className={styles.templateLayout}>
          <section className={styles.templateCard}>
            <div className={styles.templateCardHead}>
              <div>
                <h2 className={styles.panelFormTitle}>Imagem da Logo no Header</h2>
                <p className={styles.panelFormSub}>
                  Substitui o texto &quot;UNDERGROUND 027&quot; no cabeçalho de todo o site por uma imagem personalizada. Use preferencialmente PNG ou WebP com fundo transparente.
                </p>
              </div>
            </div>

            <div className={styles.brandHeaderPreview}>
              <div className={styles.brandPreviewBar}>
                <div className={styles.brandPreviewLeft}>
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={brand.brandName || 'Underground 027'}
                      className={styles.brandPreviewLogoImg}
                    />
                  ) : (
                    <div className={styles.brandPreviewFallback}>
                      <BrandMark size={26} />
                      <span>UNDERGROUND 027</span>
                    </div>
                  )}
                  <span className={styles.brandPreviewCrumb}>/ Loja Underground</span>
                </div>
                <span className={styles.brandPreviewStatus}>
                  {logoSrc ? 'Logo personalizada ativa' : 'Usando texto padrão'}
                </span>
              </div>
            </div>

            <div className={styles.brandUploadActions}>
              <input
                id="brand-logo-file"
                type="file"
                accept="image/*"
                disabled={brandLogoUploading}
                className={styles.hiddenFileInput}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0] || null;
                  e.currentTarget.value = '';
                  void handleBrandLogoUpload(file);
                }}
              />
              <label
                htmlFor="brand-logo-file"
                className={`btn btn--accent ${
                  brandLogoUploading ? styles.uploadLabelBtnDisabled : ''
                }`}
              >
                <ImageIcon size={16} />
                <span>
                  {brandLogoUploading
                    ? 'Enviando...'
                    : logoSrc
                      ? 'Trocar Imagem do Header'
                      : 'Enviar Imagem do Header'}
                </span>
              </label>

              {logoSrc && (
                <button
                  type="button"
                  className={styles.dangerOutlineBtn}
                  disabled={brandLogoUploading}
                  onClick={handleBrandLogoRemove}
                >
                  <TrashIcon size={15} />
                  <span>Remover e voltar ao padrão</span>
                </button>
              )}
            </div>
          </section>

          <section className={styles.templateCard}>
            <div className={styles.templateCardHead}>
              <div>
                <h2 className={styles.panelFormTitle}>Favicon da Aba do Navegador</h2>
                <p className={styles.panelFormSub}>
                  Ícone exibido na aba do navegador e nos favoritos do celular/desktop. Use uma imagem quadrada em ICO, PNG ou WebP (ex: 64×64 ou 256×256).
                </p>
              </div>
            </div>

            <div className={styles.brandHeaderPreview}>
              <div className={styles.brandPreviewBar}>
                <div className={styles.browserTabMock}>
                  <img
                    src={faviconSrc || '/favicon.ico'}
                    alt="Prévia do favicon"
                    className={styles.browserTabFavicon}
                  />
                  <span className={styles.browserTabTitle}>Underground 027</span>
                  <XIcon size={12} className={styles.browserTabClose} />
                </div>
                <span className={styles.brandPreviewStatus}>
                  {faviconSrc ? 'Favicon personalizado ativo' : 'Usando ícone padrão'}
                </span>
              </div>
            </div>

            <div className={styles.brandUploadActions}>
              <input
                id="brand-favicon-file"
                type="file"
                accept="image/png,image/webp,image/jpeg,image/gif,image/x-icon,.ico"
                disabled={brandFaviconUploading}
                className={styles.hiddenFileInput}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0] || null;
                  e.currentTarget.value = '';
                  void handleBrandFaviconUpload(file);
                }}
              />
              <label
                htmlFor="brand-favicon-file"
                className={`btn btn--accent ${
                  brandFaviconUploading ? styles.uploadLabelBtnDisabled : ''
                }`}
              >
                <ImageIcon size={16} />
                <span>
                  {brandFaviconUploading
                    ? 'Enviando...'
                    : faviconSrc
                      ? 'Trocar Favicon'
                      : 'Enviar Favicon'}
                </span>
              </label>

              {faviconSrc && (
                <button
                  type="button"
                  className={styles.dangerOutlineBtn}
                  disabled={brandFaviconUploading}
                  onClick={handleBrandFaviconRemove}
                >
                  <TrashIcon size={15} />
                  <span>Remover e voltar ao padrão</span>
                </button>
              )}
            </div>
          </section>
        </div>
      );
    }

    if (activeTab === 'radio') {
      const tracks = data as RadioTrack[];
      return (
        <div>
          <div className={styles.radioStatusBar}>
            <div className={styles.radioStatusInfo}>
              <RadioIcon size={18} className={styles.radioStatusIcon} />
              <div>
                <div className={styles.radioStatusLabel}>Transmissão Rádio Global 027 FM</div>
                <div className={styles.radioStatusSub}>
                  {radioOnAir
                    ? 'Player visível e disponível em todas as páginas públicas.'
                    : 'Player oculto nas páginas públicas.'}
                </div>
              </div>
            </div>

            <div className={styles.radioStatusControls}>
              <span
                className={`${styles.badge} ${
                  radioOnAir ? styles.badgeActive : styles.badgeInactive
                }`}
              >
                <span className={styles.statusDot} aria-hidden="true" />
                {radioOnAir ? 'NO AR' : 'FORA DO AR'}
              </span>
              <button type="button" className="btn btn--outline" onClick={toggleOnAir}>
                {radioOnAir ? 'Tirar do Ar' : 'Colocar no Ar'}
              </button>
            </div>
          </div>

          {!tracks.length ? (
            <div className={styles.emptyBox}>
              <p>Nenhuma faixa cadastrada. Clique em &quot;+ Adicionar Novo&quot; para enviar um MP3 ou adicionar um link do YouTube ou Spotify.</p>
            </div>
          ) : (
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Origem</th>
                    <th>Título</th>
                    <th>Artista</th>
                    <th>Ordem</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {tracks.map((item) => {
                    const sourceType = detectTrackSourceType(item);
                    const isExternalLink =
                      sourceType === 'youtube' || sourceType === 'spotify';
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.originCell}>
                            <span className={styles.originBadge}>
                              {getSourceLabel(sourceType)}
                            </span>
                            {isExternalLink && (
                              <a
                                href={item.audioUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.inlineLink}
                                aria-label={`Abrir ${item.title}`}
                                title={item.audioUrl}
                              >
                                <ExternalLinkIcon size={13} />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className={styles.tdBold}>{item.title}</td>
                        <td>{item.artist || '-'}</td>
                        <td className={styles.tdMono}>{item.order}</td>
                        <td>
                          <button
                            type="button"
                            className={`${styles.badgeBtn} ${
                              item.active ? styles.badgeActive : styles.badgeInactive
                            }`}
                            onClick={() => toggleActive(item)}
                          >
                            {item.active ? 'Ativa' : 'Inativa'}
                          </button>
                        </td>
                        <td>
                          <div className={styles.actionRow}>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() => openEditItem(item)}
                              aria-label={`Editar ${item.title}`}
                              title="Editar"
                            >
                              <EditIcon size={15} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              onClick={() => handleDeleteItem(item.id)}
                              aria-label={`Excluir ${item.title}`}
                              title="Excluir"
                            >
                              <TrashIcon size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      );
    }

    if (!data.length) {
      return (
        <div className={styles.emptyBox}>
          <p>Nenhum registro cadastrado nesta seção.</p>
        </div>
      );
    }

    if (activeTab === 'music') {
      const items = data as SiteMusicLink[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Plataforma</th>
                <th>Título</th>
                <th>Artista / Curadoria</th>
                <th>Link URL</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className={styles.tdMono}>{item.type?.toUpperCase()}</td>
                  <td className={styles.tdBold}>{item.title}</td>
                  <td>{item.artist || '-'}</td>
                  <td className={styles.tdUrl}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.inlineLink}
                    >
                      <span>{item.url}</span>
                      <ExternalLinkIcon size={12} />
                    </a>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.badgeBtn} ${
                        item.active ? styles.badgeActive : styles.badgeInactive
                      }`}
                      onClick={() => toggleActive(item)}
                    >
                      {item.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td>
                    <div className={styles.actionRow}>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditItem(item)}
                        aria-label={`Editar ${item.title}`}
                        title="Editar"
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Excluir ${item.title}`}
                        title="Excluir"
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'appointments') {
      const items = data as Appointment[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Telefone</th>
                <th>Profissional</th>
                <th>Data</th>
                <th>Horário</th>
                <th>Serviço</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const statusClass =
                  item.status === 'confirmed'
                    ? styles.badgeActive
                    : item.status === 'cancelled'
                      ? styles.badgeInactive
                      : styles.badgeWarning;

                return (
                  <tr key={item.id}>
                    <td className={styles.tdBold}>{item.clientName}</td>
                    <td className={styles.tdMono}>{item.clientPhone}</td>
                    <td>{item.professional?.name || '-'}</td>
                    <td className={styles.tdMono}>
                      {formatDay(item.date)}
                    </td>
                    <td className={styles.tdMono}>{item.time}</td>
                    <td>{item.service || '-'}</td>
                    <td>
                      <span className={`${styles.badge} ${statusClass}`}>
                        {APPOINTMENT_STATUS_LABELS[item.status] || item.status}
                      </span>
                    </td>
                    <td>
                      <div className={styles.actionRow}>
                        {item.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionConfirm}`}
                              onClick={() => updateAppointmentStatus(item.id, 'confirmed')}
                              aria-label={`Confirmar agendamento de ${item.clientName}`}
                              title="Confirmar"
                            >
                              <CheckIcon size={15} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              onClick={() => updateAppointmentStatus(item.id, 'cancelled')}
                              aria-label={`Cancelar agendamento de ${item.clientName}`}
                              title="Cancelar"
                            >
                              <XIcon size={15} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleDeleteItem(item.id)}
                          aria-label={`Excluir agendamento de ${item.clientName}`}
                          title="Excluir"
                        >
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'products') {
      const items = data as Product[];
      const modelLabels: Record<string, string> = {
        tshirt: 'Camiseta Oversized',
        hoodie: 'Moletom Hoodie',
        jacket: 'Jaqueta Street',
        cap: 'Boné Snapback',
        pants: 'Calça Cargo',
        skate: 'Shape de Skate',
      };
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Estampa / Foto</th>
                <th>Peça</th>
                <th>Modelagem & Cores</th>
                <th>Preço</th>
                <th>Estoque</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{renderThumb(item.imageUrl, item.name)}</td>
                  <td className={styles.tdBold}>
                    <div>{item.name}</div>
                    {item.badge && (
                      <span className={styles.originBadge}>{item.badge}</span>
                    )}
                    <div style={{ marginTop: 4 }}>
                      {item.model3dStatus === 'ready' && item.modelGlbUrl ? (
                        <span className={`${styles.badge} ${styles.badgeActive}`}>
                          GPU pronto
                        </span>
                      ) : item.model3dStatus === 'processing' || item.model3dStatus === 'queued' ? (
                        <span className={styles.originBadge}>
                          {item.model3dStatus === 'queued' ? 'Na fila GPU...' : 'Renderizando na GPU...'}
                        </span>
                      ) : item.model3dStatus === 'failed' ? (
                        <span
                          className={`${styles.badge} ${styles.badgeInactive}`}
                          title={item.model3dError || 'Falha na GPU'}
                        >
                          Falha GPU
                        </span>
                      ) : (
                        <span className={styles.originBadge}>
                          {gpuConfigured ? 'Aguardando geração' : 'GPU não vinculada'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className={styles.originCell}>
                      <span className={styles.tdMono}>
                        {modelLabels[item.model3dType] || item.model3dType}
                      </span>
                      <span
                        className={styles.siteSwatch}
                        style={{ backgroundColor: item.primaryColor }}
                        title={`Base: ${item.primaryColor}`}
                      />
                      <span
                        className={styles.siteSwatch}
                        style={{ backgroundColor: item.secondaryColor }}
                        title={`Detalhe: ${item.secondaryColor}`}
                      />
                    </div>
                  </td>
                  <td className={styles.tdMono}>
                    R$ {Number(item.price || 0).toFixed(2).replace('.', ',')}
                  </td>
                  <td>
                    <span
                      className={`${styles.badge} ${
                        item.inStock ? styles.badgeActive : styles.badgeInactive
                      }`}
                    >
                      {item.inStock ? 'Disponível' : 'Esgotado'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.badgeBtn} ${
                        item.active ? styles.badgeActive : styles.badgeInactive
                      }`}
                      onClick={() => toggleActive(item)}
                    >
                      {item.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td>
                    <div className={styles.actionRow}>
                      {item.imageUrl && (
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          disabled={generatingProductId === item.id}
                          onClick={() => handleTriggerProduct3d(item)}
                          aria-label={`Renderizar ${item.name} na GPU`}
                          title={
                            gpuConfigured
                              ? 'Renderizar peça no servidor GPU'
                              : 'Servidor GPU (Tailscale) ainda não configurado'
                          }
                        >
                          <RefreshIcon size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditItem(item)}
                        aria-label={`Editar ${item.name}`}
                        title="Editar"
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Excluir ${item.name}`}
                        title="Excluir"
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'services') {
      const items = data as Service[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Mídia</th>
                <th>Nome</th>
                <th>Descrição</th>
                <th>Ordem</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{renderThumb(item.imageUrl, item.name)}</td>
                  <td className={styles.tdBold}>{item.name}</td>
                  <td className={styles.tdMuted}>{item.description}</td>
                  <td className={styles.tdMono}>{item.order}</td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.badgeBtn} ${
                        item.active ? styles.badgeActive : styles.badgeInactive
                      }`}
                      onClick={() => toggleActive(item)}
                    >
                      {item.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td>
                    <div className={styles.actionRow}>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditItem(item)}
                        aria-label={`Editar ${item.name}`}
                        title="Editar"
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Excluir ${item.name}`}
                        title="Excluir"
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'professionals') {
      const items = data as Professional[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Foto</th>
                <th>Nome</th>
                <th>Especialidade</th>
                <th>Biografia</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{renderThumb(item.imageUrl, item.name)}</td>
                  <td className={styles.tdBold}>{item.name}</td>
                  <td>{item.specialty || '-'}</td>
                  <td className={styles.tdMuted}>{item.bio}</td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.badgeBtn} ${
                        item.active ? styles.badgeActive : styles.badgeInactive
                      }`}
                      onClick={() => toggleActive(item)}
                    >
                      {item.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td>
                    <div className={styles.actionRow}>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditItem(item)}
                        aria-label={`Editar ${item.name}`}
                        title="Editar"
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Excluir ${item.name}`}
                        title="Excluir"
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'events') {
      const items = data as EventType[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Imagem</th>
                <th>Título</th>
                <th>Data</th>
                <th>Local</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{renderThumb(item.imageUrl, item.title)}</td>
                  <td className={styles.tdBold}>{item.title}</td>
                  <td className={styles.tdMono}>
                    {formatDay(item.date)}
                  </td>
                  <td>{item.location || '-'}</td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.badgeBtn} ${
                        item.active ? styles.badgeActive : styles.badgeInactive
                      }`}
                      onClick={() => toggleActive(item)}
                    >
                      {item.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td>
                    <div className={styles.actionRow}>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditItem(item)}
                        aria-label={`Editar ${item.title}`}
                        title="Editar"
                      >
                        <EditIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Excluir ${item.title}`}
                        title="Excluir"
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'hero') {
      const items = data as HeroImage[];
      return (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Preview</th>
                <th>Texto Alternativo</th>
                <th>Ordem</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const previewSrc = getImageUrl(item.imageUrl);
                return (
                  <tr key={item.id}>
                    <td>
                      {previewSrc ? (
                        <img
                          src={previewSrc}
                          alt={item.altText || 'Banner'}
                          className={styles.heroThumbnail}
                        />
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>{item.altText || '-'}</td>
                    <td className={styles.tdMono}>{item.order}</td>
                    <td>
                      <button
                        type="button"
                        className={`${styles.badgeBtn} ${
                          item.active ? styles.badgeActive : styles.badgeInactive
                        }`}
                        onClick={() => toggleActive(item)}
                      >
                        {item.active ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td>
                      <div className={styles.actionRow}>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => openEditItem(item)}
                          aria-label={`Editar banner ${item.altText || item.order}`}
                          title="Editar"
                        >
                          <EditIcon size={15} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleDeleteItem(item.id)}
                          aria-label={`Excluir banner ${item.altText || item.order}`}
                          title="Excluir"
                        >
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    return null;
  };

  if (!user) return null;

  const currentTabMeta = tabs.find((t) => t.key === activeTab);
  const canAddItem =
    (!!selectedSite || activeTab === 'radio') &&
    activeTab !== 'contact' &&
    activeTab !== 'tools' &&
    activeTab !== 'template' &&
    activeTab !== 'appointments' &&
    activeTab !== 'brand' &&
    activeTab !== 'manual' &&
    activeTab !== 'schedule';
  const isListTab =
    (!!selectedSite || activeTab === 'radio') &&
    activeTab !== 'contact' &&
    activeTab !== 'tools' &&
    activeTab !== 'template' &&
    activeTab !== 'brand' &&
    activeTab !== 'manual' &&
    activeTab !== 'schedule';

  return (
    <div className={styles.page} style={getSiteThemeVars(selectedSite?.accentColor)}>
      {/* Mobile Header Bar */}
      <div className={styles.mobileBar}>
        <div className={styles.mobileBrand}>
          <BrandMark size={24} />
          <span className={styles.mobileBrandText}>UNDERGROUND 027</span>
        </div>
        <button
          type="button"
          className={styles.mobileMenuBtn}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? 'Fechar menu lateral' : 'Abrir menu lateral'}
        >
          {mobileMenuOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside className={`${styles.sidebar} ${mobileMenuOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.sidebarHeader}>
          <BrandMark size={26} />
          <div className={styles.sidebarBrandMeta}>
            <span className={styles.sidebarTitle}>UNDERGROUND 027</span>
            <span className={styles.sidebarSub}>CMS OPERACIONAL</span>
          </div>
        </div>

        {/* Unit Selector */}
        <div className={styles.siteSelector}>
          <label className={styles.siteSelectorLabel} htmlFor="admin-site-select">
            Unidade / Site Ativo
          </label>
          <div className={styles.selectRow}>
            <span
              className={styles.siteSwatch}
              style={{
                backgroundColor: sanitizeHexColor(selectedSite?.accentColor),
              }}
              aria-hidden="true"
            />
            <select
              id="admin-site-select"
              className={styles.siteSelectDropdown}
              value={selectedSite?.id || ''}
              onChange={(e) => {
                const target = sites.find((s) => s.id === e.target.value);
                if (target) {
                  setSelectedSite(target);
                  initSiteToolsForm(target);
                  initSiteIdentityForm(target);
                  setMobileMenuOpen(false);
                  if (target.slug === 'store' || target.isFixed) {
                    setActiveTab((prev) => (prev === 'services' ? 'products' : prev));
                  } else if (activeTab === 'products') {
                    setActiveTab('services');
                  }
                }
              }}
            >
              {sites.length === 0 ? (
                <option value="">Nenhum template cadastrado</option>
              ) : (
                sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (/{s.slug}){s.isDefault ? ' • Padrão' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          {selectedSite && (
            <Link
              href={`/${selectedSite.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.previewSiteLink}
            >
              <span>Abrir site público</span>
              <ExternalLinkIcon size={13} />
            </Link>
          )}

          {user.role === 'SUPER_ADMIN' && (
            <button
              type="button"
              className={styles.newSiteBtn}
              onClick={() => {
                setError('');
                setSiteForm(INITIAL_SITE_FORM);
                setShowNewAdminPassword(false);
                setShowSiteModal(true);
                setMobileMenuOpen(false);
              }}
            >
              <PlusIcon size={14} />
              <span>Novo Template</span>
            </button>
          )}
        </div>

        <nav className={styles.sidebarNav} aria-label="Seções do CMS">
          {tabs.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                onClick={() => {
                  setActiveTab(tab.key);
                  setMobileMenuOpen(false);
                }}
              >
                <TabIcon size={16} className={styles.navIcon} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.userBlock}>
            <span className={styles.userName}>{user.name}</span>
            <span className={styles.userRole}>{user.role}</span>
          </div>
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={handleLogout}
            aria-label="Sair do painel"
            title="Sair"
          >
            <LogOutIcon size={16} />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className={styles.main}>
        <header className={styles.topBar}>
          <div className={styles.topBarTitleGroup}>
            <div className={styles.titleCountRow}>
              <h1 className={styles.pageTitle}>{currentTabMeta?.label}</h1>
              {isListTab && !loading && (
                <span className={styles.countChip}>{data.length}</span>
              )}
            </div>

            {selectedSite && activeTab !== 'manual' && (
              <div className={styles.unitChip}>
                <span
                  className={styles.unitChipDot}
                  style={{
                    backgroundColor: sanitizeHexColor(selectedSite.accentColor),
                  }}
                  aria-hidden="true"
                />
                <span className={styles.unitChipName}>{selectedSite.name}</span>
                <span className={styles.unitChipSlug}>/{selectedSite.slug}</span>
                {selectedSite.isDefault && (
                  <span className={styles.defaultTag}>PADRÃO</span>
                )}
                {selectedSite.isFixed && (
                  <span className={styles.defaultTag}>TEMPLATE FIXO</span>
                )}
              </div>
            )}
          </div>

          <div className={styles.topBarActions}>
            {user.role === 'SUPER_ADMIN' &&
              activeTab !== 'manual' &&
              selectedSite &&
              !selectedSite.isDefault &&
              !selectedSite.isFixed && (
              <button
                type="button"
                className={styles.dangerOutlineBtn}
                onClick={() => handleDeleteSite(selectedSite.id)}
              >
                <TrashIcon size={15} />
                <span>Excluir Unidade</span>
              </button>
            )}

            {canAddItem && (
              <button type="button" className="btn btn--accent" onClick={openCreateItem}>
                <PlusIcon size={16} />
                <span>Adicionar Novo</span>
              </button>
            )}
          </div>
        </header>

        <div className={`${styles.content} ${activeTab === 'manual' || activeTab === 'schedule' ? styles.contentFlow : ''}`}>
          {renderTable()}
        </div>
      </main>

      {/* Modal: Create New Site / Template */}
      {showSiteModal && (
        <div
          className={styles.modalOverlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSiteModal(false);
          }}
        >
          <div
            className={styles.modalCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-new-site-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="modal-new-site-title" className={styles.modalTitle}>
                Criar Novo Template
              </h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowSiteModal(false)}
                aria-label="Fechar"
              >
                <XIcon size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSite} className={styles.modalForm}>
              <div className={styles.twoColForm}>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-site-name">
                    Nome do Template / Unidade *
                  </label>
                  <input
                    id="new-site-name"
                    className="form-input"
                    required
                    value={siteForm.name}
                    onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })}
                    placeholder="Ex: Estúdio de Música"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-site-slug">
                    Slug / Rota URL
                  </label>
                  <input
                    id="new-site-slug"
                    className="form-input"
                    value={siteForm.slug}
                    onChange={(e) => setSiteForm({ ...siteForm, slug: e.target.value })}
                    placeholder="Ex: music (gerará /music)"
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="new-site-title">
                  Título do Hero *
                </label>
                <input
                  id="new-site-title"
                  className="form-input"
                  required
                  value={siteForm.title}
                  onChange={(e) => setSiteForm({ ...siteForm, title: e.target.value })}
                  placeholder="Ex: GRAVAÇÃO & PRODUÇÃO MUSICAL"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="new-site-subtitle">
                  Subtítulo
                </label>
                <input
                  id="new-site-subtitle"
                  className="form-input"
                  value={siteForm.subtitle}
                  onChange={(e) => setSiteForm({ ...siteForm, subtitle: e.target.value })}
                  placeholder="Equipamentos vintage e acústica de alta precisão."
                />
              </div>

              <div className={styles.twoColForm}>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-site-badge">
                    Etiqueta / Badge
                  </label>
                  <input
                    id="new-site-badge"
                    className="form-input"
                    value={siteForm.badge}
                    onChange={(e) => setSiteForm({ ...siteForm, badge: e.target.value })}
                    placeholder="Ex: ESTÚDIO DE SOM"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="new-site-order">
                    Ordem no Portal
                  </label>
                  <input
                    id="new-site-order"
                    className="form-input"
                    type="number"
                    value={siteForm.order}
                    onChange={(e) => setSiteForm({ ...siteForm, order: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="new-site-color">
                  Cor de Destaque (HEX)
                </label>
                <div className={styles.colorFieldRow}>
                  <input
                    type="color"
                    aria-label="Seletor visual de cor"
                    value={sanitizeHexColor(siteForm.accentColor)}
                    onChange={(e) =>
                      setSiteForm({ ...siteForm, accentColor: e.target.value })
                    }
                    className={styles.colorPicker}
                  />
                  <input
                    id="new-site-color"
                    className="form-input"
                    value={siteForm.accentColor}
                    onChange={(e) =>
                      setSiteForm({ ...siteForm, accentColor: e.target.value })
                    }
                    placeholder="#C41E3A"
                  />
                </div>
              </div>

              <div className={styles.modalChecks}>
                <label className={styles.toggleLabel} htmlFor="new-site-agenda">
                  <input
                    id="new-site-agenda"
                    type="checkbox"
                    checked={siteForm.hasAgenda}
                    onChange={(e) =>
                      setSiteForm({ ...siteForm, hasAgenda: e.target.checked })
                    }
                    className={styles.checkboxInput}
                  />
                  <span>Incluir Ferramenta de Agenda / Agendamentos</span>
                </label>
                <label className={styles.toggleLabel} htmlFor="new-site-wa">
                  <input
                    id="new-site-wa"
                    type="checkbox"
                    checked={siteForm.hasWhatsappCard}
                    onChange={(e) =>
                      setSiteForm({ ...siteForm, hasWhatsappCard: e.target.checked })
                    }
                    className={styles.checkboxInput}
                  />
                  <span>Incluir Card de Chamadas para WhatsApp</span>
                </label>
                <label className={styles.toggleLabel} htmlFor="new-site-music">
                  <input
                    id="new-site-music"
                    type="checkbox"
                    checked={siteForm.hasMusicPlayer}
                    onChange={(e) =>
                      setSiteForm({ ...siteForm, hasMusicPlayer: e.target.checked })
                    }
                    className={styles.checkboxInput}
                  />
                  <span>Incluir Seção de Links de Música</span>
                </label>
              </div>

              <div className={styles.modalSubBlock}>
                <div className={styles.modalSubHeader}>
                  <KeyIcon size={14} className={styles.modalSubIcon} />
                  <span>Usuário Administrador deste Template</span>
                </div>

                <label className={styles.toggleLabel} htmlFor="new-site-create-user">
                  <input
                    id="new-site-create-user"
                    type="checkbox"
                    checked={siteForm.createAdminUser}
                    onChange={(e) =>
                      setSiteForm({
                        ...siteForm,
                        createAdminUser: e.target.checked,
                      })
                    }
                    className={styles.checkboxInput}
                  />
                  <span>Criar usuário com email e senha neste processo</span>
                </label>

                {siteForm.createAdminUser && (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="new-site-admin-name">
                        Nome do Usuário *
                      </label>
                      <input
                        id="new-site-admin-name"
                        className="form-input"
                        required={siteForm.createAdminUser}
                        value={siteForm.adminName}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, adminName: e.target.value })
                        }
                        placeholder="Ex: Gestor Estúdio Som"
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-site-admin-email">
                        Email de Login *
                      </label>
                      <input
                        id="new-site-admin-email"
                        className="form-input"
                        type="email"
                        required={siteForm.createAdminUser}
                        value={siteForm.adminEmail}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, adminEmail: e.target.value })
                        }
                        placeholder="gestor@underground.com"
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-site-admin-pass">
                        Senha de Acesso *
                      </label>
                      <div className={styles.passwordFieldWrap}>
                        <input
                          id="new-site-admin-pass"
                          className={`form-input ${styles.passwordFieldInput}`}
                          type={showNewAdminPassword ? 'text' : 'password'}
                          required={siteForm.createAdminUser}
                          minLength={6}
                          value={siteForm.adminPassword}
                          onChange={(e) =>
                            setSiteForm({
                              ...siteForm,
                              adminPassword: e.target.value,
                            })
                          }
                          placeholder="Mínimo de 6 caracteres"
                        />
                        <button
                          type="button"
                          className={styles.passwordToggleBtn}
                          onClick={() => setShowNewAdminPassword((prev) => !prev)}
                          aria-label={
                            showNewAdminPassword ? 'Ocultar senha' : 'Mostrar senha'
                          }
                        >
                          {showNewAdminPassword ? (
                            <EyeOffIcon size={16} />
                          ) : (
                            <EyeIcon size={16} />
                          )}
                        </button>
                      </div>
                      <span className={styles.helperText}>
                        Este usuário entrará em /admin/login e poderá gerenciar todo o conteúdo, seções e identidade deste template.
                      </span>
                    </div>
                  </>
                )}
              </div>

              {error && (
                <p className={styles.modalError} role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="btn btn--accent"
                disabled={submitLoading}
              >
                {submitLoading ? 'Criando...' : 'Criar Template'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Items */}
      {showItemModal && (
        <div
          className={styles.modalOverlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowItemModal(false);
          }}
        >
          <div
            className={styles.modalCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-item-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="modal-item-title" className={styles.modalTitle}>
                {editingItem ? 'Editar Registro' : 'Novo Registro'}
              </h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowItemModal(false)}
                aria-label="Fechar"
              >
                <XIcon size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateOrUpdateItem} className={styles.modalForm}>
              {activeTab === 'products' && (
                <>
                  <div className={styles.productPreviewBox}>
                    <Product3DViewer
                      modelType={productForm.model3dType}
                      primaryColor={productForm.primaryColor}
                      secondaryColor={productForm.secondaryColor}
                      frontImageUrl={productPreviewFrontUrl}
                      backImageUrl={productPreviewBackUrl || undefined}
                      modelGlbUrl={
                        !selectedFilePreview &&
                        !selectedBackFilePreview &&
                        editingItem &&
                        'modelGlbUrl' in editingItem &&
                        editingItem.modelGlbUrl
                          ? getImageUrl(editingItem.modelGlbUrl)
                          : undefined
                      }
                      title={productForm.name || 'Nova Peça'}
                      accentColor={selectedSite?.accentColor || '#FF2E4C'}
                      lightingMood="studio"
                      showControls={false}
                      height={240}
                    />
                    <span className={styles.helperText}>
                      Prévia ao vivo — arraste para girar a peça com suas fotos e cores.
                    </span>
                  </div>

                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-name">
                        Nome da Peça *
                      </label>
                      <input
                        id="prod-name"
                        className="form-input"
                        required
                        value={productForm.name}
                        onChange={(e) =>
                          setProductForm({ ...productForm, name: e.target.value })
                        }
                        placeholder="Ex: Hoodie Heavy Underground"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-model">
                        Modelagem da Peça *
                      </label>
                      <select
                        id="prod-model"
                        className="form-input"
                        value={productForm.model3dType}
                        onChange={(e) =>
                          setProductForm({ ...productForm, model3dType: e.target.value })
                        }
                      >
                        <option value="tshirt">Camiseta Oversized</option>
                        <option value="hoodie">Moletom Hoodie</option>
                        <option value="jacket">Jaqueta Street</option>
                        <option value="cap">Boné Snapback</option>
                        <option value="pants">Calça Cargo</option>
                        <option value="skate">Shape de Skate</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="prod-desc">
                      Descrição da Peça
                    </label>
                    <textarea
                      id="prod-desc"
                      className="form-input form-textarea"
                      value={productForm.description}
                      onChange={(e) =>
                        setProductForm({ ...productForm, description: e.target.value })
                      }
                      placeholder="Tecido, gramatura, modelagem e detalhes do drop..."
                    />
                  </div>

                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-price">
                        Preço (R$) *
                      </label>
                      <input
                        id="prod-price"
                        className="form-input"
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={productForm.price}
                        onChange={(e) =>
                          setProductForm({ ...productForm, price: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-cat">
                        Categoria
                      </label>
                      <select
                        id="prod-cat"
                        className="form-input"
                        value={productForm.category}
                        onChange={(e) =>
                          setProductForm({ ...productForm, category: e.target.value })
                        }
                      >
                        <option value="camiseta">Camisetas</option>
                        <option value="moletom">Moletons</option>
                        <option value="jaqueta">Jaquetas</option>
                        <option value="bone">Bonés</option>
                        <option value="calca">Calças</option>
                        <option value="acessorio">Shapes & Extras</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="prod-payment-note">
                      Frase ao lado do preço
                    </label>
                    <input
                      id="prod-payment-note"
                      className="form-input"
                      maxLength={120}
                      value={productForm.paymentNote}
                      onChange={(e) =>
                        setProductForm({ ...productForm, paymentNote: e.target.value })
                      }
                      placeholder="Vazio: nenhuma frase aparece"
                      aria-describedby="prod-payment-note-hint"
                    />
                    <span id="prod-payment-note-hint" className={styles.helperText}>
                      Parcelamento, desconto no PIX... Deixe vazio para não mostrar nada.
                    </span>
                  </div>

                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-sizes">
                        Tamanhos (separados por vírgula)
                      </label>
                      <input
                        id="prod-sizes"
                        className="form-input"
                        value={productForm.sizes}
                        onChange={(e) =>
                          setProductForm({ ...productForm, sizes: e.target.value })
                        }
                        placeholder="P, M, G, GG"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-badge">
                        Etiqueta / Drop Badge
                      </label>
                      <input
                        id="prod-badge"
                        className="form-input"
                        value={productForm.badge}
                        onChange={(e) =>
                          setProductForm({ ...productForm, badge: e.target.value })
                        }
                        placeholder="Ex: DROP 01 / LIMITED"
                      />
                    </div>
                  </div>

                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-color-1">
                        Cor Base da Peça
                      </label>
                      <div className={styles.colorFieldRow}>
                        <input
                          type="color"
                          className={styles.colorPicker}
                          value={sanitizeHexColor(productForm.primaryColor)}
                          onChange={(e) =>
                            setProductForm({ ...productForm, primaryColor: e.target.value })
                          }
                        />
                        <input
                          id="prod-color-1"
                          className="form-input"
                          value={productForm.primaryColor}
                          onChange={(e) =>
                            setProductForm({ ...productForm, primaryColor: e.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-color-2">
                        Cor Secundária / Gola / Detalhe
                      </label>
                      <div className={styles.colorFieldRow}>
                        <input
                          type="color"
                          className={styles.colorPicker}
                          value={sanitizeHexColor(productForm.secondaryColor)}
                          onChange={(e) =>
                            setProductForm({ ...productForm, secondaryColor: e.target.value })
                          }
                        />
                        <input
                          id="prod-color-2"
                          className="form-input"
                          value={productForm.secondaryColor}
                          onChange={(e) =>
                            setProductForm({ ...productForm, secondaryColor: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-front-file">
                        Foto da Peça — Frente *
                      </label>
                      <input
                        id="prod-front-file"
                        className="form-input"
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          handleProductPhotoSelect('front', e.target.files?.[0] ?? null)
                        }
                      />
                      {selectedFile && (
                        <span className={styles.fileHint}>{selectedFile.name}</span>
                      )}
                      <PhotoCheckNote check={photoChecks.front} />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="prod-back-file">
                        Foto da Peça — Costas
                      </label>
                      <input
                        id="prod-back-file"
                        className="form-input"
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          handleProductPhotoSelect('back', e.target.files?.[0] ?? null)
                        }
                      />
                      {selectedBackFile && (
                        <span className={styles.fileHint}>{selectedBackFile.name}</span>
                      )}
                      <PhotoCheckNote check={photoChecks.back} />
                    </div>
                  </div>
                  <span className={styles.helperText}>
                    Fotografe a peça sozinha, aberta e esticada sobre um fundo liso, ou no cabide, com as
                    mangas afastadas do corpo. Fotos com alguém vestindo a peça não viram 3D.
                  </span>

                  <div className={styles.modalChecks}>
                    <label className={styles.toggleLabel}>
                      <input
                        type="checkbox"
                        className={styles.checkboxInput}
                        checked={productForm.inStock}
                        onChange={(e) =>
                          setProductForm({ ...productForm, inStock: e.target.checked })
                        }
                      />
                      <span>Peça disponível em estoque</span>
                    </label>
                    <label className={styles.toggleLabel}>
                      <input
                        type="checkbox"
                        className={styles.checkboxInput}
                        checked={productForm.featured}
                        onChange={(e) =>
                          setProductForm({ ...productForm, featured: e.target.checked })
                        }
                      />
                      <span>Destacar na Vitrine Principal</span>
                    </label>
                  </div>
                </>
              )}

              {activeTab === 'services' && (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="svc-name">
                      Nome *
                    </label>
                    <input
                      id="svc-name"
                      className="form-input"
                      required
                      value={serviceForm.name}
                      onChange={(e) =>
                        setServiceForm({ ...serviceForm, name: e.target.value })
                      }
                      placeholder="Ex: Blackwork Tattoo / Corte"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="svc-desc">
                      Descrição
                    </label>
                    <textarea
                      id="svc-desc"
                      className="form-input form-textarea"
                      value={serviceForm.description}
                      onChange={(e) =>
                        setServiceForm({ ...serviceForm, description: e.target.value })
                      }
                      placeholder="Detalhes do serviço ou produto..."
                    />
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="svc-order">
                        Ordem
                      </label>
                      <input
                        id="svc-order"
                        className="form-input"
                        type="number"
                        value={serviceForm.order}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, order: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="svc-file">
                        Imagem (opcional)
                      </label>
                      <input
                        id="svc-file"
                        className="form-input"
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setSelectedFile(e.target.files ? e.target.files[0] : null)
                        }
                      />
                      {selectedFile && (
                        <span className={styles.fileHint}>{selectedFile.name}</span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'professionals' && (
                <>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pro-name">
                        Nome *
                      </label>
                      <input
                        id="pro-name"
                        className="form-input"
                        required
                        value={proForm.name}
                        onChange={(e) => setProForm({ ...proForm, name: e.target.value })}
                        placeholder="Ex: Marcos Silva"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pro-spec">
                        Especialidade
                      </label>
                      <input
                        id="pro-spec"
                        className="form-input"
                        value={proForm.specialty}
                        onChange={(e) =>
                          setProForm({ ...proForm, specialty: e.target.value })
                        }
                        placeholder="Ex: Blackwork / Degradê"
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="pro-bio">
                      Biografia
                    </label>
                    <textarea
                      id="pro-bio"
                      className="form-input form-textarea"
                      value={proForm.bio}
                      onChange={(e) => setProForm({ ...proForm, bio: e.target.value })}
                      placeholder="Experiência e foco de atendimento..."
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="pro-file">
                      Foto (opcional)
                    </label>
                    <input
                      id="pro-file"
                      className="form-input"
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        setSelectedFile(e.target.files ? e.target.files[0] : null)
                      }
                    />
                    {selectedFile && (
                      <span className={styles.fileHint}>{selectedFile.name}</span>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'music' && (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="music-title">
                      Título da Música ou Playlist *
                    </label>
                    <input
                      id="music-title"
                      className="form-input"
                      required
                      value={musicLinkForm.title}
                      onChange={(e) =>
                        setMusicLinkForm({ ...musicLinkForm, title: e.target.value })
                      }
                      placeholder="Ex: Playlist Tattoo Vibes"
                    />
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="music-artist">
                        Artista / Curadoria
                      </label>
                      <input
                        id="music-artist"
                        className="form-input"
                        value={musicLinkForm.artist}
                        onChange={(e) =>
                          setMusicLinkForm({ ...musicLinkForm, artist: e.target.value })
                        }
                        placeholder="Ex: Curadoria Estúdio"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="music-type">
                        Plataforma
                      </label>
                      <select
                        id="music-type"
                        className="form-input"
                        value={musicLinkForm.type}
                        onChange={(e) =>
                          setMusicLinkForm({ ...musicLinkForm, type: e.target.value })
                        }
                      >
                        <option value="spotify">Spotify Link</option>
                        <option value="soundcloud">SoundCloud Link</option>
                        <option value="youtube">YouTube Link</option>
                        <option value="audio">Áudio Direto / MP3</option>
                      </select>
                    </div>
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="music-url">
                        URL do Link *
                      </label>
                      <input
                        id="music-url"
                        className="form-input"
                        required
                        value={musicLinkForm.url}
                        onChange={(e) =>
                          setMusicLinkForm({ ...musicLinkForm, url: e.target.value })
                        }
                        placeholder="https://open.spotify.com/..."
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="music-order">
                        Ordem
                      </label>
                      <input
                        id="music-order"
                        className="form-input"
                        type="number"
                        value={musicLinkForm.order}
                        onChange={(e) =>
                          setMusicLinkForm({ ...musicLinkForm, order: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'events' && (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ev-title">
                      Título *
                    </label>
                    <input
                      id="ev-title"
                      className="form-input"
                      required
                      value={eventForm.title}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, title: e.target.value })
                      }
                      placeholder="Ex: Flash Day 027"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ev-desc">
                      Descrição
                    </label>
                    <textarea
                      id="ev-desc"
                      className="form-input form-textarea"
                      value={eventForm.description}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, description: e.target.value })
                      }
                    />
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="ev-date">
                        Data *
                      </label>
                      <input
                        id="ev-date"
                        className="form-input"
                        type="date"
                        required
                        value={eventForm.date}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, date: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="ev-loc">
                        Local
                      </label>
                      <input
                        id="ev-loc"
                        className="form-input"
                        value={eventForm.location}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, location: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ev-file">
                      Imagem (opcional)
                    </label>
                    <input
                      id="ev-file"
                      className="form-input"
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        setSelectedFile(e.target.files ? e.target.files[0] : null)
                      }
                    />
                    {selectedFile && (
                      <span className={styles.fileHint}>{selectedFile.name}</span>
                    )}
                  </div>
                </>
              )}

              {activeTab === 'hero' && (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="hero-file">
                      Imagem de Fundo {!editingItem ? '*' : '(opcional)'}
                    </label>
                    <input
                      id="hero-file"
                      className="form-input"
                      type="file"
                      accept="image/*"
                      required={!editingItem}
                      onChange={(e) =>
                        setSelectedFile(e.target.files ? e.target.files[0] : null)
                      }
                    />
                    {selectedFile && (
                      <span className={styles.fileHint}>{selectedFile.name}</span>
                    )}
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="hero-alt">
                        Texto Alternativo (Alt)
                      </label>
                      <input
                        id="hero-alt"
                        className="form-input"
                        value={heroForm.altText}
                        onChange={(e) =>
                          setHeroForm({ ...heroForm, altText: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="hero-order">
                        Ordem
                      </label>
                      <input
                        id="hero-order"
                        className="form-input"
                        type="number"
                        value={heroForm.order}
                        onChange={(e) =>
                          setHeroForm({ ...heroForm, order: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'radio' && (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="radio-source-type">
                      Tipo de Faixa
                    </label>
                    <select
                      id="radio-source-type"
                      className="form-input"
                      value={radioForm.sourceType}
                      onChange={(e) => {
                        setSelectedFile(null);
                        setRadioForm({
                          ...radioForm,
                          sourceType: e.target.value as RadioSourceType,
                        });
                      }}
                    >
                      {(!editingItem ||
                        detectTrackSourceType(editingItem as RadioTrack) === 'audio') && (
                        <option value="audio">Arquivo MP3 / Áudio</option>
                      )}
                      <option value="youtube">Link do YouTube (Vídeo ou Playlist)</option>
                      <option value="spotify">Link do Spotify (Música, Álbum ou Playlist)</option>
                    </select>
                  </div>

                  {radioForm.sourceType === 'audio' ? (
                    !editingItem && (
                      <div className="form-group">
                        <label className="form-label" htmlFor="radio-file">
                          Arquivo de Áudio (MP3) *
                        </label>
                        <input
                          id="radio-file"
                          className="form-input"
                          type="file"
                          accept="audio/*"
                          required
                          onChange={(e) =>
                            setSelectedFile(e.target.files ? e.target.files[0] : null)
                          }
                        />
                        {selectedFile && (
                          <span className={styles.fileHint}>{selectedFile.name}</span>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="form-group">
                      <label className="form-label" htmlFor="radio-url">
                        {radioForm.sourceType === 'youtube'
                          ? 'Link do YouTube *'
                          : 'Link do Spotify *'}
                      </label>
                      <input
                        id="radio-url"
                        className="form-input"
                        type="url"
                        required
                        value={radioForm.url}
                        onChange={(e) =>
                          setRadioForm({ ...radioForm, url: e.target.value })
                        }
                        placeholder={
                          radioForm.sourceType === 'youtube'
                            ? 'https://www.youtube.com/watch?v=... ou playlist?list=...'
                            : 'https://open.spotify.com/track/... ou playlist/...'
                        }
                      />
                      <span className={styles.sourceHint}>
                        {radioForm.sourceType === 'youtube'
                          ? 'Reproduz o áudio no player global da rádio (vídeos com bloqueio de incorporação no YouTube não podem tocar em sites externos).'
                          : 'Reproduz no console da rádio. Usuários logados no Spotify ouvem a faixa completa; visitantes ouvem prévia de 30s.'}
                      </span>
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label" htmlFor="radio-title">
                      Título da Faixa *
                    </label>
                    <input
                      id="radio-title"
                      className="form-input"
                      required
                      value={radioForm.title}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, title: e.target.value })
                      }
                      placeholder="Ex: Sessão Dark Hip-Hop"
                    />
                  </div>
                  <div className={styles.twoColForm}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="radio-artist">
                        Artista
                      </label>
                      <input
                        id="radio-artist"
                        className="form-input"
                        value={radioForm.artist}
                        onChange={(e) =>
                          setRadioForm({ ...radioForm, artist: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="radio-order">
                        Ordem
                      </label>
                      <input
                        id="radio-order"
                        className="form-input"
                        type="number"
                        value={radioForm.order}
                        onChange={(e) =>
                          setRadioForm({ ...radioForm, order: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {error && (
                <p className={styles.modalError} role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="btn btn--accent"
                disabled={submitLoading}
              >
                {submitLoading
                  ? 'Salvando...'
                  : editingItem
                    ? 'Salvar Alterações'
                    : 'Cadastrar'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Template User */}
      {showUserModal && (
        <div
          className={styles.modalOverlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowUserModal(false);
          }}
        >
          <div
            className={styles.modalCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-user-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="modal-user-title" className={styles.modalTitle}>
                {editingUser
                  ? user.role === 'SUPER_ADMIN'
                    ? 'Editar Usuário do Template'
                    : 'Editar Minha Conta'
                  : 'Novo Usuário do Template'}
              </h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowUserModal(false)}
                aria-label="Fechar"
              >
                <XIcon size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className={styles.modalForm}>
              <div className="form-group">
                <label className="form-label" htmlFor="tpl-user-name">
                  Nome Completo *
                </label>
                <input
                  id="tpl-user-name"
                  className="form-input"
                  required
                  value={userForm.name}
                  onChange={(e) =>
                    setUserForm({ ...userForm, name: e.target.value })
                  }
                  placeholder="Ex: Gestor da Unidade"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="tpl-user-email">
                  Email de Login {user.role === 'SUPER_ADMIN' ? '*' : ''}
                </label>
                <input
                  id="tpl-user-email"
                  className="form-input"
                  type="email"
                  required={user.role === 'SUPER_ADMIN'}
                  disabled={user.role !== 'SUPER_ADMIN'}
                  value={userForm.email}
                  onChange={(e) =>
                    setUserForm({ ...userForm, email: e.target.value })
                  }
                  placeholder="usuario@underground.com"
                />
                {user.role !== 'SUPER_ADMIN' && (
                  <span className={styles.helperText}>
                    Apenas o super administrador pode alterar o email de login.
                  </span>
                )}
              </div>

              {editingUser && user.role !== 'SUPER_ADMIN' && (
                <div className="form-group">
                  <label className="form-label" htmlFor="tpl-user-current-pass">
                    Senha Atual (obrigatória apenas ao alterar senha)
                  </label>
                  <input
                    id="tpl-user-current-pass"
                    className="form-input"
                    type="password"
                    autoComplete="current-password"
                    value={userForm.currentPassword}
                    onChange={(e) =>
                      setUserForm({
                        ...userForm,
                        currentPassword: e.target.value,
                      })
                    }
                    placeholder="Informe sua senha atual"
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label" htmlFor="tpl-user-pass">
                  {editingUser
                    ? 'Nova Senha (opcional)'
                    : 'Senha Inicial *'}
                </label>
                <div className={styles.passwordFieldWrap}>
                  <input
                    id="tpl-user-pass"
                    className={`form-input ${styles.passwordFieldInput}`}
                    type={showModalUserPassword ? 'text' : 'password'}
                    required={!editingUser}
                    minLength={editingUser ? undefined : 6}
                    value={userForm.password}
                    onChange={(e) =>
                      setUserForm({ ...userForm, password: e.target.value })
                    }
                    placeholder={
                      editingUser
                        ? 'Deixe em branco para manter a senha atual'
                        : 'Mínimo de 6 caracteres'
                    }
                  />
                  <button
                    type="button"
                    className={styles.passwordToggleBtn}
                    onClick={() => setShowModalUserPassword((prev) => !prev)}
                    aria-label={
                      showModalUserPassword ? 'Ocultar senha' : 'Mostrar senha'
                    }
                  >
                    {showModalUserPassword ? (
                      <EyeOffIcon size={16} />
                    ) : (
                      <EyeIcon size={16} />
                    )}
                  </button>
                </div>
              </div>

              {userModalError && (
                <p className={styles.modalError} role="alert">
                  {userModalError}
                </p>
              )}

              <button
                type="submit"
                className="btn btn--accent"
                disabled={userSubmitLoading}
              >
                {userSubmitLoading
                  ? 'Salvando...'
                  : editingUser
                    ? 'Salvar Usuário'
                    : 'Criar Usuário'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`${styles.toast} ${
            toast.type === 'error' ? styles.toastError : styles.toastSuccess
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircleIcon size={16} />
          ) : (
            <CheckIcon size={16} />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
