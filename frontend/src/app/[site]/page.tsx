'use client';

import React, { useEffect, useState, use, useMemo } from 'react';
import Link from 'next/link';
import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import api, { getImageUrl } from '@/lib/api';
import { getSiteThemeVars, stripLeadingEmoji } from '@/lib/theme';
import { getFallbackSections } from '@/lib/sections';
import {
  Site,
  HeroImage,
  Service,
  Professional,
  Event as EventType,
  ContactInfo,
  AvailableSlots,
  SiteMusicLink,
  SiteSectionConfig,
} from '@/types';
import {
  BrandMark,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlayIcon,
  PauseIcon,
  MessageCircleIcon,
  DiscIcon,
  MusicIcon,
  RadioIcon,
  MapPinIcon,
  PhoneIcon,
  MailIcon,
  InstagramIcon,
  CheckIcon,
  AlertCircleIcon,
  CalendarIcon,
} from '@/components/shared/Icons';
import styles from './page.module.css';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '027';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function scrollToSection(sectionId: string) {
  const target = document.getElementById(sectionId);
  if (!target) return;
  const top = target.getBoundingClientRect().top + window.scrollY - 84;
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({
    top: Math.max(0, top),
    behavior: prefersReduced ? 'auto' : 'smooth',
  });
}

export default function DynamicSitePage({
  params,
}: {
  params: Promise<{ site: string }>;
}) {
  const resolvedParams = use(params);
  const siteSlug = resolvedParams.site;

  const [pageState, setPageState] = useState<'loading' | 'ready' | 'not-found'>('loading');
  const [siteData, setSiteData] = useState<Site | null>(null);
  const [allSites, setAllSites] = useState<Site[]>([]);
  const [siteSections, setSiteSections] = useState<SiteSectionConfig[]>([]);
  const [heroImages, setHeroImages] = useState<HeroImage[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [events, setEvents] = useState<EventType[]>([]);
  const [contact, setContact] = useState<ContactInfo | null>(null);
  const [musicLinks, setMusicLinks] = useState<SiteMusicLink[]>([]);

  // Hero carousel controls
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [heroHovered, setHeroHovered] = useState(false);

  // Contact form
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
  });
  const [formStatus, setFormStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  // Agenda tool state
  const [scheduleStep, setScheduleStep] = useState(1);
  const [selectedPro, setSelectedPro] = useState<Professional | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [selectedService, setSelectedService] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [availableSlots, setAvailableSlots] = useState<AvailableSlots | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [bookingStatus, setBookingStatus] = useState<'idle' | 'booking' | 'done' | 'error'>('idle');

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      setPageState('loading');
      try {
        const site = await api.getSiteBySlug(siteSlug);
        if (!active) return;
        setSiteData(site);

        const [secList, h, sitesList, s, p, e, c, m] = await Promise.all([
          api.getSections(siteSlug).catch(() => getFallbackSections(site)),
          api.getHeroImages(siteSlug).catch(() => []),
          api.getSites().catch(() => []),
          api.getServices(siteSlug).catch(() => []),
          api.getProfessionals(siteSlug).catch(() => []),
          api.getEvents(siteSlug).catch(() => []),
          api.getContact(siteSlug).catch(() => null),
          api.getMusicLinks(siteSlug).catch(() => []),
        ]);

        if (!active) return;
        setSiteSections(secList);
        setHeroImages(h);
        setAllSites(sitesList);
        setServices(s);
        setProfessionals(p);
        setEvents(e);
        setContact(c);
        setMusicLinks(m);
        setActiveSlide(0);
        setPageState('ready');
      } catch (err) {
        console.error('Failed to load site data:', err);
        if (active) setPageState('not-found');
      }
    };

    loadData();
    return () => {
      active = false;
    };
  }, [siteSlug]);

  const validHeroImages = useMemo(
    () =>
      heroImages.filter(
        (img) => img.active !== false && Boolean(getImageUrl(img.imageUrl))
      ),
    [heroImages]
  );

  // Auto-advance hero carousel only when multiple slides, unpaused, and motion allowed
  useEffect(() => {
    if (validHeroImages.length <= 1 || carouselPaused || heroHovered) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % validHeroImages.length);
    }, 6000);

    return () => clearInterval(timer);
  }, [validHeroImages.length, carouselPaused, heroHovered]);

  useEffect(() => {
    if (!selectedDate || !selectedPro) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setLoadingSlots(true);
      api
        .getAvailableSlots(selectedDate, selectedPro.id)
        .then((slots) => {
          if (active) setAvailableSlots(slots);
        })
        .catch(() => {
          if (active) setAvailableSlots(null);
        })
        .finally(() => {
          if (active) setLoadingSlots(false);
        });
    });
    return () => {
      active = false;
    };
  }, [selectedDate, selectedPro]);

  const handleBook = async () => {
    if (!selectedPro || !selectedDate || !selectedTime || !clientName || !clientPhone) return;
    setBookingStatus('booking');
    try {
      await api.createAppointment({
        clientName,
        clientPhone,
        professionalId: selectedPro.id,
        date: selectedDate,
        time: selectedTime,
        service: selectedService || undefined,
      });
      setBookingStatus('done');
    } catch {
      setBookingStatus('error');
    }
  };

  const handleWhatsAppBook = () => {
    if (!contact?.whatsapp || !selectedPro) return;
    const msg = `Olá! Gostaria de agendar:\nCliente: ${clientName}\nTelefone: ${clientPhone}\nProfissional: ${selectedPro.name}\nData: ${selectedDate}\nHorário: ${selectedTime}${
      selectedService ? `\nServiço: ${selectedService}` : ''
    }`;
    window.open(
      `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleWhatsAppDirectCall = () => {
    const phone = contact?.whatsapp || '5511999990001';
    const text =
      siteData?.whatsappCardMessage ||
      `Olá! Gostaria de mais informações sobre ${siteData?.name || 'o estúdio'}.`;
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const getMinDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetPhone = contact?.whatsapp || contact?.phone || '5511999990001';
    const cleanPhone = targetPhone.replace(/\D/g, '');
    const formattedMsg = `Olá! Gostaria de entrar em contato via site:\nNome: ${formData.name}\nEmail: ${formData.email}${
      formData.phone ? `\nTelefone: ${formData.phone}` : ''
    }\nMensagem: ${formData.message}`;

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(formattedMsg)}`,
      '_blank',
      'noopener,noreferrer'
    );
    setFormStatus('sent');
    setFormData({ name: '', email: '', phone: '', message: '' });
    setTimeout(() => setFormStatus('idle'), 4500);
  };

  const resetBooking = () => {
    setBookingStatus('idle');
    setScheduleStep(1);
    setSelectedPro(null);
    setSelectedDate('');
    setSelectedTime('');
    setSelectedService('');
    setClientName('');
    setClientPhone('');
  };

  const handleSelectServiceForBooking = (serviceName: string) => {
    setSelectedService(serviceName);
    setBookingStatus('idle');
    scrollToSection('agendamento');
  };

  const handleSelectProForBooking = (pro: Professional) => {
    setSelectedPro(pro);
    setSelectedTime('');
    setBookingStatus('idle');
    setScheduleStep(2);
    scrollToSection('agendamento');
  };

  const orderedVisibleSections = useMemo(() => {
    const base =
      siteSections.length > 0
        ? siteSections
        : siteData
          ? getFallbackSections(siteData)
          : [];

    return [...base]
      .sort((a, b) => a.order - b.order)
      .filter((sec) => {
        if (!sec.enabled) return false;
        if (sec.sectionKey === 'professionals') return professionals.length > 0;
        if (sec.sectionKey === 'music') return musicLinks.length > 0;
        if (sec.sectionKey === 'events') return events.length > 0;
        return true;
      });
  }, [siteSections, siteData, professionals.length, musicLinks.length, events.length]);

  const heroSection = orderedVisibleSections.find((s) => s.sectionKey === 'hero');
  const heroEnabled = Boolean(heroSection);
  const servicesEnabled = orderedVisibleSections.some((s) => s.sectionKey === 'services');
  const showAgenda = orderedVisibleSections.some((s) => s.sectionKey === 'agenda');
  const contactEnabled = orderedVisibleSections.some((s) => s.sectionKey === 'contact');
  const bodySections = orderedVisibleSections.filter((s) => s.sectionKey !== 'hero');

  const themeVars = getSiteThemeVars(siteData?.accentColor);
  const badgeText = stripLeadingEmoji(siteData?.badge);

  const navSections = useMemo(() => {
    const items: { href: string; label: string }[] = [];
    for (const sec of orderedVisibleSections) {
      if (sec.sectionKey === 'services') {
        items.push({
          href: '#servicos',
          label: siteSlug === 'store' ? 'Catálogo' : 'Serviços',
        });
      } else if (sec.sectionKey === 'professionals') {
        items.push({
          href: '#profissionais',
          label:
            siteSlug === 'barber'
              ? 'Barbeiros'
              : siteSlug === 'tattoo'
                ? 'Artistas'
                : 'Equipe',
        });
      } else if (sec.sectionKey === 'agenda') {
        items.push({ href: '#agendamento', label: 'Agendar' });
      } else if (sec.sectionKey === 'music') {
        items.push({ href: '#musicas', label: 'Músicas' });
      } else if (sec.sectionKey === 'events') {
        items.push({ href: '#eventos', label: 'Eventos' });
      } else if (sec.sectionKey === 'contact') {
        items.push({ href: '#contato', label: 'Contato' });
      }
    }
    return items;
  }, [orderedVisibleSections, siteSlug]);

  if (pageState === 'loading') {
    return (
      <div className={styles.page} style={themeVars}>
        <Header variant={siteSlug} sites={allSites} />
        <main className={styles.loadingShell} aria-label="Carregando unidade">
          <div className="container">
            <div className={styles.skeletonHero}>
              <div className={styles.skeletonTag} />
              <div className={styles.skeletonH1} />
              <div className={styles.skeletonSub} />
              <div className={styles.skeletonBtnRow}>
                <div className={styles.skeletonBtn} />
                <div className={styles.skeletonBtn} />
              </div>
            </div>
          </div>
        </main>
        <Footer sites={allSites} />
      </div>
    );
  }

  if (pageState === 'not-found' || !siteData) {
    return (
      <div className={styles.page} style={themeVars}>
        <Header variant="landing" sites={allSites} />
        <main className={styles.notFoundMain}>
          <div className={styles.notFoundCard}>
            <span className={styles.notFoundCode}>404</span>
            <h1 className={styles.notFoundTitle}>Unidade não encontrada</h1>
            <p className={styles.notFoundText}>
              O endereço /{siteSlug} não está disponível ou foi desativado pelo painel.
            </p>
            <Link href="/" className="btn btn--accent">
              <span>Voltar ao Portal Underground 027</span>
              <ArrowRightIcon size={16} />
            </Link>
          </div>
        </main>
        <Footer sites={allSites} />
      </div>
    );
  }

  const safeSlideIndex =
    validHeroImages.length > 0 ? activeSlide % validHeroImages.length : 0;
  const heroSectionBgUrl = getImageUrl(heroSection?.backgroundImageUrl || '');

  const renderBodySection = (sec: SiteSectionConfig, bodyIdx: number) => {
    const bgUrl = getImageUrl(sec.backgroundImageUrl || '');
    const isSurfaceAlt = !bgUrl && bodyIdx % 2 === 0;
    const sectionClassName = `section ${
      bgUrl ? styles.sectionWithBg : isSurfaceAlt ? styles.sectionSurface : ''
    }`;

    const renderBgLayers = () =>
      bgUrl ? (
        <>
          <div
            className={styles.sectionBgImage}
            style={{ backgroundImage: `url(${bgUrl})` }}
            aria-hidden="true"
          />
          <div className={styles.sectionBgScrim} aria-hidden="true" />
        </>
      ) : null;

    if (sec.sectionKey === 'services') {
      return (
        <section key="services" id="servicos" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.sectionHead}>
              <div>
                <span className={styles.sectionEyebrow}>ESPECIALIDADES</span>
                <h2 className={styles.sectionTitle}>
                  {siteSlug === 'store' ? 'Catálogo de Produtos' : 'Nossos Serviços'}
                </h2>
              </div>
              <div className={styles.sectionHeadAside}>
                <p className={styles.sectionLead}>
                  {siteSlug === 'store'
                    ? 'Peças autorais, séries limitadas e vestuário criado dentro da casa.'
                    : 'Técnicas executadas com rigor estético, materiais certificados e identidade própria.'}
                </p>
                <span className={styles.sectionCount}>
                  {String(services.length).padStart(2, '0')}{' '}
                  {siteSlug === 'store' ? 'ITENS' : 'ESPECIALIDADES'}
                </span>
              </div>
            </div>

            {services.length === 0 ? (
              <div className={styles.emptySection}>
                <p>Nenhum item cadastrado nesta seção ainda.</p>
              </div>
            ) : (
              <div className="grid grid--3">
                {services.map((service, idx) => {
                  const imgSrc = getImageUrl(service.imageUrl);
                  return (
                    <article key={service.id} className={styles.serviceCard}>
                      <div className={styles.serviceMedia}>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={service.name}
                            loading="lazy"
                            className={styles.serviceImg}
                          />
                        ) : (
                          <div className={styles.mediaPlaceholder}>
                            <BrandMark size={30} className={styles.placeholderMark} />
                            <span className={styles.placeholderIndex}>
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className={styles.placeholderCaption}>Foto em breve</span>
                          </div>
                        )}
                      </div>

                      <div className={styles.serviceBody}>
                        <div className={styles.serviceTopRow}>
                          <span className={styles.serviceNum}>
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className={styles.serviceTitle}>{service.name}</h3>
                        </div>
                        <p className={styles.serviceDesc}>{service.description}</p>

                        {showAgenda && (
                          <button
                            type="button"
                            className={styles.serviceAction}
                            onClick={() => handleSelectServiceForBooking(service.name)}
                          >
                            <span>Agendar este serviço</span>
                            <ArrowRightIcon size={14} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'professionals') {
      return (
        <section key="professionals" id="profissionais" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.sectionHead}>
              <div>
                <span className={styles.sectionEyebrow}>RESIDÊNCIA</span>
                <h2 className={styles.sectionTitle}>
                  {siteSlug === 'store'
                    ? 'Curadoria & Design'
                    : siteSlug === 'barber'
                      ? 'Time de Barbeiros'
                      : 'Artistas Residentes'}
                </h2>
              </div>
              <div className={styles.sectionHeadAside}>
                <p className={styles.sectionLead}>
                  Profissionais com traço, repertório técnico e atendimento individualizado.
                </p>
                <span className={styles.sectionCount}>
                  {String(professionals.length).padStart(2, '0')} PROFISSIONAIS
                </span>
              </div>
            </div>

            <div className="grid grid--3">
              {professionals.map((pro) => {
                const proImg = getImageUrl(pro.imageUrl);
                const firstName = pro.name.trim().split(/\s+/)[0] || pro.name;
                return (
                  <article key={pro.id} className={styles.proCard}>
                    <div className={styles.proMedia}>
                      {proImg ? (
                        <img
                          src={proImg}
                          alt={pro.name}
                          loading="lazy"
                          className={styles.proImg}
                        />
                      ) : (
                        <div className={styles.proMonogramWrap}>
                          <span className={styles.proMonogram}>
                            {getInitials(pro.name)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className={styles.proBody}>
                      <div className={styles.proHeader}>
                        <h3 className={styles.proName}>{pro.name}</h3>
                        {pro.specialty && (
                          <span className={styles.proSpecialty}>{pro.specialty}</span>
                        )}
                      </div>
                      <p className={styles.proBio}>{pro.bio}</p>

                      {showAgenda && (
                        <button
                          type="button"
                          className={styles.proAction}
                          onClick={() => handleSelectProForBooking(pro)}
                        >
                          <span>Agendar com {firstName}</span>
                          <ArrowRightIcon size={14} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'agenda') {
      return (
        <section key="agenda" id="agendamento" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer} ${styles.agendaLayout}`}>
            <div className={styles.agendaIntro}>
              <span className={styles.sectionEyebrow}>RESERVA ONLINE</span>
              <h2 className={styles.sectionTitle}>Agenda & Agendamento</h2>
              <p className={styles.sectionLead}>
                Escolha o profissional, selecione a data disponível e confirme seu horário em três etapas.
              </p>

              <div className={styles.ticket}>
                <h3 className={styles.ticketTitle}>Sua reserva</h3>
                <dl className={styles.ticketRows}>
                  {[
                    { label: 'Profissional', value: selectedPro?.name },
                    { label: 'Serviço', value: selectedService, empty: 'Opcional' },
                    {
                      label: 'Data',
                      value:
                        selectedDate &&
                        new Date(`${selectedDate}T12:00`).toLocaleDateString('pt-BR', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                        }),
                    },
                    { label: 'Horário', value: selectedTime },
                  ].map((row) => (
                    <div key={row.label} className={styles.ticketRow}>
                      <dt>{row.label}</dt>
                      <dd className={row.value ? styles.ticketFilled : undefined}>
                        {row.value || row.empty || 'A escolher'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {bookingStatus === 'done' ? (
              <div className={styles.scheduleCard}>
                <div className={styles.bookingSuccess}>
                  <div className={styles.successBadge}>
                    <CheckIcon size={24} />
                  </div>
                  <h3 className={styles.successTitle}>Agendamento Confirmado</h3>
                  <p className={styles.successSub}>
                    Seu horário foi registrado na agenda da unidade.
                  </p>

                  <div className={`${styles.summary} ${styles.summaryStacked}`}>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Profissional</span>
                      <span className={styles.summaryVal}>{selectedPro?.name}</span>
                    </div>
                    {selectedService && (
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>Serviço</span>
                        <span className={styles.summaryVal}>{selectedService}</span>
                      </div>
                    )}
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Data</span>
                      <span className={styles.summaryVal}>
                        {selectedDate &&
                          new Date(`${selectedDate}T12:00`).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>Horário</span>
                      <span className={styles.summaryValMono}>{selectedTime}</span>
                    </div>
                  </div>

                  <div className={styles.successActions}>
                    {contact?.whatsapp && (
                      <button
                        type="button"
                        className="btn btn--outline"
                        onClick={handleWhatsAppBook}
                      >
                        <MessageCircleIcon size={16} />
                        <span>Enviar Comprovante no WhatsApp</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--accent"
                      onClick={resetBooking}
                    >
                      Fazer Novo Agendamento
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.scheduleCard}>
                <div className={styles.steps} role="list" aria-label="Etapas do agendamento">
                  {[
                    { num: 1, label: 'Profissional' },
                    { num: 2, label: 'Data & Hora' },
                    { num: 3, label: 'Confirmação' },
                  ].map((step) => {
                    const isCompleted = scheduleStep > step.num;
                    const isActive = scheduleStep === step.num;
                    const canJumpBack = step.num < scheduleStep;
                    return (
                      <button
                        key={step.num}
                        type="button"
                        disabled={!canJumpBack}
                        onClick={() => {
                          if (canJumpBack) setScheduleStep(step.num);
                        }}
                        className={`${styles.step} ${
                          isActive ? styles.stepActive : ''
                        } ${isCompleted ? styles.stepDone : ''}`}
                      >
                        <span className={styles.stepNumber}>
                          {isCompleted ? (
                            <CheckIcon size={14} />
                          ) : (
                            step.num
                          )}
                        </span>
                        <span className={styles.stepLabel}>{step.label}</span>
                      </button>
                    );
                  })}
                </div>

                {scheduleStep === 1 && (
                  <div className={styles.stepContent}>
                    <h3 className={styles.stepTitle}>Escolha o Profissional</h3>

                    {professionals.length === 0 ? (
                      <p className={styles.mutedNotice}>
                        Nenhum profissional disponível no momento.
                      </p>
                    ) : (
                      <div className={styles.proSelect}>
                        {professionals.map((pro) => {
                          const avatarSrc = getImageUrl(pro.imageUrl);
                          const isSelected = selectedPro?.id === pro.id;
                          return (
                            <button
                              key={pro.id}
                              type="button"
                              aria-pressed={isSelected}
                              className={`${styles.proOption} ${
                                isSelected ? styles.proOptionActive : ''
                              }`}
                              onClick={() => setSelectedPro(pro)}
                            >
                              <div className={styles.proOptAvatar}>
                                {avatarSrc ? (
                                  <img
                                    src={avatarSrc}
                                    alt=""
                                    className={styles.proOptAvatarImg}
                                  />
                                ) : (
                                  <span>{getInitials(pro.name)}</span>
                                )}
                              </div>
                              <div className={styles.proOptMeta}>
                                <div className={styles.proOptName}>{pro.name}</div>
                                {pro.specialty && (
                                  <div className={styles.proOptSpec}>{pro.specialty}</div>
                                )}
                              </div>
                              <span className={styles.proOptCheck} aria-hidden="true">
                                {isSelected && <CheckIcon size={16} />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className={styles.stepActionsEnd}>
                      <button
                        type="button"
                        className="btn btn--accent"
                        disabled={!selectedPro}
                        onClick={() => setScheduleStep(2)}
                      >
                        <span>Continuar</span>
                        <ArrowRightIcon size={16} />
                      </button>
                    </div>
                  </div>
                )}

                {scheduleStep === 2 && (
                  <div className={styles.stepContent}>
                    <h3 className={styles.stepTitle}>Escolha Data e Horário</h3>

                    <div className={styles.stepTwoGrid}>
                      <div className="form-group">
                        <label className="form-label" htmlFor="booking-service">
                          Serviço (opcional)
                        </label>
                        <select
                          id="booking-service"
                          className="form-input"
                          value={selectedService}
                          onChange={(e) => setSelectedService(e.target.value)}
                        >
                          <option value="">Selecione um serviço</option>
                          {services.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="booking-date">
                          Data *
                        </label>
                        <input
                          id="booking-date"
                          type="date"
                          className="form-input"
                          min={getMinDate()}
                          value={selectedDate}
                          onChange={(e) => {
                            setSelectedDate(e.target.value);
                            setSelectedTime('');
                          }}
                        />
                      </div>
                    </div>

                    {selectedDate && (
                      <div className={styles.slotsSection}>
                        <span className="form-label">Horários Disponíveis</span>
                        {loadingSlots ? (
                          <div className={styles.slotsSkeleton} aria-label="Carregando horários">
                            {[1, 2, 3, 4, 5, 6].map((i) => (
                              <div key={i} className={styles.slotSkeletonItem} />
                            ))}
                          </div>
                        ) : availableSlots?.available && availableSlots.slots.length > 0 ? (
                          <div className={styles.slotsGrid}>
                            {availableSlots.slots.map((slot) => (
                              <button
                                key={slot}
                                type="button"
                                className={`${styles.slotBtn} ${
                                  selectedTime === slot ? styles.slotBtnActive : ''
                                }`}
                                onClick={() => setSelectedTime(slot)}
                              >
                                {slot}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className={styles.mutedNotice}>
                            {availableSlots?.message ||
                              'Sem horários disponíveis nesta data. Selecione outro dia.'}
                          </p>
                        )}
                      </div>
                    )}

                    <div className={styles.stepActions}>
                      <button
                        type="button"
                        className="btn btn--outline"
                        onClick={() => setScheduleStep(1)}
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        className="btn btn--accent"
                        disabled={!selectedDate || !selectedTime}
                        onClick={() => setScheduleStep(3)}
                      >
                        <span>Continuar</span>
                        <ArrowRightIcon size={16} />
                      </button>
                    </div>
                  </div>
                )}

                {scheduleStep === 3 && (
                  <div className={styles.stepContent}>
                    <h3 className={styles.stepTitle}>Confirme seus Dados</h3>

                    <div className={`${styles.summary} ${styles.summaryStacked}`}>
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>Profissional</span>
                        <span className={styles.summaryVal}>{selectedPro?.name}</span>
                      </div>
                      {selectedService && (
                        <div className={styles.summaryItem}>
                          <span className={styles.summaryLabel}>Serviço</span>
                          <span className={styles.summaryVal}>{selectedService}</span>
                        </div>
                      )}
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>Data</span>
                        <span className={styles.summaryVal}>
                          {selectedDate &&
                            new Date(`${selectedDate}T12:00`).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      <div className={styles.summaryItem}>
                        <span className={styles.summaryLabel}>Horário</span>
                        <span className={styles.summaryValMono}>{selectedTime}</span>
                      </div>
                    </div>

                    <div className={styles.stepTwoGrid}>
                      <div className="form-group">
                        <label className="form-label" htmlFor="booking-name">
                          Seu Nome *
                        </label>
                        <input
                          id="booking-name"
                          className="form-input"
                          autoComplete="name"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Nome completo"
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="booking-phone">
                          Seu Telefone *
                        </label>
                        <input
                          id="booking-phone"
                          type="tel"
                          className="form-input"
                          autoComplete="tel"
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                          placeholder="(11) 99999-0000"
                        />
                      </div>
                    </div>

                    {bookingStatus === 'error' && (
                      <div className={styles.bookingAlert} role="alert">
                        <AlertCircleIcon size={16} />
                        <span>
                          Não foi possível concluir a reserva neste horário. Tente novamente ou envie pelo WhatsApp.
                        </span>
                      </div>
                    )}

                    <div className={styles.stepActions}>
                      <button
                        type="button"
                        className="btn btn--outline"
                        onClick={() => setScheduleStep(2)}
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        className="btn btn--accent"
                        disabled={!clientName || !clientPhone || bookingStatus === 'booking'}
                        onClick={handleBook}
                      >
                        {bookingStatus === 'booking' ? 'Agendando...' : 'Confirmar Reserva'}
                      </button>
                    </div>

                    {contact?.whatsapp && (
                      <button
                        type="button"
                        className={`btn btn--outline ${styles.waSecondaryBtn}`}
                        onClick={handleWhatsAppBook}
                        disabled={!clientName || !clientPhone}
                      >
                        <MessageCircleIcon size={16} />
                        <span>Confirmar direto via WhatsApp</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'whatsapp') {
      return (
        <section key="whatsapp" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.whatsappBand}>
              <div className={styles.waCopy}>
                <span className={styles.waEyebrow}>
                  <MessageCircleIcon size={15} />
                  <span>ATENDIMENTO DIRETO</span>
                </span>
                <h2 className={styles.waTitle}>
                  {siteData.whatsappCardTitle || 'Atendimento Direto no WhatsApp'}
                </h2>
                <p className={styles.waText}>
                  {siteData.whatsappCardText ||
                    'Fale diretamente com nossa equipe para orçamentos, tirar dúvidas ou agendamentos rápidos.'}
                </p>
              </div>

              <button
                type="button"
                className={styles.waActionBtn}
                onClick={handleWhatsAppDirectCall}
              >
                <MessageCircleIcon size={17} />
                <span>Falar pelo WhatsApp</span>
                <ArrowUpRightIcon size={16} />
              </button>
            </div>
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'music') {
      return (
        <section key="music" id="musicas" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.sectionHead}>
              <div>
                <span className={styles.sectionEyebrow}>TRILHA DA CASA</span>
                <h2 className={styles.sectionTitle}>Playlists & Links de Música</h2>
              </div>
              <div className={styles.sectionHeadAside}>
                <p className={styles.sectionLead}>
                  Seleção musical curada pela equipe para acompanhar o clima da unidade.
                </p>
                <span className={styles.sectionCount}>
                  {String(musicLinks.length).padStart(2, '0')} SELEÇÕES
                </span>
              </div>
            </div>

            <div className={styles.musicGrid}>
              {musicLinks.map((item) => {
                const platformType = item.type.toLowerCase();
                return (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.musicCard}
                  >
                    <div className={styles.musicBadge}>
                      {platformType === 'spotify' ? (
                        <DiscIcon size={18} />
                      ) : platformType === 'youtube' ? (
                        <PlayIcon size={16} />
                      ) : platformType === 'soundcloud' ? (
                        <RadioIcon size={18} />
                      ) : (
                        <MusicIcon size={18} />
                      )}
                    </div>

                    <div className={styles.musicMeta}>
                      <span className={styles.musicType}>{item.type.toUpperCase()}</span>
                      <h3 className={styles.musicTitle}>{item.title}</h3>
                      {item.artist && (
                        <span className={styles.musicArtist}>{item.artist}</span>
                      )}
                    </div>

                    <ArrowUpRightIcon size={16} className={styles.musicArrow} />
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'events') {
      return (
        <section key="events" id="eventos" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.sectionHead}>
              <div>
                <span className={styles.sectionEyebrow}>PROGRAMAÇÃO</span>
                <h2 className={styles.sectionTitle}>Eventos & Convenções</h2>
              </div>
              <div className={styles.sectionHeadAside}>
                <p className={styles.sectionLead}>
                  Flash days, encontros, exposições e datas especiais da unidade.
                </p>
                <span className={styles.sectionCount}>
                  {String(events.length).padStart(2, '0')} EVENTOS
                </span>
              </div>
            </div>

            <div className="grid grid--2">
              {events.map((event) => {
                const eventImg = getImageUrl(event.imageUrl || '');
                const eventDate = new Date(event.date);
                const day = String(eventDate.getUTCDate()).padStart(2, '0');
                const month = eventDate
                  .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
                  .replace('.', '')
                  .toUpperCase();
                const year = eventDate.getUTCFullYear();

                return (
                  <article key={event.id} className={styles.eventCard}>
                    <div className={styles.eventDateCol}>
                      <span className={styles.eventDay}>{day}</span>
                      <span className={styles.eventMonth}>{month}</span>
                      <span className={styles.eventYear}>{year}</span>
                    </div>

                    <div className={styles.eventInfo}>
                      {eventImg && (
                        <div className={styles.eventMedia}>
                          <img
                            src={eventImg}
                            alt={event.title}
                            loading="lazy"
                            className={styles.eventImg}
                          />
                        </div>
                      )}
                      <h3 className={styles.eventTitle}>{event.title}</h3>
                      <p className={styles.eventDesc}>{event.description}</p>
                      {event.location && (
                        <span className={styles.eventLocation}>
                          <MapPinIcon size={14} />
                          <span>{event.location}</span>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      );
    }

    if (sec.sectionKey === 'contact') {
      return (
        <section key="contact" id="contato" className={sectionClassName}>
          {renderBgLayers()}
          <div className={`container ${styles.sectionContentLayer}`}>
            <div className={styles.sectionHead}>
              <div>
                <span className={styles.sectionEyebrow}>LOCALIZAÇÃO & CONTATO</span>
                <h2 className={styles.sectionTitle}>Fale Conosco</h2>
              </div>
              <div className={styles.sectionHeadAside}>
                <p className={styles.sectionLead}>
                  Envie uma mensagem para orçamento, dúvidas ou agendamento presencial.
                </p>
              </div>
            </div>

            <div className={styles.contactGrid}>
              <form className={styles.contactForm} onSubmit={handleSubmit}>
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-name">
                    Nome *
                  </label>
                  <input
                    id="contact-name"
                    className="form-input"
                    type="text"
                    autoComplete="name"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Seu nome"
                  />
                </div>

                <div className={styles.stepTwoGrid}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="contact-email">
                      Email *
                    </label>
                    <input
                      id="contact-email"
                      className="form-input"
                      type="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="seu@email.com"
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="contact-phone">
                      Telefone
                    </label>
                    <input
                      id="contact-phone"
                      className="form-input"
                      type="tel"
                      autoComplete="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="(11) 99999-0000"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="contact-message">
                    Mensagem *
                  </label>
                  <textarea
                    id="contact-message"
                    className="form-input form-textarea"
                    required
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Descreva sua ideia, dúvida ou horário desejado..."
                  />
                </div>

                <p className={styles.formHelperNote}>
                  Sua mensagem será aberta pronta no WhatsApp da unidade.
                </p>

                <button
                  type="submit"
                  className="btn btn--accent"
                  style={{ width: '100%' }}
                  disabled={formStatus === 'sending'}
                >
                  <MessageCircleIcon size={16} />
                  <span>
                    {formStatus === 'sending'
                      ? 'Preparando...'
                      : formStatus === 'sent'
                        ? 'Mensagem Aberta no WhatsApp'
                        : 'Enviar via WhatsApp'}
                  </span>
                </button>

                {formStatus === 'sent' && (
                  <p className={styles.formSentFeedback} role="status">
                    Conversa iniciada com sucesso. Caso a aba não tenha aberto, use o botão direto ao lado.
                  </p>
                )}
              </form>

              <div className={styles.contactInfo}>
                {contact?.phone && (
                  <a
                    href={`tel:${contact.phone.replace(/\D/g, '')}`}
                    className={styles.contactItem}
                  >
                    <span className={styles.contactIconBox}>
                      <PhoneIcon size={17} />
                    </span>
                    <div>
                      <span className={styles.contactLabel}>Telefone</span>
                      <span className={styles.contactValue}>{contact.phone}</span>
                    </div>
                  </a>
                )}

                {contact?.email && (
                  <a href={`mailto:${contact.email}`} className={styles.contactItem}>
                    <span className={styles.contactIconBox}>
                      <MailIcon size={17} />
                    </span>
                    <div>
                      <span className={styles.contactLabel}>Email</span>
                      <span className={styles.contactValue}>{contact.email}</span>
                    </div>
                  </a>
                )}

                {contact?.address && (
                  <div className={styles.contactItem}>
                    <span className={styles.contactIconBox}>
                      <MapPinIcon size={17} />
                    </span>
                    <div>
                      <span className={styles.contactLabel}>Endereço</span>
                      <span className={styles.contactValue}>{contact.address}</span>
                    </div>
                  </div>
                )}

                {contact?.instagram && (
                  <a
                    href={`https://instagram.com/${encodeURIComponent(
                      contact.instagram.replace(/^@/, '').trim()
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.contactItem}
                  >
                    <span className={styles.contactIconBox}>
                      <InstagramIcon size={17} />
                    </span>
                    <div className={styles.contactItemGrow}>
                      <span className={styles.contactLabel}>Instagram</span>
                      <span className={styles.contactValue}>{contact.instagram}</span>
                    </div>
                    <ArrowUpRightIcon size={15} className={styles.contactItemArrow} />
                  </a>
                )}

                {contact?.whatsapp && (
                  <a
                    href={`https://wa.me/${contact.whatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--accent"
                    style={{ width: '100%' }}
                  >
                    <MessageCircleIcon size={16} />
                    <span>Abrir WhatsApp da Unidade</span>
                  </a>
                )}

                {contact?.latitude != null && contact?.longitude != null && (
                  <div className={styles.mapContainer}>
                    <iframe
                      src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                        contact.longitude - 0.01
                      }%2C${contact.latitude - 0.01}%2C${contact.longitude + 0.01}%2C${
                        contact.latitude + 0.01
                      }&layer=mapnik&marker=${contact.latitude}%2C${contact.longitude}`}
                      width="100%"
                      height="250"
                      className={styles.mapFrame}
                      loading="lazy"
                      title={`Mapa de localização — ${siteData.name}`}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      );
    }

    return null;
  };

  return (
    <div className={styles.page} style={themeVars}>
      <a href="#conteudo-principal" className="skip-link">
        Pular para o conteúdo
      </a>

      <Header
        variant={siteSlug}
        currentSite={siteData}
        sites={allSites}
        sections={navSections}
      />

      <main
        id="conteudo-principal"
        className={!heroEnabled ? styles.mainNoHero : undefined}
      >
        {/* Hero Section (configurable via Seções & Fundos) */}
        {heroEnabled && (
          <section
            className={styles.hero}
            onMouseEnter={() => setHeroHovered(true)}
            onMouseLeave={() => setHeroHovered(false)}
            onFocus={() => setHeroHovered(true)}
            onBlur={() => setHeroHovered(false)}
          >
            {validHeroImages.length > 0 ? (
              <div className={styles.heroMedia} aria-hidden="true">
                {validHeroImages.map((img, idx) => (
                  <img
                    key={img.id}
                    src={getImageUrl(img.imageUrl)}
                    alt={img.altText || siteData.title}
                    className={`${styles.heroSlideImg} ${
                      idx === safeSlideIndex ? styles.heroSlideActive : ''
                    }`}
                  />
                ))}
              </div>
            ) : heroSectionBgUrl ? (
              <div className={styles.heroMedia} aria-hidden="true">
                <img
                  src={heroSectionBgUrl}
                  alt={siteData.title}
                  className={styles.heroStaticBgImg}
                />
              </div>
            ) : (
              <div className={styles.heroAtelierBg} aria-hidden="true">
                <div className={styles.heroGridPattern} />
                <div className={styles.heroAccentWash} />
              </div>
            )}

            <div className={styles.heroScrim} aria-hidden="true" />

            <div className={`container ${styles.heroInner}`}>
              <div className={styles.heroContent}>
                <div className={styles.heroMetaRow}>
                  <span className={styles.heroAccentBlock} aria-hidden="true" />
                  {badgeText && <span className={styles.heroBadge}>{badgeText}</span>}
                  <span className={styles.heroSlugTag}>/{siteData.slug}</span>
                </div>

                <h1 className={styles.heroTitle}>
                  {siteData.title || siteData.name || 'UNDERGROUND 027'}
                </h1>

                {siteData.subtitle && (
                  <p className={styles.heroSubtitle}>{siteData.subtitle}</p>
                )}

                <div className={styles.heroActions}>
                  {showAgenda && (
                    <a href="#agendamento" className="btn btn--accent">
                      <CalendarIcon size={16} />
                      <span>Agendar Horário</span>
                    </a>
                  )}
                  {servicesEnabled && (
                    <a
                      href="#servicos"
                      className={`btn ${showAgenda ? 'btn--outline' : 'btn--accent'}`}
                    >
                      <span>
                        {siteSlug === 'store' ? 'Ver Catálogo' : 'Explorar Serviços'}
                      </span>
                      <ArrowRightIcon size={16} />
                    </a>
                  )}
                  {contactEnabled && (!showAgenda || !servicesEnabled) && (
                    <a
                      href="#contato"
                      className={`btn ${
                        !showAgenda && !servicesEnabled ? 'btn--accent' : 'btn--outline'
                      }`}
                    >
                      <span>Entrar em Contato</span>
                    </a>
                  )}
                </div>
              </div>

              {validHeroImages.length > 1 && (
                <div className={styles.carouselControls} aria-label="Controles do carrossel">
                  <span className={styles.carouselCounter}>
                    {String(safeSlideIndex + 1).padStart(2, '0')} /{' '}
                    {String(validHeroImages.length).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    className={styles.carouselBtn}
                    onClick={() =>
                      setActiveSlide(
                        (prev) =>
                          (prev - 1 + validHeroImages.length) % validHeroImages.length
                      )
                    }
                    aria-label="Slide anterior"
                  >
                    <ChevronLeftIcon size={16} />
                  </button>
                  <button
                    type="button"
                    className={styles.carouselBtn}
                    onClick={() =>
                      setActiveSlide((prev) => (prev + 1) % validHeroImages.length)
                    }
                    aria-label="Próximo slide"
                  >
                    <ChevronRightIcon size={16} />
                  </button>
                  <button
                    type="button"
                    className={styles.carouselBtn}
                    onClick={() => setCarouselPaused((prev) => !prev)}
                    aria-label={carouselPaused ? 'Retomar carrossel' : 'Pausar carrossel'}
                  >
                    {carouselPaused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Dynamic Ordered Body Sections */}
        {bodySections.length > 0 ? (
          bodySections.map((sec, idx) => renderBodySection(sec, idx))
        ) : !heroEnabled ? (
          <section className="section">
            <div className="container">
              <div className={styles.emptySection}>
                <p>Nenhuma seção está ativada para esta unidade no momento.</p>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <Footer
        variant={siteSlug}
        currentSite={siteData}
        sites={allSites}
        sections={navSections}
      />
    </div>
  );
}
