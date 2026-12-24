'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Site } from '@/types';
import { sanitizeHexColor } from '@/lib/theme';
import { useBrand } from '@/contexts/BrandContext';
import RadioPlayer from './RadioPlayer';
import {
  BrandMark,
  MenuIcon,
  XIcon,
  ChevronRightIcon,
  ArrowUpRightIcon,
} from './Icons';
import styles from './Header.module.css';

interface HeaderProps {
  variant?: 'tattoo' | 'barber' | 'landing' | string;
  currentSite?: Site | null;
  sites?: Site[];
  sections?: { href: string; label: string }[];
}

export default function Header({
  variant = 'landing',
  currentSite = null,
  sites = [],
  sections,
}: HeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const { brand, logoSrc } = useBrand();

  useEffect(() => {
    const handleScroll = () => {
      const nextScrolled = window.scrollY > 36;
      setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close menus on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click outside to close unit switcher
  useEffect(() => {
    if (!switcherOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [switcherOpen]);

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (!menuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  const navLinks =
    sections ??
    (variant === 'tattoo'
      ? [
          { href: '#servicos', label: 'Serviços' },
          { href: '#profissionais', label: 'Artistas' },
          { href: '#eventos', label: 'Eventos' },
          { href: '#contato', label: 'Contato' },
        ]
      : variant === 'barber'
        ? [
            { href: '#servicos', label: 'Serviços' },
            { href: '#profissionais', label: 'Barbeiros' },
            { href: '#agendamento', label: 'Agendar' },
            { href: '#eventos', label: 'Eventos' },
            { href: '#contato', label: 'Contato' },
          ]
        : []);

  const hasSwitcher = Boolean(currentSite && sites.length > 1);
  const showDrawerTrigger = navLinks.length > 0 || sites.length > 0;

  return (
    <>
      <header
        className={`${styles.header} ${scrolled ? styles.scrolled : ''} ${
          variant === 'landing' && !currentSite ? styles.landing : ''
        }`}
      >
        <div className={styles.container}>
          <div className={styles.brandGroup}>
            <Link href="/" className={styles.logo} aria-label={`${brand.brandName || 'Underground 027'} — Início`}>
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt={brand.brandName || 'Underground 027'}
                  className={styles.customLogoImg}
                />
              ) : (
                <>
                  <BrandMark size={26} className={styles.logoMark} />
                  <span className={styles.logoTextWrap}>
                    <span className={styles.logoText}>UNDERGROUND</span>
                    <span className={styles.logoCode}>027</span>
                  </span>
                </>
              )}
            </Link>

            {currentSite && (
              <span className={styles.unitCrumb} title={currentSite.name}>
                <span className={styles.crumbSep} aria-hidden="true">/</span>
                <span
                  className={styles.crumbDot}
                  style={{ backgroundColor: sanitizeHexColor(currentSite.accentColor) }}
                  aria-hidden="true"
                />
                <span className={styles.crumbText}>{currentSite.name}</span>
              </span>
            )}
          </div>

          {navLinks.length > 0 && (
            <nav className={styles.nav} aria-label="Navegação da unidade">
              {navLinks.map((link) => (
                <a key={link.href} href={link.href} className={styles.navLink}>
                  {link.label}
                </a>
              ))}
            </nav>
          )}

          <div className={styles.actions}>
            <RadioPlayer />

            {hasSwitcher && currentSite && (
              <div className={styles.switcher} ref={switcherRef}>
                <button
                  type="button"
                  className={styles.switcherTrigger}
                  onClick={() => setSwitcherOpen((prev) => !prev)}
                  aria-expanded={switcherOpen}
                  aria-haspopup="menu"
                >
                  <span
                    className={styles.switcherDot}
                    style={{ backgroundColor: sanitizeHexColor(currentSite.accentColor) }}
                    aria-hidden="true"
                  />
                  <span>Unidades</span>
                  <ChevronRightIcon
                    size={14}
                    className={`${styles.switcherChevron} ${
                      switcherOpen ? styles.switcherChevronOpen : ''
                    }`}
                  />
                </button>

                {switcherOpen && (
                  <div className={styles.switcherMenu} role="menu" aria-label="Trocar de unidade">
                    <div className={styles.switcherHeader}>Casas Underground 027</div>
                    {sites.map((site) => {
                      const isCurrent = site.id === currentSite.id;
                      return (
                        <Link
                          key={site.id}
                          href={`/${site.slug}`}
                          role="menuitem"
                          className={`${styles.switcherItem} ${
                            isCurrent ? styles.switcherItemActive : ''
                          }`}
                          onClick={() => setSwitcherOpen(false)}
                        >
                          <span
                            className={styles.switcherDot}
                            style={{ backgroundColor: sanitizeHexColor(site.accentColor) }}
                            aria-hidden="true"
                          />
                          <span className={styles.switcherMeta}>
                            <span className={styles.switcherName}>{site.name}</span>
                            <span className={styles.switcherSlug}>/{site.slug}</span>
                          </span>
                          {isCurrent ? (
                            <span className={styles.currentTag}>Atual</span>
                          ) : (
                            <ArrowUpRightIcon size={14} className={styles.switcherArrow} />
                          )}
                        </Link>
                      );
                    })}
                    <Link
                      href="/"
                      role="menuitem"
                      className={styles.switcherPortalLink}
                      onClick={() => setSwitcherOpen(false)}
                    >
                      Voltar ao Portal Geral
                    </Link>
                  </div>
                )}
              </div>
            )}

            {showDrawerTrigger && (
              <button
                type="button"
                className={styles.burger}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
                aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
              >
                {menuOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {showDrawerTrigger && (
        <div
          id="mobile-nav-drawer"
          className={`${styles.drawerBackdrop} ${menuOpen ? styles.drawerOpen : ''}`}
          aria-hidden={!menuOpen}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMenuOpen(false);
          }}
        >
          <div className={styles.drawerPanel}>
            <div className={styles.drawerTop}>
              <span className={styles.drawerEyebrow}>NAVEGAÇÃO</span>
              <button
                type="button"
                className={styles.drawerClose}
                onClick={() => setMenuOpen(false)}
                aria-label="Fechar menu"
              >
                <XIcon size={20} />
              </button>
            </div>

            {navLinks.length > 0 && (
              <nav className={styles.drawerNav} aria-label="Seções da página">
                {navLinks.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className={styles.drawerLink}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span>{link.label}</span>
                    <ChevronRightIcon size={16} />
                  </a>
                ))}
              </nav>
            )}

            {sites.length > 0 && (
              <div className={styles.drawerUnits}>
                <span className={styles.drawerEyebrow}>UNIDADES</span>
                <div className={styles.drawerUnitList}>
                  {sites.map((site) => {
                    const isCurrent = currentSite?.id === site.id;
                    return (
                      <Link
                        key={site.id}
                        href={`/${site.slug}`}
                        className={`${styles.drawerUnitLink} ${
                          isCurrent ? styles.drawerUnitActive : ''
                        }`}
                        onClick={() => setMenuOpen(false)}
                      >
                        <span
                          className={styles.switcherDot}
                          style={{ backgroundColor: sanitizeHexColor(site.accentColor) }}
                          aria-hidden="true"
                        />
                        <span>{site.name}</span>
                        {isCurrent && <span className={styles.currentTag}>Atual</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <div className={styles.drawerFooter}>
              <Link
                href="/"
                className={styles.drawerPortalBtn}
                onClick={() => setMenuOpen(false)}
              >
                Portal Underground 027
              </Link>
              <Link
                href="/admin/login"
                className={styles.drawerAdminLink}
                onClick={() => setMenuOpen(false)}
              >
                Painel Administrativo
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
