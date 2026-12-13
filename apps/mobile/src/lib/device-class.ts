/**
 * Cihaz sınıfı (README §6.9): ilk açılışta RAM ve `PixelRatio` ile ölçülür. Düşük sınıfta gök
 * statik gradyan olur, bulut ve yoğuşma basitleşir; kayıt ve çalışma hiç etkilenmez.
 */
import * as Device from 'expo-device';
import { PixelRatio } from 'react-native';

export type DeviceClass = 'low' | 'normal';

const GiB = 1024 ** 3;

export function classify(ramBytes: number | null, pixelRatio: number): DeviceClass {
  if (ramBytes === null) return 'normal'; // bilinmiyorsa kısma
  if (ramBytes < 3.5 * GiB) return 'low';
  // Çok yoğun ekran, orta RAM: her karede çizilecek piksel çok.
  if (pixelRatio >= 3.5 && ramBytes < 6 * GiB) return 'low';
  return 'normal';
}

let cached: DeviceClass | null = null;

export function deviceClass(): DeviceClass {
  cached ??= classify(Device.totalMemory, PixelRatio.get());
  return cached;
}
