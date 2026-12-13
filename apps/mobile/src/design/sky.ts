/**
 * Ana ekran göğünün renkleri (README §7.3): cihaz saatine göre dört palet arasında, sınırdan
 * önceki `BLEND_MINUTES` boyunca fark edilmeyecek kadar yavaş geçer. Saf fonksiyon; test edilir.
 */
import { contrastRatio } from './contrast';
import { color, skies, skyForHour, type SkyPalette } from './tokens';

export const BLEND_MINUTES = 45;

const ORDER = [skies.dawn, skies.noon, skies.afternoon, skies.evening] as const;

function next(p: SkyPalette): SkyPalette {
  return ORDER[(ORDER.indexOf(p as (typeof ORDER)[number]) + 1) % ORDER.length];
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`.toUpperCase();
}

/**
 * `text`: gradyanın iki ucunda daha iyi okunan renk (ink veya chalk). Geçiş penceresi dışında
 * AA (4,5:1); ikindi→akşam ve akşam→şafak geçişinin ortasında ara tonlar yüzünden en az 3:1
 * (WCAG büyük metin eşiği). Kural: gök üstünde doğrudan yalnızca büyük metin (`title` ve üstü)
 * durur; küçük metin dolgulu bir yüzeyde (hap düğme) olur.
 */
export type SkyColors = { top: string; horizon: string; text: string; palette: SkyPalette };

export function textOn(top: string, horizon: string): string {
  const score = (c: string) => Math.min(contrastRatio(c, top), contrastRatio(c, horizon));
  return score(color.ink) >= score(color.chalk) ? color.ink : color.chalk;
}

/** `minutesOfDay`: 0–1439 yerel saat. */
export function skyColorsAt(minutesOfDay: number): SkyColors {
  const m = ((minutesOfDay % 1440) + 1440) % 1440;
  const current = skyForHour(m / 60);
  const following = next(current);
  const boundary = following.fromHour * 60;
  const untilBoundary = (boundary - m + 1440) % 1440;
  const t = untilBoundary < BLEND_MINUTES ? 1 - untilBoundary / BLEND_MINUTES : 0;
  const top = mix(current.top, following.top, t);
  const horizon = mix(current.horizon, following.horizon, t);
  return { top, horizon, text: textOn(top, horizon), palette: t >= 0.5 ? following : current };
}

export function skyColorsFor(date: Date): SkyColors {
  return skyColorsAt(date.getHours() * 60 + date.getMinutes());
}
