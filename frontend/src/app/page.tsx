'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Header from '@/components/shared/Header';
import api, { getImageUrl } from '@/lib/api';
import { getSiteThemeVars, stripLeadingEmoji } from '@/lib/theme';
import { Site } from '@/types';
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  AlertCircleIcon,
  RefreshIcon,
} from '@/components/shared/Icons';
import styles from './page.module.css';

export default function SplitLandingPage() {
  const [sites, setSites] = useState<Site[]>([]);
  const [heroBgs, setHeroBgs] = useState<Record<string, string>>({});
  const [activeSiteId, setActiveSiteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchPortalData = useCallback(async () => {
    const loadedSites = await api.getSites();
    const heroEntries = await Promise.all(
      loadedSites.map(async (site) => {
        const heroes = await api.getHeroImages(site.slug).catch(() => []);
        const activeHero = heroes.find((h) => h.active) || heroes[0];
        let url = activeHero ? getImageUrl(activeHero.imageUrl) : '';
        if (!url) {
          const secs = await api.getSections(site.slug).catch(() => []);
          const heroSec = secs.find((s) => s.sectionKey === 'hero');
          url = heroSec?.backgroundImageUrl
            ? getImageUrl(heroSec.backgroundImageUrl)
            : '';
        }
        return [site.id, url] as const;
      })
    );

    const bgs: Record<string, string> = {};
    for (const [id, url] of heroEntries) {
      if (url) bgs[id] = url;
    }
    return { loadedSites, bgs };
  }, []);

  const loadSitesAndHeroes = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { loadedSites, bgs } = await fetchPortalData();
      setSites(loadedSites);
      setHeroBgs(bgs);
    } catch (err) {
      console.error('Failed to load landing sites:', err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [fetchPortalData]);

  useEffect(() => {
    let active = true;
    fetchPortalData()
      .then(({ loadedSites, bgs }) => {
        if (!active) return;
        setSites(loadedSites);
        setHeroBgs(bgs);
      })
      .catch((err) => {
        console.error('Failed to load landing sites:', err);
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchPortalData]);

  return (
    <div className={styles.page}>
      <a href="#portal-unidades" className="skip-link">
        Pular para unidades
      </a>

      <Header variant="landing" sites={sites} />

      <main id="portal-unidades" className={styles.splitWrapper}>
        {loading ? (
          <div className={styles.skeletonGrid} aria-label="Carregando unidades">
            <div className={styles.skeletonWatermark} aria-hidden="true">
              UNDERGROUND 027
            </div>
            {[1, 2, 3].map((idx) => (
              <div key={idx} className={styles.skeletonPanel}>
                <div className={styles.skeletonTop} />
                <div className={styles.skeletonBottom}>
                  <div className={styles.skeletonLineSm} />
                  <div className={styles.skeletonLineLg} />
                  <div className={styles.skeletonLineMd} />
                </div>
              </div>
            ))}
          </div>
        ) : error || sites.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyCard}>
              <AlertCircleIcon size={28} className={styles.emptyIcon} />
              <h1 className={styles.emptyTitle}>
                {error
                  ? 'Não foi possível carregar as unidades'
                  : 'Nenhuma unidade ativa no momento'}
              </h1>
              <p className={styles.emptyText}>
                {error
                  ? 'Verifique a conexão com a API e tente novamente.'
                  : 'Cadastre ou ative uma unidade pelo painel administrativo.'}
              </p>
              <div className={styles.emptyActions}>
                <button
                  type="button"
                  className="btn btn--accent"
                  onClick={loadSitesAndHeroes}
                >
                  <RefreshIcon size={16} />
                  <span>Tentar novamente</span>
                </button>
                <Link href="/admin/login" className="btn btn--outline">
                  Painel Admin
                </Link>
              </div>
            </div>
          </div>
        ) : (
          sites.map((site, index) => {
            const isExpanded = activeSiteId === site.id;
            const isShrunk = activeSiteId !== null && !isExpanded;
            const bg = heroBgs[site.id];
            const indexLabel = String(index + 1).padStart(2, '0');
            const badgeText = stripLeadingEmoji(site.badge);

            return (
              <Link
                key={site.id}
                href={`/${site.slug}`}
                className={`${styles.panel} ${isExpanded ? styles.expanded : ''} ${
                  isShrunk ? styles.shrunk : ''
                }`}
                style={getSiteThemeVars(site.accentColor)}
                onMouseEnter={() => setActiveSiteId(site.id)}
                onMouseLeave={() => setActiveSiteId(null)}
                onFocus={() => setActiveSiteId(site.id)}
                onBlur={() => setActiveSiteId(null)}
              >
                {bg ? (
                  <div
                    className={styles.bgImage}
                    style={{ backgroundImage: `url(${bg})` }}
                    aria-hidden="true"
                  />
                ) : (
                  <div className={styles.atelierSurface} aria-hidden="true">
                    <div className={styles.atelierGrid} />
                    <div className={styles.atelierGlow} />
                    <span className={styles.watermarkIndex}>{indexLabel}</span>
                  </div>
                )}

                <div className={styles.scrim} aria-hidden="true" />
                <div className={styles.dimLayer} aria-hidden="true" />

                <div className={styles.panelTop}>
                  <span className={styles.indexCode}>{indexLabel}</span>
                  {badgeText && <span className={styles.badge}>{badgeText}</span>}
                </div>

                <div className={styles.panelContent}>
                  <div className={styles.unitEyebrow}>
                    <span className={styles.eyebrowRule} aria-hidden="true" />
                    <span className={styles.unitName}>{site.name}</span>
                  </div>

                  <h2 className={styles.panelTitle}>{site.title}</h2>

                  {site.subtitle && (
                    <p className={styles.panelSubtitle}>{site.subtitle}</p>
                  )}

                  <span className={styles.cta}>
                    <span>Explorar unidade</span>
                    <ArrowRightIcon size={16} className={styles.ctaArrow} />
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </main>

      <footer className={styles.portalBar}>
        <div className={styles.portalBarInner}>
          <span className={styles.portalTag}>
            UNDERGROUND 027 · TATTOO · BARBER · CULTURA URBANA
          </span>
          <Link href="/admin/login" className={styles.portalAdmin}>
            <span>Painel Administrativo</span>
            <ArrowUpRightIcon size={13} />
          </Link>
        </div>
      </footer>
    </div>
  );
}
