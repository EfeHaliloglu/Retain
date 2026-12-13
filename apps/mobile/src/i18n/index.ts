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
export type { Strings };
