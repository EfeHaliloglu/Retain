/**
 * Hareket ayarları (README §7.6). Bütün süreler ve yaylar buradan gelir.
 * Azaltılmış hareket açıksa ufuk geçişi kısa çapraz geçişe, yoğuşma basit belirmeye döner,
 * bulutlar durur (`useReducedMotion`).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

export const spring = {
  /** Ufuk yüksekliği sekme değişince bu yayla yeni değere gider. */
  horizon: { damping: 18, stiffness: 140, mass: 1 },
  /** Kart çevirme (~380 ms'de oturur). */
  cardFlip: { damping: 20, stiffness: 180, mass: 1 },
} as const;

export const duration = {
  /** Sekme yazısı: dar ve geniş kesit arası çapraz geçiş. */
  tabCrossfade: 180,
  /** Azaltılmış harekette ufuk geçişinin yerine geçen çapraz geçiş. */
  reducedCrossfade: 150,
  cardFlip: 380,
  /** Yoğuşma: bulutlar koyulaşır, sonra damlalar düşer; toplam üst sınır. */
  cloudsDarken: 600,
  condensationMax: 2200,
  /** Güneş halesi ses seviyesini bu yumuşatmayla izler. */
  sunHaloSmoothing: 100,
  /** Bulut akışı: bu sürede ekran genişliğinin `cloudDriftFraction` kadarı. */
  cloudDrift: 90_000,
} as const;

export const motion = {
  cardPerspective: 1200,
  condensationMaxDrops: 24,
  cloudDriftFraction: 1 / 5,
  /** Kart derecelendirme kaydırma eşiği (dp). */
  swipeThreshold: 96,
} as const;

// Uygulama içi "Azaltılmış hareket" ayarı (README §8.10): sistem ayarına ek olarak zorlar.
let forced = false;
const listeners = new Set<() => void>();

export function setForceReducedMotion(value: boolean): void {
  if (forced === value) return;
  forced = value;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Sistem "animasyonları kaldır" ayarını ve uygulama içi ayarı izler. */
export function useReducedMotion(): boolean {
  const force = useSyncExternalStore(subscribe, () => forced);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduced(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced || force;
}
