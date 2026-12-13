/**
 * Tip stilleri (README §7.4). Ekranlar `fontSize`/`fontFamily` yazmaz; `text.tsx` bileşenlerini
 * kullanır. Renk stile değil yüzeye bağlıdır (`tone`), bu yüzden burada renk yok.
 */
import type { TextStyle } from 'react-native';

import { font } from './fonts';
import { fontSize } from './tokens';

export const type = {
  /** Oturum başlığı (gök şeridinde). */
  display: { fontFamily: font.anybody.wide.bold, fontSize: fontSize.display, lineHeight: 52 },
  /** Kayıt sayacı: eşit genişlikli rakam. */
  timer: {
    fontFamily: font.anybody.wide.semibold,
    fontSize: fontSize.timer,
    lineHeight: 72,
    fontVariant: ['tabular-nums'],
  },
  title: { fontFamily: font.anybody.normal.semibold, fontSize: fontSize.title, lineHeight: 30 },
  /** Düğme ve gezinme. */
  ui: { fontFamily: font.anybody.normal.regular, fontSize: fontSize.ui, lineHeight: 22 },
  /** Ana gezinme sekmesi: seçili sekme geniş kesit, diğerleri dar (çapraz geçişle, §7.4). */
  tab: { fontFamily: font.anybody.narrow.semibold, fontSize: fontSize.ui, lineHeight: 22 },
  tabSelected: { fontFamily: font.anybody.wide.semibold, fontSize: fontSize.ui, lineHeight: 22 },
  cardFront: { fontFamily: font.literata.regular, fontSize: fontSize.cardFront, lineHeight: 34 },
  question: { fontFamily: font.literata.regular, fontSize: fontSize.question, lineHeight: 30 },
  body: { fontFamily: font.literata.regular, fontSize: fontSize.body, lineHeight: 27 },
  bodyStrong: { fontFamily: font.literata.semibold, fontSize: fontSize.body, lineHeight: 27 },
  caption: { fontFamily: font.literata.italic, fontSize: fontSize.caption, lineHeight: 21 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

/**
 * Büyük yazı ayarında (font ölçeği > 1) sabit satır yüksekliği bırakılır. Android 14+ ölçeği
 * doğrusal değil: %200'de 17 sp yazı iki katına çıkarken 27 sp satır yüksekliği daha az büyür
 * ve harflerin üstü/altı kesilir (emülatörde görüldü). Fontun kendi satır aralığı kesmez.
 */
export function forFontScale<T extends TextStyle>(style: T, fontScale: number): T {
  if (fontScale <= 1 || style.lineHeight === undefined) return style;
  const { lineHeight: _drop, ...rest } = style;
  return rest as T;
}
