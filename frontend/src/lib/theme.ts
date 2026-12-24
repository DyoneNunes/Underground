import type { CSSProperties } from 'react';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Validates and normalizes a 6-digit hex color string.
 */
export function sanitizeHexColor(hex?: string | null, fallback = '#C41E3A'): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

const DARK_INK_LUMINANCE = 0.0033;
const LIGHT_INK_LUMINANCE = 0.8385;

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** WCAG relative luminance of a validated 6-digit hex color. */
function getLuminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const LIGHT_INK = '#F2ECE2';
/** Luminance of --bg-surface-2, the lightest surface accent text usually sits on. */
const SURFACE_LUMINANCE = getLuminance('#181615');

const contrastOnSurface = (hex: string) =>
  (getLuminance(hex) + 0.05) / (SURFACE_LUMINANCE + 0.05);

/**
 * The site is always dark, so a dark accent would vanish on it. Colors that already
 * show up are kept as chosen; black and dark grays become the light ink, and dark
 * hues are lightened just enough to read as text.
 */
export function getVisibleAccent(accentColor?: string | null): string {
  const accent = sanitizeHexColor(accentColor);
  if (contrastOnSurface(accent) >= 3) return accent;

  const rgb = toRgb(accent);
  if (Math.max(...rgb) - Math.min(...rgb) < 24) return LIGHT_INK;

  const ink = toRgb(LIGHT_INK);
  for (let mix = 0.05; mix < 1; mix += 0.05) {
    const lifted = `#${rgb
      .map((v, i) => Math.round(v + (ink[i] - v) * mix).toString(16).padStart(2, '0'))
      .join('')}`;
    if (contrastOnSurface(lifted) >= 4.5) return lifted;
  }
  return LIGHT_INK;
}

/**
 * Picks dark or light ink for contrast on top of the given color.
 */
export function getContrastInk(hex: string): '#0C0B0A' | '#F2ECE2' {
  const luminance = getLuminance(sanitizeHexColor(hex));
  // Contrast ratio against each ink: (lighter + 0.05) / (darker + 0.05)
  const onDark = (luminance + 0.05) / (DARK_INK_LUMINANCE + 0.05);
  const onLight = (LIGHT_INK_LUMINANCE + 0.05) / (luminance + 0.05);
  return onDark >= onLight ? '#0C0B0A' : '#F2ECE2';
}

/**
 * Converts a validated 6-digit hex color to an rgba() CSS value.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const safe = sanitizeHexColor(hex);
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

/**
 * Strips leading emoji / pictograph characters from CMS badge strings
 * while keeping the underlying label intact.
 */
export function stripLeadingEmoji(text?: string | null): string {
  if (!text) return '';
  const trimmed = text.trim();
  const stripped = trimmed
    .replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\u20E3\s]+/gu, '')
    .trim();
  return stripped || trimmed;
}

/**
 * Generates CSS custom properties for a unit's pigment accent and contrast ink.
 */
export function getSiteThemeVars(accentColor?: string | null): CSSProperties {
  const accent = getVisibleAccent(accentColor);
  const ink = getContrastInk(accent);
  const soft = hexToRgba(accent, 0.12);
  const border = hexToRgba(accent, 0.38);

  return {
    '--site-accent': accent,
    '--site-accent-ink': ink,
    '--site-accent-soft': soft,
    '--site-accent-border': border,
  } as CSSProperties;
}

/** Formats a stored calendar day. Days are saved as UTC midnight: local time would show the day before. */
export function formatDay(date: string): string {
  return new Date(date).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

/**
 * Formats playback duration/position as mm:ss safely.
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
