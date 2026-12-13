/**
 * WCAG 2.x kontrast hesabı ve uygulamadaki bütün metin/zemin çiftleri (README §7.3 kuralı).
 * `scripts/check_contrast.ts` raporu buradan üretir; `contrast.test.ts` kalite kapısıdır.
 */
import { color, skies } from './tokens.ts';

export const AA_NORMAL = 4.5;

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`geçersiz renk: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export type Pair = { text: string; bg: string; fg: string; background: string };

/** Ekranlarda gerçekten yan yana gelen çiftler. Yeni bir metin/zemin birleşimi buraya eklenir. */
export function pairs(): Pair[] {
  const out: Pair[] = [];
  const add = (text: string, fg: string, bg: string, background: string) =>
    out.push({ text, fg, bg, background });

  for (const [name, bg] of Object.entries(color.sky)) add('ink', color.ink, `sky.${name}`, bg);
  for (const [name, bg] of Object.entries(color.night).filter(([n]) => n !== 'glow')) {
    for (const t of ['chalk', 'chalkMuted', 'dew', 'lamp', 'alarm'] as const) {
      add(t, color[t], `night.${name}`, bg);
    }
  }
  // Dolgulu düğme ve rozetler: koyu metin açık dolgu üstünde.
  for (const fill of ['dew', 'lamp', 'alarm'] as const) add('ink', color.ink, fill, color[fill]);
  // Saat gökleri: metin gradyanın her iki ucunda da okunmalı.
  for (const sky of Object.values(skies)) {
    add(`skies.${sky.name}.text`, sky.text, `skies.${sky.name}.top`, sky.top);
    add(`skies.${sky.name}.text`, sky.text, `skies.${sky.name}.horizon`, sky.horizon);
  }
  return out;
}

export function failures(min = AA_NORMAL): (Pair & { ratio: number })[] {
  return pairs()
    .map((p) => ({ ...p, ratio: contrastRatio(p.fg, p.background) }))
    .filter((p) => p.ratio < min);
}
