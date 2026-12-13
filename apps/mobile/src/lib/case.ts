/**
 * Türkçe büyük/küçük harf (README §0 kural 7). `toLocaleUpperCase('tr-TR')` motorun yerel ayar
 * verisine bağlı; Hermes'te garanti değil. Bu yüzden Türkçeye özgü iki çift elle eşlenir:
 * i ↔ İ, ı ↔ I. Geri kalanı standart Unicode dönüşümüdür.
 */

export function upperTr(text: string): string {
  return text.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}

export function lowerTr(text: string): string {
  return text.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
}

/** Cümle düzeni: yalnızca ilk harf büyük ("istanbul" → "İstanbul"). */
export function capitalizeTr(text: string): string {
  const first = text.codePointAt(0);
  if (first === undefined) return text;
  const head = String.fromCodePoint(first);
  return upperTr(head) + text.slice(head.length);
}

/**
 * Arama için katlama: büyük/küçük ve Türkçe i'ler eşitlenir, aksanlar korunur
 * ("IŞIK", "ışık", "Işık" aynı; "ç" ile "c" farklı).
 */
export function foldTr(text: string): string {
  return lowerTr(text).normalize('NFC');
}
