/**
 * Bütün token metin/zemin çiftlerinin WCAG AA raporu (README §7.3). Geçemeyen çift varsa çıkış 1.
 * Kullanım (apps/mobile içinden): node scripts/check_contrast.mts
 * Node 23.6+ TypeScript'i doğrudan çalıştırır; aynı denetim `npm test` içinde de koşar.
 */
import { AA_NORMAL, contrastRatio, pairs } from '../src/design/contrast.ts';

let failed = 0;
for (const p of pairs()) {
  const ratio = contrastRatio(p.fg, p.background);
  const ok = ratio >= AA_NORMAL;
  if (!ok) failed++;
  const label = `${p.text} (${p.fg}) / ${p.bg} (${p.background})`;
  console.log(`${ok ? 'geçti ' : 'KALDI '} ${ratio.toFixed(2).padStart(5)}:1  ${label}`);
}
console.log(failed ? `\n${failed} çift AA'nın altında.` : '\nBütün çiftler AA geçiyor.');
process.exit(failed ? 1 : 0);
