'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import api, { getImageUrl } from '@/lib/api';
import { getSiteThemeVars, getVisibleAccent } from '@/lib/theme';
import { OrderDetails, orderMessage, whatsappDigits } from '@/lib/storeOrder';
import { loadBag, saveBag } from '@/lib/bagStorage';
import { useModalDialog, usePresence } from '@/lib/useModalDialog';
import {
  ContactInfo,
  Event as EventType,
  HeroImage,
  Product,
  Site,
  SiteMusicLink,
} from '@/types';
import { Product3DViewer } from '@/components/store/Product3DViewer';
import { BagButton, BagDrawer, BagItem } from '@/components/store/BagDrawer';
import { TryOnStudio } from '@/components/store/TryOnStudio';
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CameraIcon,
  Cube3DIcon,
  MapPinIcon,
  MessageCircleIcon,
  MusicIcon,
  PauseIcon,
  PlayIcon,
  ShoppingBagIcon,
  SparklesIcon,
  XIcon,
} from '@/components/shared/Icons';
import styles from './page.module.css';

gsap.registerPlugin(ScrollTrigger);

const MODEL_LABELS: Record<string, string> = {
  tshirt: 'Camiseta Oversized',
  hoodie: 'Moletom Hoodie',
  jacket: 'Jaqueta Street',
  cap: 'Boné Snapback',
  pants: 'Calça Cargo',
  skate: 'Shape Deck',
};

const CATEGORY_LABELS: Record<string, string> = {
  all: 'Tudo do Drop',
  camiseta: 'Camisetas',
  moletom: 'Moletons',
  jaqueta: 'Jaquetas',
  bone: 'Bonés',
  calca: 'Calças',
  acessorio: 'Shapes & Extras',
};

const DEMO_FALLBACK_PRODUCT: Product = {
  id: 'demo-udg-027',
  name: 'UDG 027 Heavyweight Boxy Tee',
  description:
    'Prévia do mostruário da loja. Cadastre suas peças reais no Painel Admin para exibir fotos, valores e estoque oficiais.',
  price: 189.9,
  category: 'camiseta',
  sizes: 'P, M, G, GG',
  badge: 'DESTAQUE',
  paymentNote: 'ou até 3x sem juros no PIX / WhatsApp',
  model3dType: 'tshirt',
  primaryColor: '#151414',
  secondaryColor: '#FF2E4C',
  imageUrl: '',
  backImageUrl: null,
  inStock: true,
  featured: true,
  active: true,
  order: 0,
  siteId: 'store',
};

function formatPrice(value: number): string {
  return `R$ ${Number(value || 0).toFixed(2).replace('.', ',')}`;
}

