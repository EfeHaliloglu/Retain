/**
 * Dosyanın SHA-256'sı parça parça (sunucu yüklemeyi bununla doğrular, §6.4). Bütün dosya belleğe
 * alınmaz: 1 MB okunur, özete eklenir, bırakılır; 2 GB'lık telefonda 200 MB'lık ders kaydı da olur.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export const HASH_CHUNK = 1024 * 1024;

/** `read(n)` en çok `n` bayt döner; dosya bitince boş dizi. */
export async function sha256Hex(
  read: (n: number) => Uint8Array | Promise<Uint8Array>,
  onProgress?: (bytes: number) => void,
): Promise<string> {
  const h = sha256.create();
  let total = 0;
  for (;;) {
    const chunk = await read(HASH_CHUNK);
    if (chunk.length === 0) break;
    h.update(chunk);
    total += chunk.length;
    onProgress?.(total);
    // Büyük dosyada arayüz donmasın: her parçadan sonra olay döngüsüne dön.
    await new Promise((r) => setTimeout(r, 0));
  }
  return bytesToHex(h.digest());
}
