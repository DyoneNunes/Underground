'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { getImageUrl } from '@/lib/api';
import { BrandConfig } from '@/types';

interface BrandContextValue {
  brand: BrandConfig;
  logoSrc: string;
  faviconSrc: string;
  refreshBrand: () => Promise<void>;
}

const DEFAULT_BRAND: BrandConfig = {
  logoImageUrl: null,
  faviconImageUrl: null,
  brandName: 'UNDERGROUND 027',
};

const BrandContext = createContext<BrandContextValue>({
  brand: DEFAULT_BRAND,
  logoSrc: '',
  faviconSrc: '',
  refreshBrand: async () => {},
});

function applyBrowserFavicon(href: string) {
  if (typeof document === 'undefined') return;
  const targetHref = href || '/favicon.ico';

  const existingIcons = document.querySelectorAll<HTMLLinkElement>(
    "link[rel='icon'], link[rel='shortcut icon'], link[rel='apple-touch-icon']"
  );
  existingIcons.forEach((el) => el.parentNode?.removeChild(el));

  const iconLink = document.createElement('link');
  iconLink.rel = 'icon';
  iconLink.href = targetHref;
  document.head.appendChild(iconLink);

  const shortcutLink = document.createElement('link');
  shortcutLink.rel = 'shortcut icon';
  shortcutLink.href = targetHref;
  document.head.appendChild(shortcutLink);

  const appleLink = document.createElement('link');
  appleLink.rel = 'apple-touch-icon';
  appleLink.href = targetHref;
  document.head.appendChild(appleLink);
}

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [brand, setBrand] = useState<BrandConfig>(DEFAULT_BRAND);

  const refreshBrand = useCallback(async () => {
    try {
      const cfg = await api.getBrandConfig();
      if (cfg) setBrand(cfg);
    } catch {
      // Keep default fallback silently if API unavailable
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getBrandConfig()
      .then((cfg) => {
        if (active && cfg) setBrand(cfg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const logoSrc = brand.logoImageUrl ? getImageUrl(brand.logoImageUrl) : '';
  const faviconSrc = brand.faviconImageUrl ? getImageUrl(brand.faviconImageUrl) : '';

  useEffect(() => {
    applyBrowserFavicon(faviconSrc);
  }, [faviconSrc]);

  return (
    <BrandContext.Provider value={{ brand, logoSrc, faviconSrc, refreshBrand }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand() {
  return useContext(BrandContext);
}