export default function UndergroundStorePage() {
  const [siteData, setSiteData] = useState<Site | null>(null);
  const [allSites, setAllSites] = useState<Site[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [heroImages, setHeroImages] = useState<HeroImage[]>([]);
  const [events, setEvents] = useState<EventType[]>([]);
  const [musicLinks, setMusicLinks] = useState<SiteMusicLink[]>([]);
  const [contact, setContact] = useState<ContactInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [activeProductId, setActiveProductId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [marqueePaused, setMarqueePaused] = useState(false);

  // Virtual Try-On, Fullscreen 3D Inspect & Bag states
  const [tryOnOpen, setTryOnOpen] = useState(false);
  const [tryOnProduct, setTryOnProduct] = useState<Product | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectProduct, setInspectProduct] = useState<Product | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [bagRestored, setBagRestored] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const cursorLabelRef = useRef<HTMLSpanElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const showroomRef = useRef<HTMLDivElement | null>(null);
  const [showroomNear, setShowroomNear] = useState(false);

  const closeInspect = useCallback(() => setInspectOpen(false), []);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeTryOn = useCallback(() => setTryOnOpen(false), []);
  const inspectMounted = usePresence(inspectOpen, 200);
  const inspectRef = useModalDialog<HTMLDivElement>(inspectOpen, closeInspect);
  const modalOpen = inspectOpen || bagOpen || tryOnOpen;

  useEffect(() => {
    let active = true;
    const loadStore = async () => {
      setLoading(true);
      try {
        const [site, sitesList, prodList, heroes, evList, musicList, contactData] =
          await Promise.all([
            api.getSiteBySlug('store').catch(() => null),
            api.getSites().catch(() => []),
            api.getProducts('store').catch(() => []),
            api.getHeroImages('store').catch(() => []),
            api.getEvents('store').catch(() => []),
            api.getMusicLinks('store').catch(() => []),
            api.getContact('store').catch(() => null),
          ]);

        if (!active) return;
        setSiteData(site);
        setAllSites(sitesList);
        setProducts(prodList);
        setHeroImages(heroes);
        setEvents(evList);
        setMusicLinks(musicList);
        setContact(contactData);
        if (prodList.length > 0) {
          setActiveProductId(prodList[0].id);
          setBag(loadBag(prodList));
          setBagRestored(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadStore();
    return () => {
      active = false;
    };
  }, []);

  // Never before restoring: if the catalog fails to load, the saved bag must survive
  useEffect(() => {
    if (bagRestored) saveBag(bag);
  }, [bag, bagRestored]);

  useEffect(() => {
    if (modalOpen) lenisRef.current?.stop();
    else lenisRef.current?.start();
  }, [modalOpen]);

  // The second 3D stage only spends a WebGL context once the visitor gets close to it
  useEffect(() => {
    const box = showroomRef.current;
    if (loading || !box) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setShowroomNear(true);
        io.disconnect();
      },
      { rootMargin: '200px 0px' }
    );
    io.observe(box);
    return () => io.disconnect();
  }, [loading]);

  const hasRealProducts = products.length > 0;
  const displayProducts = useMemo(
    () => (hasRealProducts ? products : [DEMO_FALLBACK_PRODUCT]),
    [hasRealProducts, products]
  );

  const activeProduct = useMemo(() => {
    return (
      displayProducts.find((p) => p.id === activeProductId) || displayProducts[0]
    );
  }, [displayProducts, activeProductId]);

  const availableSizes = useMemo(() => {
    const raw = activeProduct?.sizes || 'P, M, G, GG';
    const parsed = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : ['Único'];
  }, [activeProduct?.sizes]);

  const effectiveSize = availableSizes.includes(selectedSize)
    ? selectedSize
    : availableSizes[0];

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'all') return displayProducts;
    return displayProducts.filter(
      (p) => p.category.toLowerCase() === selectedCategory.toLowerCase()
    );
  }, [displayProducts, selectedCategory]);

  const categoriesPresent = useMemo(() => {
    const cats = new Set<string>(['all']);
    for (const p of displayProducts) {
      if (p.category) cats.add(p.category.toLowerCase());
    }
    return Array.from(cats);
  }, [displayProducts]);

  // Lenis + GSAP ScrollTrigger Choreography
  useEffect(() => {
    if (loading || !rootRef.current) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

    let lenis: Lenis | null = null;
    let tickerFn: ((time: number) => void) | null = null;

    if (!reduceMotion) {
      lenis = new Lenis({
        lerp: 0.085,
        smoothWheel: true,
        wheelMultiplier: 0.95,
        anchors: true,
      });
      lenisRef.current = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      tickerFn = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      if (reduceMotion) {
        gsap.set('[data-motion-line], [data-reveal], [data-reveal-item]', {
          autoAlpha: 1,
          clearProps: 'transform,filter',
        });
        return;
      }

      // 1. Top Scroll Progress Bar
      if (progressBarRef.current) {
        gsap.fromTo(
          progressBarRef.current,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: rootRef.current,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.2,
            },
          }
        );
      }

      // 2. Hero Staggered Kinetic Lines & Stage Entrance
      gsap.fromTo(
        '[data-hero-line]',
        { yPercent: 115, autoAlpha: 0, skewY: 2.5 },
        {
          yPercent: 0,
          autoAlpha: 1,
          skewY: 0,
          duration: 0.95,
          ease: 'power4.out',
          stagger: 0.1,
          delay: 0.08,
        }
      );

      gsap.fromTo(
        '[data-hero-fade]',
        { y: 26, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.85,
          ease: 'power3.out',
          stagger: 0.09,
          delay: 0.28,
        }
      );

      // 3. Scroll-Revealed Sections
      gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 40, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.88,
            ease: 'power4.out',
            scrollTrigger: {
              trigger: el,
              start: 'top 84%',
              once: true,
            },
          }
        );
      });

      // 4. Staggered Catalog & Manifesto Cards
      gsap.utils.toArray<HTMLElement>('[data-reveal-group]').forEach((group) => {
        const items = group.querySelectorAll('[data-reveal-item]');
        if (!items.length) return;
        gsap.fromTo(
          items,
          { y: 46, autoAlpha: 0, scale: 0.96 },
          {
            y: 0,
            autoAlpha: 1,
            scale: 1,
            duration: 0.8,
            ease: 'power4.out',
            stagger: 0.08,
            scrollTrigger: {
              trigger: group,
              start: 'top 82%',
              once: true,
            },
          }
        );
      });

      // 5. Scrubbed Horizontal Street Manifesto Strips
      gsap.utils.toArray<HTMLElement>('[data-scrub-x]').forEach((el) => {
        const distance = Number(el.dataset.scrubX || -140);
        gsap.to(el, {
          x: distance,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 1.1,
          },
        });
      });

      // 6. Parallax Layers
      gsap.utils.toArray<HTMLElement>('[data-parallax-speed]').forEach((layer) => {
        const speed = Number(layer.dataset.parallaxSpeed || 0.16);
        gsap.to(layer, {
          y: () => window.innerHeight * speed * -1,
          ease: 'none',
          scrollTrigger: {
            trigger: layer.parentElement || layer,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 1.2,
          },
        });
      });

      // 7. Magnetic Buttons & Custom Cursor (desktop pointer only)
      if (!isCoarsePointer) {
        gsap.utils.toArray<HTMLElement>('[data-magnetic]').forEach((btn) => {
          const strength = Number(btn.dataset.magnetic || 0.22);
          const xTo = gsap.quickTo(btn, 'x', { duration: 0.45, ease: 'power3.out' });
          const yTo = gsap.quickTo(btn, 'y', { duration: 0.45, ease: 'power3.out' });

          const onMove = (e: PointerEvent) => {
            const rect = btn.getBoundingClientRect();
            const x = (e.clientX - rect.left - rect.width / 2) * strength;
            const y = (e.clientY - rect.top - rect.height / 2) * strength;
            xTo(x);
            yTo(y);
          };
          const onLeave = () => {
            xTo(0);
            yTo(0);
          };

          btn.addEventListener('pointermove', onMove);
          btn.addEventListener('pointerleave', onLeave);
        });

        const cursor = cursorRef.current;
        const label = cursorLabelRef.current;
        if (cursor) {
          const cxTo = gsap.quickTo(cursor, 'x', { duration: 0.28, ease: 'power3.out' });
          const cyTo = gsap.quickTo(cursor, 'y', { duration: 0.28, ease: 'power3.out' });

          const onDocMove = (e: PointerEvent) => {
            cxTo(e.clientX);
            cyTo(e.clientY);
            // Delegated, so it also covers cards and stages that mount later. The tag steps aside
            // over the controls inside a tagged area, which already say what they do.
            const el = e.target instanceof Element ? e.target : null;
            const target = el?.closest<HTMLElement>('[data-cursor-tag]');
            const control = el?.closest('button, a, input');
            const active = !!target && (!control || control.contains(target));
            if (active && label) label.textContent = target.dataset.cursorTag || '';
            cursor.classList.toggle(styles.cursorActive, active);
          };
          window.addEventListener('pointermove', onDocMove);

          return () => {
            window.removeEventListener('pointermove', onDocMove);
          };
        }
      }
    }, rootRef);

    ScrollTrigger.refresh();

    return () => {
      ctx.revert();
      if (tickerFn) gsap.ticker.remove(tickerFn);
      gsap.ticker.lagSmoothing(500, 33);
      lenis?.destroy();
      lenisRef.current = null;
    };
  }, [loading]);

  useEffect(() => {
    if (loading) return;
    ScrollTrigger.refresh();
  }, [loading, selectedCategory, displayProducts.length]);

  const handleOpenTryOn = (product: Product) => {
    setTryOnProduct(product);
    setTryOnOpen(true);
  };

  const handleInspect3D = (product: Product) => {
    setActiveProductId(product.id);
    const el = document.getElementById('mostruario');
    if (!el) return;
    if (lenisRef.current) lenisRef.current.scrollTo(el);
    else el.scrollIntoView({ block: 'start' });
  };

  const handleExpand = (product: Product) => {
    setInspectProduct(product);
    setInspectOpen(true);
  };

  const handleAddToBag = (product: Product, size: string) => {
    setBag((prev) => {
      const idx = prev.findIndex(
        (item) => item.product.id === product.id && item.size === size
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { id: `${product.id}-${size}-${Date.now()}`, product, size, quantity: 1 }];
    });
    setBagOpen(true);
  };

  const handleBrowseFromBag = () => {
    setBagOpen(false);
    // The dialog gives scroll and focus back first
    requestAnimationFrame(() => {
      const el = document.getElementById('catalogo');
      if (!el) return;
      if (lenisRef.current) lenisRef.current.scrollTo(el, { force: true });
      else el.scrollIntoView({ block: 'start' });
    });
  };

  const orderPhone = whatsappDigits(contact?.whatsapp) || whatsappDigits(contact?.phone);

  const handleCheckoutWhatsApp = (details: OrderDetails) => {
    if (!orderPhone) return;
    const text = orderMessage({ bag, details, storeAddress: contact?.address, formatPrice });
    window.open(
      `https://wa.me/${orderPhone}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const accentHex = getVisibleAccent(siteData?.accentColor || '#FF2E4C');
  const themeVars = getSiteThemeVars(accentHex);

  const storeNavSections = [
    { href: '#drop', label: 'Drop 027' },
    { href: '#mostruario', label: 'Mostruário' },
    { href: '#catalogo', label: 'Peças' },
    { href: '#provador', label: 'Provador' },
    { href: '#contato', label: 'Contato' },
  ];

  const heroTitle = siteData?.title || 'STREETWEAR // DROP 027';
  const heroWords = heroTitle.split(/\s+/);

  return (
    <div ref={rootRef} className={styles.page} style={themeVars}>
      {/* Custom Desktop Street Cursor */}
      <div ref={cursorRef} className={styles.streetCursor} aria-hidden="true">
        <span ref={cursorLabelRef} className={styles.streetCursorLabel} />
      </div>

      {/* Scroll Progress Rail */}
      <div className={styles.progressTrack} aria-hidden="true">
        <div ref={progressBarRef} className={styles.progressFill} />
      </div>

      <Header
        variant="store"
        currentSite={siteData}
        sites={allSites}
        sections={storeNavSections}
      />

      <BagButton bag={bag} onOpen={() => setBagOpen(true)} />

      <main className={styles.main}>
        {/* ============================================================
            1. KINETIC STREETWEAR HERO + LIVE 3D FLAGSHIP
           ============================================================ */}
        <section id="drop" className={styles.hero}>
          <div className={styles.heroConcreteGrid} data-parallax-speed="0.14" aria-hidden="true" />
          <div className={styles.heroGlowOrb} data-parallax-speed="0.22" aria-hidden="true" />
          <div className={styles.hazardTapeTop} aria-hidden="true">
            <span>UNDERGROUND 027 // LOJA OFICIAL STREETWEAR</span>
          </div>

          <div className={styles.container}>
            <div className={styles.heroGrid}>
              <div className={styles.heroCopy}>
                <div className={styles.heroMetaRow} data-hero-fade>
                  <span className={styles.stencilBadge}>
                    {siteData?.badge || 'DROP 027 // LOJA OFICIAL'}
                  </span>
                  <span className={styles.telemetryTag}>PROVADOR NA SUA FOTO</span>
                </div>

                <h1 className={styles.heroTitle}>
                  {heroWords.map((word, idx) => (
                    <span key={`${word}-${idx}`} className={styles.heroLineMask}>
                      <span className={styles.heroLineInner} data-hero-line>
                        {word}
                      </span>
                    </span>
                  ))}
                </h1>

                <p className={styles.heroSubtitle} data-hero-fade>
                  {siteData?.subtitle ||
                    'Modelagem pesada de rua e estética autoral. Gire cada peça para ver frente e costas e tire uma foto para provar direto em você.'}
                </p>

                <div className={styles.heroCtas} data-hero-fade>
                  <a
                    href="#catalogo"
                    className={styles.primaryStreetBtn}
                    data-magnetic="0.24"
                    data-cursor-tag="VER DROP"
                  >
                    <span>Explorar Peças</span>
                    <ArrowRightIcon size={17} />
                  </a>

                  <button
                    type="button"
                    className={styles.tryOnHeroBtn}
                    disabled={loading}
                    onClick={() => handleOpenTryOn(activeProduct)}
                    data-magnetic="0.24"
                    data-cursor-tag="PROVAR"
                  >
                    <CameraIcon size={17} />
                    <span>Provar na Minha Foto</span>
                  </button>
                </div>

                <div className={styles.heroStats} data-hero-fade>
                  <div className={styles.statBox}>
                    <span className={styles.statNum}>360°</span>
                    <span className={styles.statLabel}>Frente & Costas</span>
                  </div>
                  <div className={styles.statBox}>
                    <span className={styles.statNum}>FOTO</span>
                    <span className={styles.statLabel}>Prove em Você</span>
                  </div>
                  <div className={styles.statBox}>
                    <span className={styles.statNum}>{loading ? '–' : displayProducts.length}</span>
                    <span className={styles.statLabel}>
                      {loading || hasRealProducts ? 'Peças no Drop' : 'Prévia Ativa'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Hero Live Garment Pedestal */}
              <div
                className={styles.heroStageCard}
                data-hero-fade
                data-cursor-tag="GIRAR"
              >
                <div className={styles.heroStageFrame}>
                  {loading ? (
                    <div className={`${styles.heroStageViewer} ${styles.stageSkeleton}`} aria-hidden="true" />
                  ) : (
                    <Product3DViewer
                      modelType={activeProduct.model3dType}
                      primaryColor={activeProduct.primaryColor}
                      secondaryColor={activeProduct.secondaryColor}
                      frontImageUrl={getImageUrl(activeProduct.imageUrl)}
                      backImageUrl={
                        activeProduct.backImageUrl
                          ? getImageUrl(activeProduct.backImageUrl)
                          : undefined
                      }
                      modelGlbUrl={
                        activeProduct.modelGlbUrl
                          ? getImageUrl(activeProduct.modelGlbUrl)
                          : undefined
                      }
                      title={activeProduct.name}
                      accentColor={accentHex}
                      showControls={false}
                      paused={modalOpen}
                      onInspectClick={() => handleExpand(activeProduct)}
                      className={styles.heroStageViewer}
                    />
                  )}
                </div>

                <div className={styles.heroStageFooter}>
                  <div>
                    <span className={styles.stageMiniLabel}>EM DESTAQUE NO MOSTRUÁRIO</span>
                    <strong className={styles.stageMiniName}>
                      {loading ? 'Carregando peça...' : activeProduct.name}
                    </strong>
                  </div>
                  <div className={styles.stageMiniActions}>
                    <button
                      type="button"
                      className={styles.stageMiniBtn}
                      disabled={loading}
                      onClick={() => handleExpand(activeProduct)}
                    >
                      <Cube3DIcon size={15} />
                      <span>Ampliar</span>
                    </button>
                    <button
                      type="button"
                      className={styles.stageMiniBtn}
                      disabled={loading}
                      onClick={() => handleOpenTryOn(activeProduct)}
                    >
                      <CameraIcon size={15} />
                      <span>Provar</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            2. DUAL KINETIC MARQUEE STRIP (WITH ACCESSIBLE PAUSE)
           ============================================================ */}
        <section className={styles.marqueeSection} aria-label="Faixa editorial da loja">
          <button
            type="button"
            className={styles.marqueePauseBtn}
            onClick={() => setMarqueePaused((p) => !p)}
            aria-label={marqueePaused ? 'Retomar animação da faixa' : 'Pausar animação da faixa'}
          >
            {marqueePaused ? <PlayIcon size={12} /> : <PauseIcon size={12} />}
            <span>{marqueePaused ? 'PAUSADO' : 'ANIMANDO'}</span>
          </button>

          <div
            className={`${styles.marqueeTrack} ${marqueePaused ? styles.marqueePaused : ''}`}
          >
            {[0, 1].map((dup) => (
              <div key={dup} className={styles.marqueeGroup} aria-hidden={dup === 1}>
                <span>UNDERGROUND 027 WEAR</span>
                <span className={styles.marqueeDot}>◆</span>
                <span>ALGODÃO PESADO</span>
                <span className={styles.marqueeDot}>◆</span>
                <span>FRENTE & COSTAS INTERATIVO</span>
                <span className={styles.marqueeDot}>◆</span>
                <span>PROVADOR COM SUA FOTO</span>
                <span className={styles.marqueeDot}>◆</span>
                <span>STREET CULTURE EDITION</span>
                <span className={styles.marqueeDot}>◆</span>
              </div>
            ))}
          </div>
        </section>

        {/* ============================================================
            3. INTERACTIVE SHOWROOM & SPEC INSPECTOR
           ============================================================ */}
        <section id="mostruario" className={styles.showroomSection} hidden={loading}>
          <div className={styles.container}>
            <div className={styles.sectionHeader} data-reveal>
              <div>
                <span className={styles.sectionEyebrow}>01 // MOSTRUÁRIO</span>
                <h2 className={styles.sectionTitle}>Detalhes da Peça</h2>
              </div>
              <p className={styles.sectionDesc}>
                Arraste para girar a peça por completo, alterne entre Frente e Costas e confira o caimento antes de vestir.
              </p>
            </div>

            <div className={styles.showroomGrid} data-reveal>
              <div
                ref={showroomRef}
                className={styles.showroomViewerBox}
                data-cursor-tag="GIRAR"
              >
                {showroomNear && (
                  <Product3DViewer
                    modelType={activeProduct.model3dType}
                    primaryColor={activeProduct.primaryColor}
                    secondaryColor={activeProduct.secondaryColor}
                    frontImageUrl={getImageUrl(activeProduct.imageUrl)}
                    backImageUrl={
                      activeProduct.backImageUrl
                        ? getImageUrl(activeProduct.backImageUrl)
                        : undefined
                    }
                    modelGlbUrl={
                      activeProduct.modelGlbUrl
                        ? getImageUrl(activeProduct.modelGlbUrl)
                        : undefined
                    }
                    title={activeProduct.name}
                    accentColor={accentHex}
                    paused={modalOpen}
                    onInspectClick={() => handleExpand(activeProduct)}
                    className={styles.showroomStageViewer}
                  />
                )}
              </div>

              <div className={styles.showroomSpecs}>
                <div className={styles.specTop}>
                  <div className={styles.specBadges}>
                    <span className={styles.specBadge}>
                      {MODEL_LABELS[activeProduct.model3dType] || 'Peça'}
                    </span>
                    {activeProduct.badge && (
                      <span className={styles.specBadgeAccent}>{activeProduct.badge}</span>
                    )}
                    {!activeProduct.inStock && (
                      <span className={styles.soldOutBadge}>ESGOTADO</span>
                    )}
                  </div>

                  <h3 className={styles.specTitle}>{activeProduct.name}</h3>
                  <div className={styles.specPriceRow}>
                    <span className={styles.specPrice}>{formatPrice(activeProduct.price)}</span>
                    {activeProduct.paymentNote && (
                      <span className={styles.specInstallment}>{activeProduct.paymentNote}</span>
                    )}
                  </div>
                  <p className={styles.specDesc}>{activeProduct.description}</p>
                </div>

                {/* Colorway indicator */}
                <div className={styles.specBlock}>
                  <span className={styles.specLabel}>PALETA DA PEÇA</span>
                  <div className={styles.colorSwatches}>
                    <span className={styles.swatchChip}>
                      <i style={{ backgroundColor: activeProduct.primaryColor }} />
                      Base
                    </span>
                    <span className={styles.swatchChip}>
                      <i style={{ backgroundColor: activeProduct.secondaryColor }} />
                      Detalhe
                    </span>
                  </div>
                </div>

                {/* Size Selector */}
                <div className={styles.specBlock}>
                  <span className={styles.specLabel}>SELECIONE O TAMANHO</span>
                  <div className={styles.sizeGrid}>
                    {availableSizes.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`${styles.sizeBtn} ${
                          effectiveSize === sz ? styles.sizeBtnActive : ''
                        }`}
                        onClick={() => setSelectedSize(sz)}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action buttons */}
                <div className={styles.specActions}>
                  <button
                    type="button"
                    className={styles.tryOnPrimaryBtn}
                    onClick={() => handleOpenTryOn(activeProduct)}
                    data-magnetic="0.18"
                  >
                    <CameraIcon size={18} />
                    <span>Tirar Foto / Provar em Mim</span>
                  </button>

                  <button
                    type="button"
                    className={styles.bagAddBtn}
                    disabled={!activeProduct.inStock}
                    onClick={() => handleAddToBag(activeProduct, effectiveSize)}
                    data-magnetic="0.18"
                  >
                    <ShoppingBagIcon size={18} />
                    <span>
                      {activeProduct.inStock
                        ? `Adicionar Tam. ${effectiveSize} à Mochila`
                        : 'Peça Esgotada'}
                    </span>
                  </button>
                </div>

                {/* Quick Piece Switcher */}
                {displayProducts.length > 1 && (
                  <div className={styles.quickSwitchRow}>
                    <span className={styles.specLabel}>TROCAR PEÇA NO MOSTRUÁRIO</span>
                    <div className={styles.quickSwitchList}>
                      {displayProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`${styles.quickSwitchPill} ${
                            p.id === activeProduct.id ? styles.quickSwitchActive : ''
                          }`}
                          onClick={() => setActiveProductId(p.id)}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            4. CATALOG GRID WITH 3D TILT CARDS & FILTERS
           ============================================================ */}
        <section id="catalogo" className={styles.catalogSection} hidden={loading}>
          <div className={styles.container}>
            <div className={styles.catalogTop} data-reveal>
              <div>
                <span className={styles.sectionEyebrow}>02 // CATÁLOGO DO DROP</span>
                <h2 className={styles.sectionTitle}>Peças da Rua</h2>
              </div>

              <div className={styles.filterPills} role="tablist" aria-label="Filtrar categoria">
                {categoriesPresent.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat}
                    className={`${styles.filterBtn} ${
                      selectedCategory === cat ? styles.filterBtnActive : ''
                    }`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {CATEGORY_LABELS[cat] || cat.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {!hasRealProducts && (
              <div className={styles.demoNotice} data-reveal>
                <SparklesIcon size={16} />
                <span>
                  Você está vendo uma peça demonstrativa. Cadastre as peças reais da loja na aba <strong>Produtos da Loja</strong> do{' '}
                  <Link href="/admin" className={styles.demoAdminLink}>
                    Painel Admin
                  </Link>
                  .
                </span>
              </div>
            )}

            <div className={styles.catalogGrid} data-reveal-group>
              {filteredProducts.map((product, idx) => {
                const imgSrc = getImageUrl(product.imageUrl);
                const isSelected = product.id === activeProduct.id;
                return (
                  <article
                    key={product.id}
                    className={`${styles.productCard} ${
                      isSelected ? styles.productCardActive : ''
                    }`}
                    data-reveal-item
                    data-cursor-tag="VER PEÇA"
                    onMouseMove={(e) => {
                      if (
                        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
                        !window.matchMedia('(pointer: fine)').matches
                      ) {
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -7;
                      const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 7;
                      e.currentTarget.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = '';
                    }}
                  >
                    <div className={styles.cardMedia} onClick={() => handleInspect3D(product)}>
                      {imgSrc ? (
                        <>
                          <img
                            src={imgSrc}
                            alt={product.name}
                            className={styles.cardImg}
                            loading="lazy"
                          />
                          {product.backImageUrl && getImageUrl(product.backImageUrl) && (
                            <img
                              src={getImageUrl(product.backImageUrl)}
                              alt={`${product.name} — costas`}
                              className={styles.cardImgBack}
                              loading="lazy"
                            />
                          )}
                        </>
                      ) : (
                        <div
                          className={styles.cardFallbackVisual}
                          style={{
                            background: `radial-gradient(circle at 50% 35%, ${product.secondaryColor}33, ${product.primaryColor})`,
                          }}
                        >
                          <Cube3DIcon size={44} />
                          <span>{MODEL_LABELS[product.model3dType] || 'PEÇA'}</span>
                        </div>
                      )}

                      <div className={styles.cardTopBadges}>
                        <span className={styles.cardIndex}>
                          #{String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>

                      {product.badge && (
                        <span className={styles.cardPromoBadge}>{product.badge}</span>
                      )}
                    </div>

                    <div className={styles.cardBody}>
                      <div className={styles.cardMetaRow}>
                        <span className={styles.cardCategory}>
                          {CATEGORY_LABELS[product.category.toLowerCase()] || product.category}
                        </span>
                        <div className={styles.cardColorDots}>
                          <i style={{ backgroundColor: product.primaryColor }} />
                          <i style={{ backgroundColor: product.secondaryColor }} />
                        </div>
                      </div>

                      <h3 className={styles.cardTitle}>{product.name}</h3>
                      <p className={styles.cardDesc}>{product.description}</p>

                      <div className={styles.cardPriceRow}>
                        <span className={styles.cardPrice}>{formatPrice(product.price)}</span>
                        <span className={styles.cardSizes}>{product.sizes}</span>
                      </div>

                      <div className={styles.cardActions}>
                        <button
                          type="button"
                          className={styles.cardBtn3D}
                          onClick={() => handleInspect3D(product)}
                        >
                          <Cube3DIcon size={15} />
                          <span>Girar Peça</span>
                        </button>
                        <button
                          type="button"
                          className={styles.cardBtnTry}
                          onClick={() => handleOpenTryOn(product)}
                        >
                          <CameraIcon size={15} />
                          <span>Provar em Mim</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ============================================================
            5. SCROLL-SCRUBBED STREETWEAR MANIFESTO & LOOKBOOK
           ============================================================ */}
        <section id="manifesto" className={styles.manifestoSection}>
          <div className={styles.scrubRow} data-scrub-x="-180" aria-hidden="true">
            <span>NO GRAFFITI // NO RULES // UNDERGROUND 027 // DROP CULTURE //</span>
          </div>
          <div className={styles.scrubRowAlt} data-scrub-x="160" aria-hidden="true">
            <span>HEAVYWEIGHT COTTON // FRENTE & COSTAS // PROVADOR NA FOTO //</span>
          </div>

          {heroImages.length > 0 && (
            <div className={styles.container}>
              <div className={styles.lookbookGrid} data-reveal-group>
                {heroImages.slice(0, 3).map((img) => {
                  const src = getImageUrl(img.imageUrl);
                  if (!src) return null;
                  return (
                    <figure key={img.id} className={styles.lookbookItem} data-reveal-item>
                      <img src={src} alt={img.altText || 'Lookbook Underground 027'} />
                      {img.altText && <figcaption>{img.altText}</figcaption>}
                    </figure>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ============================================================
            6. VIRTUAL TRY-ON FEATURE BANNER
           ============================================================ */}
        <section id="provador" className={styles.tryOnCalloutSection}>
          <div className={styles.container}>
            <div className={styles.tryOnBanner} data-reveal>
              <div className={styles.tryOnBannerContent}>
                <span className={styles.sectionEyebrow}>03 // PROVADOR VIRTUAL</span>
                <h2 className={styles.tryOnBannerTitle}>
                  Quer saber se cai bem em você antes de fechar o corre?
                </h2>
                <p className={styles.tryOnBannerText}>
                  Abra a câmera ou envie uma foto sua. A peça se ajusta sozinha ao seu corpo e à luz da foto. Depois é só baixar o look ou pedir.
                </p>
                <button
                  type="button"
                  className={styles.primaryStreetBtn}
                  onClick={() => handleOpenTryOn(activeProduct)}
                  data-magnetic="0.2"
                >
                  <CameraIcon size={18} />
                  <span>Abrir Provador Agora</span>
                </button>
              </div>

              <div className={styles.tryOnSteps}>
                <div className={styles.stepCard}>
                  <span>01</span>
                  <strong>Tire ou suba uma foto</strong>
                  <p>Use a webcam, câmera do celular ou uma foto da sua galeria.</p>
                </div>
                <div className={styles.stepCard}>
                  <span>02</span>
                  <strong>Encaixe direto no corpo</strong>
                  <p>A peça encontra seus ombros e acompanha sua pose, sem você ajustar nada.</p>
                </div>
                <div className={styles.stepCard}>
                  <span>03</span>
                  <strong>Salve o Look ou Peça</strong>
                  <p>Baixe a imagem pronta ou coloque a peça na mochila no seu tamanho.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================
            7. STREET PLAYLISTS / EVENTS / CONTACT
           ============================================================ */}
        {(musicLinks.length > 0 || events.length > 0 || contact) && (
          <section id="contato" className={styles.cultureFooterSection}>
            <div className={styles.container}>
              <div className={styles.cultureGrid} data-reveal>
                {musicLinks.length > 0 && (
                  <div className={styles.cultureCard}>
                    <span className={styles.sectionEyebrow}>
                      <MusicIcon size={14} /> SOM DA LOJA
                    </span>
                    <h3 className={styles.cultureHeading}>Trilha do Drop</h3>
                    <ul className={styles.cultureList}>
                      {musicLinks.map((m) => (
                        <li key={m.id}>
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.cultureLinkItem}
                          >
                            <span>
                              <strong>{m.title}</strong>
                              {m.artist ? ` — ${m.artist}` : ''}
                            </span>
                            <ArrowUpRightIcon size={15} />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {events.length > 0 && (
                  <div className={styles.cultureCard}>
                    <span className={styles.sectionEyebrow}>LANÇAMENTOS & POP-UPS</span>
                    <h3 className={styles.cultureHeading}>Próximos Drops</h3>
                    <ul className={styles.cultureList}>
                      {events.map((ev) => (
                        <li key={ev.id} className={styles.eventItem}>
                          <strong>{ev.title}</strong>
                          <span>
                            {new Date(ev.date).toLocaleDateString('pt-BR')}
                            {ev.location ? ` • ${ev.location}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className={styles.cultureCard}>
                  <span className={styles.sectionEyebrow}>ATENDIMENTO DIRETO</span>
                  <h3 className={styles.cultureHeading}>
                    {siteData?.whatsappCardTitle || 'Cola na Loja Underground'}
                  </h3>
                  <p className={styles.cultureText}>
                    {siteData?.whatsappCardText ||
                      'Tire dúvidas sobre medidas, frete, retirada no estúdio e reservas do drop.'}
                  </p>
                  {contact?.address && (
                    <p className={styles.cultureAddress}>
                      <MapPinIcon size={15} />
                      <span>{contact.address}</span>
                    </p>
                  )}
                  {orderPhone && (
                    <a
                      href={`https://wa.me/${orderPhone}?text=${encodeURIComponent(
                        siteData?.whatsappCardMessage ||
                          'Salve! Vim pela Loja Underground 027.'
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.whatsappActionBtn}
                    >
                      <MessageCircleIcon size={17} />
                      <span>Chamar no WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer currentSite={siteData} sites={allSites} sections={storeNavSections} />

      {/* Virtual Try-On Modal */}
      <TryOnStudio
        open={tryOnOpen}
        onClose={closeTryOn}
        products={displayProducts}
        initialProduct={tryOnProduct || activeProduct}
        accentColor={accentHex}
        onAddToBag={(product, size) => {
          setTryOnOpen(false);
          handleAddToBag(product, size);
        }}
      />

      {/* Fullscreen 3D Suspended Inspect Modal */}
      {inspectMounted && inspectProduct && (
        <div
          className={styles.inspectOverlay}
          data-closing={!inspectOpen}
          data-lenis-prevent
          onClick={(e) => {
            if (e.target === e.currentTarget) closeInspect();
          }}
        >
          <div
            ref={inspectRef}
            className={styles.inspectModal}
            role="dialog"
            aria-modal="true"
            aria-label={`Visualização de ${inspectProduct.name}`}
          >
            <div className={styles.inspectHeader}>
              <div>
                <span className={styles.sectionEyebrow}>
                  MOSTRUÁRIO // FRENTE & COSTAS
                </span>
                <h2 className={styles.inspectTitle}>{inspectProduct.name}</h2>
              </div>
              <div className={styles.inspectHeaderActions}>
                <button
                  type="button"
                  className={styles.stageMiniBtn}
                  onClick={() => {
                    closeInspect();
                    handleOpenTryOn(inspectProduct);
                  }}
                >
                  <CameraIcon size={15} />
                  <span>Provar na Foto</span>
                </button>
                <button
                  type="button"
                  className={styles.bagCloseBtn}
                  data-dialog-close
                  onClick={closeInspect}
                  aria-label="Fechar visualização"
                >
                  <XIcon size={18} />
                </button>
              </div>
            </div>
            <div className={styles.inspectStage}>
              <Product3DViewer
                modelType={inspectProduct.model3dType}
                primaryColor={inspectProduct.primaryColor}
                secondaryColor={inspectProduct.secondaryColor}
                frontImageUrl={getImageUrl(inspectProduct.imageUrl)}
                backImageUrl={
                  inspectProduct.backImageUrl
                    ? getImageUrl(inspectProduct.backImageUrl)
                    : undefined
                }
                modelGlbUrl={
                  inspectProduct.modelGlbUrl
                    ? getImageUrl(inspectProduct.modelGlbUrl)
                    : undefined
                }
                title={inspectProduct.name}
                accentColor={accentHex}
                defaultAutoRotate
                height="100%"
              />
            </div>
          </div>
        </div>
      )}

      <BagDrawer
        open={bagOpen}
        bag={bag}
        onChange={setBag}
        onClose={closeBag}
        onBrowse={handleBrowseFromBag}
        onCheckout={handleCheckoutWhatsApp}
        canOrder={!!orderPhone}
        storeAddress={contact?.address}
        formatPrice={formatPrice}
      />
    </div>
  );
}
