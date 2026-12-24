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

/**
 * Computes WCAG relative luminance and picks dark or light ink for contrast.
 */
export function getContrastInk(hex: string): '#0C0B0A' | '#F2ECE2' {
  const safe = sanitizeHexColor(hex);
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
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
  const accent = sanitizeHexColor(accentColor);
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
