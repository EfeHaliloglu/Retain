/**
 * ADTS (AAC ham akışı) çerçeve ayrıştırma.
 *
 * "Akış" kayıt stratejisinde MediaRecorder tek bir `.aac` (ADTS) dosyasına kesintisiz yazar.
 * ADTS'de her çerçeve kendi başlığını taşır ve dosyanın sonunda bir dizin (moov atomu) yoktur;
 * bu yüzden kayıt sürerken dosyanın tamamlanmış çerçevelerini kesip ayrı parça dosyalarına
 * yazabiliriz. Uygulama çökse bile dosya son tam çerçeveye kadar okunabilir kalır.
 *
 * Saf mantık; Jest ile test edilir.
 */

/** ADTS örnekleme frekansı dizini → Hz (ISO/IEC 14496-3). */
const SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
] as const;

/** Her AAC-LC çerçevesi 1024 örnek taşır. */
export const SAMPLES_PER_FRAME = 1024;

export type AdtsHeader = {
  frameLength: number;
  sampleRate: number;
  channels: number;
};

/** `offset` konumunda geçerli bir ADTS başlığı varsa çözer, yoksa `null` döner. */
export function readHeader(buf: Uint8Array, offset: number): AdtsHeader | null {
  if (offset + 7 > buf.length) return null;
  const b0 = buf[offset];
  const b1 = buf[offset + 1];
  // 12 bit senkron sözcüğü 0xFFF ve "layer" alanı 00 olmalı.
  if (b0 !== 0xff || (b1 & 0xf6) !== 0xf0) return null;
  const b2 = buf[offset + 2];
  const b3 = buf[offset + 3];
  const b4 = buf[offset + 4];
  const b5 = buf[offset + 5];
  const srIndex = (b2 >> 2) & 0x0f;
  const sampleRate = SAMPLE_RATES[srIndex];
  if (sampleRate === undefined) return null;
  const channels = ((b2 & 0x01) << 2) | ((b3 >> 6) & 0x03);
  const frameLength = ((b3 & 0x03) << 11) | (b4 << 3) | ((b5 >> 5) & 0x07);
  const headerLength = (b1 & 0x01) === 1 ? 7 : 9; // protection_absent=1 → 7 bayt
  if (frameLength < headerLength) return null;
  return { frameLength, sampleRate, channels };
}

export type CompleteFrames = {
  /** Baştan itibaren tamamlanmış çerçevelerin toplam bayt sayısı (kesme noktası). */
  bytes: number;
  frames: number;
  /** Tamamlanmış çerçevelerin toplam süresi. */
  durationMs: number;
  sampleRate: number | null;
  /** Bozuk veri yüzünden atlanan bayt sayısı (normalde 0). */
  skippedBytes: number;
};

/**
 * Tampon başından itibaren yalnızca **tamamlanmış** çerçeveleri sayar.
 * Tampon bir çerçeve sınırında başlamalıdır. Yarım kalan son çerçeve dahil edilmez;
 * bir sonraki kesimde baştan okunur.
 */
export function completeFrames(buf: Uint8Array): CompleteFrames {
  let pos = 0;
  let frames = 0;
  let samples = 0;
  let sampleRate: number | null = null;
  let skippedBytes = 0;
  let lastComplete = 0;

  while (pos < buf.length) {
    const header = readHeader(buf, pos);
    if (header === null) {
      // Başlık okunamadı: ya tampon sonundayız (yarım başlık) ya da veri bozuk.
      if (buf.length - pos < 7) break;
      // Bozuk veri: bir sonraki senkron sözcüğünü ara.
      const next = findSync(buf, pos + 1);
      if (next === -1) break;
      skippedBytes += next - pos;
      pos = next;
      continue;
    }
    if (pos + header.frameLength > buf.length) break; // yarım çerçeve
    pos += header.frameLength;
    frames += 1;
    samples += SAMPLES_PER_FRAME;
    sampleRate = header.sampleRate;
    lastComplete = pos;
  }

  return {
    bytes: lastComplete,
    frames,
    durationMs: sampleRate ? (samples / sampleRate) * 1000 : 0,
    sampleRate,
    skippedBytes,
  };
}

function findSync(buf: Uint8Array, from: number): number {
  for (let i = from; i + 1 < buf.length; i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xf6) === 0xf0 && readHeader(buf, i) !== null) return i;
  }
  return -1;
}

/** Test ve araçlar için: verilen yük uzunluğunda geçerli bir ADTS çerçevesi üretir. */
export function makeFrame(payloadLength: number, sampleRate = 22050, channels = 1): Uint8Array {
  const srIndex = SAMPLE_RATES.indexOf(sampleRate as (typeof SAMPLE_RATES)[number]);
  if (srIndex < 0) throw new Error(`Desteklenmeyen örnekleme hızı: ${sampleRate}`);
  const frameLength = 7 + payloadLength;
  const f = new Uint8Array(frameLength);
  f[0] = 0xff;
  f[1] = 0xf1; // MPEG-4, layer 00, protection_absent=1
  f[2] = (1 << 6) | (srIndex << 2) | ((channels >> 2) & 0x01); // profile=LC(1)
  f[3] = ((channels & 0x03) << 6) | ((frameLength >> 11) & 0x03);
  f[4] = (frameLength >> 3) & 0xff;
  f[5] = ((frameLength & 0x07) << 5) | 0x1f;
  f[6] = 0xfc;
  for (let i = 7; i < frameLength; i++) f[i] = i & 0x7f;
  return f;
}
