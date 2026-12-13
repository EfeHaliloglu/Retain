/**
 * UUIDv7 (RFC 9562), sunucudaki `app/ids.py` ile aynı yöntem: aynı milisaniyede `rand_a` 12 bitlik
 * sayaçtır, böylece telefonda art arda üretilen kimlikler kesin artan sıradadır (§6.2 yöntem 1).
 * Rastgelelik `expo-crypto`'dan gelir (Hermes'te `crypto.getRandomValues` yok); testte değiştirilir.
 */
import { getRandomBytes } from 'expo-crypto';

type RandomBytes = (n: number) => Uint8Array;

let random: RandomBytes = getRandomBytes;
let lastMs = -1;
let counter = 0;

/** Yalnızca testler için. */
export function setRandomSource(fn: RandomBytes): void {
  random = fn;
}

export function resetUuid7State(): void {
  lastMs = -1;
  counter = 0;
}

function hex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function uuid7(nowMs: number = Date.now()): string {
  let ms = Math.floor(nowMs);
  if (ms <= lastMs) {
    counter += 1;
    if (counter > 0x0fff) {
      lastMs += 1;
      counter = 0;
    }
    ms = lastMs;
  } else {
    lastMs = ms;
    const r = random(2);
    counter = ((r[0] << 8) | r[1]) & 0x01ff; // sayaca taşma payı bırak
  }

  const b = new Uint8Array(16);
  // 48 bit zaman damgası (büyük uçlu). 2^48 ms ~ 8900 yıl; JS sayısı güvenle taşır.
  let t = ms;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = 0x70 | ((counter >> 8) & 0x0f);
  b[7] = counter & 0xff;
  const tail = random(8);
  b.set(tail, 8);
  b[8] = 0x80 | (b[8] & 0x3f);

  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** UUIDv7'nin zaman damgası (ms). */
export function uuid7Time(id: string): number {
  return parseInt(id.replace(/-/g, '').slice(0, 12), 16);
}
