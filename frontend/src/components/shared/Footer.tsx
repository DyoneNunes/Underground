import React from 'react';
import Link from 'next/link';
import { Site } from '@/types';
import { getVisibleAccent } from '@/lib/theme';
import { BrandMark, ArrowUpRightIcon } from './Icons';
import styles from './Footer.module.css';

interface FooterProps {
  variant?: 'tattoo' | 'barber' | 'landing' | string;
  currentSite?: Site | null;
  sites?: Site[];
  sections?: { href: string; label: string }[];
}

export default function Footer({
  currentSite = null,
  sites = [],
  sections = [],
}: FooterProps) {
  const fallbackUnits = [
    { id: 'tattoo', slug: 'tattoo', name: 'Studio de Tattoo', accentColor: '#C41E3A' },
    { id: 'barber', slug: 'barber', name: 'Barbearia', accentColor: '#C9A96E' },
    { id: 'store', slug: 'store', name: 'Loja Underground', accentColor: '#3B82F6' },
  ];

  const unitLinks = sites.length > 0 ? sites : fallbackUnits;

  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.grid}>
          {/* Column 1: Brand Identity */}
          <div className={styles.brandCol}>
            <Link href="/" className={styles.brandLink}>
              <BrandMark size={30} />
              <span className={styles.brandTextGroup}>
                <span className={styles.logo}>UNDERGROUND</span>
                <span className={styles.logoCode}>027</span>
              </span>
            </Link>
            <p className={styles.tagline}>
              Casa de tatuagem, barbearia e cultura urbana. Arte permanente, cortes de precisão e trilha sonora autoral.
            </p>
          </div>

          {/* Column 2: Dynamic Units */}
          <div className={styles.col}>
            <h2 className={styles.colTitle}>Unidades</h2>
            <ul className={styles.linkList}>
              <li>
                <Link href="/" className={styles.link}>
                  Portal Inicial
                </Link>
              </li>
              {unitLinks.map((site) => {
                const isCurrent = currentSite?.slug === site.slug;
                return (
                  <li key={site.id}>
                    <Link
                      href={`/${site.slug}`}
                      className={`${styles.link} ${isCurrent ? styles.linkActive : ''}`}
                    >
                      <span
                        className={styles.unitDot}
                        style={{ backgroundColor: getVisibleAccent(site.accentColor) }}
                        aria-hidden="true"
                      />
                      <span>{site.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Column 3: Section Navigation & CMS Access */}
          <div className={styles.col}>
            <h2 className={styles.colTitle}>
              {sections.length > 0 ? 'Nesta Unidade' : 'Acesso'}
            </h2>
            <ul className={styles.linkList}>
              {sections.map((section) => (
                <li key={section.href}>
                  <a href={section.href} className={styles.link}>
                    {section.label}
                  </a>
                </li>
              ))}
              <li>
                <Link href="/admin/login" className={styles.adminLink}>
                  <span>Painel Administrativo</span>
                  <ArrowUpRightIcon size={13} />
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className={styles.bottomBar}>
          <p className={styles.copyright}>
            © {new Date().getFullYear()} Underground 027. Todos os direitos reservados.
          </p>
          <div className={styles.bottomMeta}>
            <span className={styles.edition}>NOIR EDITORIAL ATELIER</span>
            <a
              href="https://dyonedev.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.creditBtn}
            >
              <span>Desenvolvido por Dyone Dev</span>
              <ArrowUpRightIcon size={13} className={styles.creditIcon} />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
