/**
 * Uygulama simgesi ve açılış ekranı üreticisi (README §7.8, Faz 8.6).
 *
 * Tasarım:
 * - Yatay olarak ikiye bölünmüş bir daire: üst yarı `sky.zenith` (#7FA8D8) → `sky.horizon` (#DCE8F1),
 *   alt yarı `night.base` (#0E1830), ufuk çizgisinin tam üstünde tek bir `dew` (#9FE6D8) damlası.
 * - Android adaptive icon: arka plan gök/gece bölünmesi, ön plan güvenli bölgede damla,
 *   monochrome katman Android 13+ temalı simgeler için tek renk beyaz.
 *
 * Çalıştırma: `node scripts/make-icons.mjs` (apps/mobile içinden).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '../assets/images');

const C = {
  skyTop: '#7FA8D8',
  skyHorizon: '#DCE8F1',
  nightBase: '#0E1830',
  nightGlow: '#2E4470',
  dew: '#9FE6D8',
};

/** Ufuk çizgisi (y = 512) üstünde oturan tek damla yolu (1024×1024 uzayında). */
const DROP_PATH =
  'M 512 248 C 512 248 408 386 408 446 A 104 104 0 0 0 616 446 C 616 386 512 248 512 248 Z';

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.skyTop}" />
      <stop offset="100%" stop-color="${C.skyHorizon}" />
    </linearGradient>
    <clipPath id="disc">
      <circle cx="512" cy="512" r="420" />
    </clipPath>
  </defs>
  <rect width="1024" height="1024" fill="${C.nightBase}" />
  <g clip-path="url(#disc)">
    <rect x="92" y="92" width="840" height="420" fill="url(#sky)" />
    <rect x="92" y="512" width="840" height="420" fill="${C.nightBase}" />
    <line x1="92" y1="512" x2="932" y2="512" stroke="${C.nightGlow}" stroke-width="6" />
  </g>
  <circle cx="512" cy="512" r="420" fill="none" stroke="${C.nightGlow}" stroke-width="4" />
  <path d="${DROP_PATH}" fill="${C.dew}" />
</svg>`;

const ADAPTIVE_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.skyTop}" />
      <stop offset="100%" stop-color="${C.skyHorizon}" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="1024" height="512" fill="url(#sky)" />
  <rect x="0" y="512" width="1024" height="512" fill="${C.nightBase}" />
  <line x1="0" y1="512" x2="1024" y2="512" stroke="${C.nightGlow}" stroke-width="6" />
</svg>`;

const ADAPTIVE_FG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <path d="${DROP_PATH}" fill="${C.dew}" />
</svg>`;

const ADAPTIVE_MONO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <line x1="256" y1="540" x2="768" y2="540" stroke="#FFFFFF" stroke-width="24" stroke-linecap="round" />
  <path d="${DROP_PATH}" fill="#FFFFFF" />
</svg>`;

const SPLASH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.skyTop}" />
      <stop offset="100%" stop-color="${C.skyHorizon}" />
    </linearGradient>
    <clipPath id="disc">
      <circle cx="512" cy="512" r="440" />
    </clipPath>
  </defs>
  <g clip-path="url(#disc)">
    <rect x="72" y="72" width="880" height="440" fill="url(#sky)" />
    <rect x="72" y="512" width="880" height="440" fill="${C.nightBase}" />
    <line x1="72" y1="512" x2="952" y2="512" stroke="${C.nightGlow}" stroke-width="8" />
  </g>
  <circle cx="512" cy="512" r="440" fill="none" stroke="${C.nightGlow}" stroke-width="6" />
  <path d="${DROP_PATH}" fill="${C.dew}" />
</svg>`;

async function render(svg, filename, size) {
  const dest = resolve(OUT_DIR, filename);
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(dest);
  console.log(`wrote ${filename} (${size}x${size})`);
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(resolve(OUT_DIR, 'icon.svg'), ICON_SVG, 'utf8');
  await render(ICON_SVG, 'icon.png', 1024);
  await render(ADAPTIVE_BG_SVG, 'android-icon-background.png', 1024);
  await render(ADAPTIVE_FG_SVG, 'android-icon-foreground.png', 1024);
  await render(ADAPTIVE_MONO_SVG, 'android-icon-monochrome.png', 1024);
  await render(SPLASH_SVG, 'splash-icon.png', 512);
  await render(ICON_SVG, 'favicon.png', 48);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
