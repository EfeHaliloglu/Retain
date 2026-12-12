/**
 * Tasarım token'ları (README §7.3, §7.5). Ekranlarda yalnızca buradaki anlamsal adlar kullanılır.
 * Faz 3'te tip ölçeği, hareket ve saat gökleriyle tamamlanacak; şimdilik Faz 0 test ekranının
 * ihtiyacı kadarı var.
 */

export const color = {
  sky: { zenith: '#7FA8D8', horizon: '#DCE8F1' },
  night: { rim: '#1A2A4A', base: '#0E1830' },
  ink: '#13213A',
  chalk: '#E6EDF5',
  chalkMuted: '#9AA9C0',
  dew: '#9FE6D8',
  lamp: '#F3B13F',
  alarm: '#EF6F82',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { slab: 6, pill: 999, sheet: 28 } as const;

export const fontSize = { caption: 14, ui: 16, body: 17, title: 24, timer: 48 } as const;
