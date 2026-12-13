/**
 * Arayüz dili (README §6.9): cihaz dili Türkçeyse Türkçe, değilse İngilizce. Açılışta bir kez
 * seçilir; ekranlar metni yalnızca buradan alır: `import { strings } from '@/i18n'`.
 */
import { getLocales } from 'expo-localization';

import { en } from './en';
import { tr } from './tr';
import type { Strings } from './types';

export type Lang = 'tr' | 'en';

export function pickLang(languageCodes: (string | null | undefined)[]): Lang {
  return languageCodes[0]?.toLowerCase() === 'tr' ? 'tr' : 'en';
}

function deviceLang(): Lang {
  try {
    return pickLang(getLocales().map((l) => l.languageCode));
  } catch {
    return 'tr';
  }
}

export const lang: Lang = deviceLang();
export const strings: Strings = lang === 'tr' ? tr : en;

/** Yüzde, dile göre: Türkçe `%35`, İngilizce `35%`. */
export function formatPercent(ratio: number, l: Lang = lang): string {
  const n = Math.round(ratio * 100);
  return l === 'tr' ? `%${n}` : `${n}%`;
}
/** Ondalık sayı, dile göre: Türkçe `1,5`, İngilizce `1.5`. */
export function formatNumber(n: number, l: Lang = lang): string {
  return l === 'tr' ? String(n).replace('.', ',') : String(n);
}

/** `{ad}` yer tutucularını doldurur: `fill(strings.archive.cards, { n: 12 })`. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** "12 Aralık" / "12 December"; yıl bu yıl değilse eklenir. */
export function formatDay(d: Date, l: Lang = lang, now = new Date()): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(l === 'tr' ? 'tr-TR' : 'en-GB', opts);
}

/** Süre: `04:12` ya da `1:04:12`. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export type { Strings };
