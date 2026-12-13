/**
 * Statik font kesitleri (README §7.4; `scripts/make-fonts.py` üretir). Her kesit kendi ailesidir:
 * Android'de özel fontla `fontWeight` güvenilir değil, kesit `fontFamily` adıyla seçilir.
 * Yükleme `useFonts(fontAssets)` ile kök düzende, açılış ekranı açıkken yapılır.
 */

export const font = {
  anybody: {
    narrow: { regular: 'Anybody-W75-400', semibold: 'Anybody-W75-600', bold: 'Anybody-W75-800' },
    normal: { regular: 'Anybody-W100-400', semibold: 'Anybody-W100-600', bold: 'Anybody-W100-800' },
    wide: { regular: 'Anybody-W130-400', semibold: 'Anybody-W130-600', bold: 'Anybody-W130-800' },
  },
  literata: { regular: 'Literata-400', semibold: 'Literata-600', italic: 'Literata-400-Italic' },
} as const;

// Metro varlıkları `require` ile alır.
export const fontAssets = {
  'Anybody-W75-400': require('../../assets/fonts/Anybody-W75-400.ttf'),
  'Anybody-W75-600': require('../../assets/fonts/Anybody-W75-600.ttf'),
  'Anybody-W75-800': require('../../assets/fonts/Anybody-W75-800.ttf'),
  'Anybody-W100-400': require('../../assets/fonts/Anybody-W100-400.ttf'),
  'Anybody-W100-600': require('../../assets/fonts/Anybody-W100-600.ttf'),
  'Anybody-W100-800': require('../../assets/fonts/Anybody-W100-800.ttf'),
  'Anybody-W130-400': require('../../assets/fonts/Anybody-W130-400.ttf'),
  'Anybody-W130-600': require('../../assets/fonts/Anybody-W130-600.ttf'),
  'Anybody-W130-800': require('../../assets/fonts/Anybody-W130-800.ttf'),
  'Literata-400': require('../../assets/fonts/Literata-400.ttf'),
  'Literata-600': require('../../assets/fonts/Literata-600.ttf'),
  'Literata-400-Italic': require('../../assets/fonts/Literata-400-Italic.ttf'),
} as const;

export type FontName = keyof typeof fontAssets;
