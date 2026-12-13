/**
 * Büyük başlıklar (Anybody geniş, 800) dar ekranda uzun bir kelimeyi ortasından bölebilir
 * ("Tasarım vit / rini"). `Display`, satırlardan biri kelime ortasında bitiyorsa yazıyı
 * bu adımlarla küçültür; en küçük adım `title` boyutuna yakındır.
 */
export const FIT_STEPS = [1, 0.86, 0.74, 0.64, 0.55] as const;

/** Satır sonu bir boşlukta değil de harfin ortasında mı? (Son satır sayılmaz.) */
export function splitsWord(lines: readonly { text: string }[]): boolean {
  for (let i = 0; i < lines.length - 1; i++) {
    const end = lines[i].text;
    const next = lines[i + 1].text;
    if (!/[\s\-–]$/.test(end) && /^\S/.test(next) && /\S$/.test(end)) return true;
  }
  return false;
}
