/**
 * Tasarım token'ları (README §7.3–7.6). Ekranlarda yalnızca buradaki anlamsal adlar kullanılır;
 * hex renk, font ailesi ve sayısal boşluk bu klasör dışında yazılmaz (Faz 3.9 lint kuralı).
 * Her metin/zemin çifti `contrast.ts` ile WCAG AA'ya göre denetlenir.
 */

export const color = {
  sky: { zenith: '#7FA8D8', horizon: '#DCE8F1' },
  /** `glow`: levha üst kenarındaki 1 dp ışık ve ufuk çizgisi (üstünde metin durmaz). */
  night: { rim: '#1A2A4A', base: '#0E1830', glow: '#2E4470' },
  /** Gök üstündeki metin. */
  ink: '#13213A',
  /** Gece üstündeki ana metin (soğuk beyaz). */
  chalk: '#E6EDF5',
  chalkMuted: '#9AA9C0',
  /** Zemindeki etkileşim: odak, seçim, doğru cevap. */
  dew: '#9FE6D8',
  /** Dikkat: canlı kayıt halesi, vadesi gelmiş kart, yanlış cevap. */
  lamp: '#F3B13F',
  /** Yalnızca sistem hataları. */
  alarm: '#EF6F82',
} as const;

export type SkyName = 'dawn' | 'noon' | 'afternoon' | 'evening';

export type SkyPalette = {
  name: SkyName;
  /** Başlangıç saati (dahil), yerel saat. */
  fromHour: number;
  top: string;
  horizon: string;
  /** Bu göğün üstündeki metin rengi: gradyanın iki ucunda da AA geçer. */
  text: string;
};

/**
 * Saat gökleri (README §7.3): oturum başlığı şeridi, kart kenarı ve arşiv katmanı.
 * Akşam ufku README'deki `#C98B7A` iken kontrast denetiminden geçmedi (üst uç koyu olduğu için
 * metin `chalk`; `chalk` bu ufukta 2,39:1). Aynı tonun koyusu `#9F5541` (4,62:1) kullanılıyor.
 */
export const skies: Record<SkyName, SkyPalette> = {
  dawn: { name: 'dawn', fromHour: 5, top: '#C9D6EA', horizon: '#F2C7B8', text: color.ink },
  noon: { name: 'noon', fromHour: 10, top: '#8FB6E0', horizon: '#D7E6F2', text: color.ink },
  afternoon: { name: 'afternoon', fromHour: 15, top: '#9DB4D6', horizon: '#E8B77A', text: color.ink },
  evening: { name: 'evening', fromHour: 19, top: '#4E4F86', horizon: '#9F5541', text: color.chalk },
};

/** 05–10 şafak, 10–15 öğle, 15–19 ikindi, 19–05 akşam. */
export function skyForHour(hour: number): SkyPalette {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 10) return skies.dawn;
  if (h >= 10 && h < 15) return skies.noon;
  if (h >= 15 && h < 19) return skies.afternoon;
  return skies.evening;
}

export function skyForDate(date: Date): SkyPalette {
  return skyForHour(date.getHours());
}

/** 4 dp ızgarası. Ara değer gerekirse en yakın adım kullanılır. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** README §7.5: levha 6, alt sayfa üst köşeleri 28, gökteki nesneler tam daire/hap. */
export const radius = { slab: 6, sheet: 28, pill: 999 } as const;

/**
 * Kart levhasının üst kenarındaki saat göğü şeridi ve ışık çizgisi (gölge yerine). `layerGap`: üst
 * üste duran arşiv katmanları arasındaki zemin çizgisi.
 */
export const slab = { skyStripe: 10, rimLight: 1, archiveMinHeight: 56, layerGap: 2 } as const;

/** Klasik tip ölçeği (dp, README §7.4). Stiller `type.ts`'te. */
export const fontSize = {
  caption: 14,
  ui: 16,
  body: 17,
  title: 24,
  cardFront: 24,
  /** Mini test sorusu (README §8.8). */
  question: 21,
  display: 48,
  timer: 72,
} as const;

/** Satır uzunluğu sınırı (~70 karakter, `body` boyutunda). */
export const measure = { maxWidth: 560 } as const;

/** Dokunma hedefi alt sınırı (README §7.11). */
export const touch = { min: 48 } as const;

/** Ufuk yüksekliği: ekranın üstten bu oranı gök (README §7.6). */
export const horizon = { record: 0.68, archive: 0.45, study: 0.18 } as const;
export type HorizonStop = keyof typeof horizon;
