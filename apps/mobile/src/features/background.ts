/**
 * Arka plan işleri (Faz 4.3, 4.5): eşleşme varken yükleme kuyruğu çalışır ve senkron tetiklenir.
 * Kök düzende bir kez `useBackgroundWork()` çağrılır; ekranlar kuyruğa `useUploads` ile ulaşır.
 *
 * Bağlantı: sunucu çoğu zaman aynı Wi-Fi'da (LAN) olduğu için yalnızca `isConnected`'a bakılır;
 * `isInternetReachable` internetsiz bir ağda yanlışlıkla "çevrimdışı" derdi.
 */
import * as Network from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { db } from '@/db/client';
import { maybeAutoBackup } from '@/features/backup/review-state';
import { syncNow } from '@/features/sync/pull';
import { UploadRunner } from '@/features/upload/runner';
import { createTransport } from '@/features/upload/transport';
import type { AnyDb } from '@/features/sync/apply';
import { createLogger } from '@/lib/logger';
import { useConnection } from '@/state/connection';

const log = createLogger('background');

type Uploads = {
  runner: UploadRunner | null;
  /** Kuyruk her değiştiğinde artar; ilerleme gösteren ekranlar buna abone olur. */
  tick: number;
  /** Son senkron hata verdiyse (arşivde ince not). */
  syncFailed: boolean;
};

export const useUploads = create<Uploads>(() => ({
  runner: null,
  tick: 0,
  syncFailed: false,
}));

export const localDb = db as unknown as AnyDb;

/** Senkronu çalıştırır; hata kullanıcıya ince bir notla yansır, akışı durdurmaz. */
export async function syncInBackground(): Promise<void> {
  const api = useConnection.getState().api;
  if (!api) return;
  try {
    await syncNow(api, localDb);
    useUploads.setState({ syncFailed: false });
    void maybeAutoBackup(api, localDb).catch((e) => log.warn('otomatik yedek başarısız', e));
  } catch (e) {
    log.warn('senkron başarısız', e);
    useUploads.setState({ syncFailed: true });
  }
}

export function useBackgroundWork(): void {
  const api = useConnection((s) => s.api);
  const conn = useConnection((s) => s.conn);

  useEffect(() => {
    if (!api || !conn) return;
    const runner = new UploadRunner(localDb, createTransport(api, conn));
    const unsub = runner.subscribe(() => useUploads.setState((s) => ({ tick: s.tick + 1 })));
    useUploads.setState({ runner });
    void runner.start();
    void syncInBackground();

    const online = (s: Network.NetworkState) => s.isConnected !== false;
    void Network.getNetworkStateAsync().then(
      (s) => runner.setOnline(online(s)),
      () => {},
    );
    const net = Network.addNetworkStateListener((s) => {
      const on = online(s);
      void runner.setOnline(on);
      if (on) void syncInBackground();
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void runner.pump();
      void syncInBackground();
    });

    return () => {
      runner.stop();
      unsub();
      net.remove();
      app.remove();
      useUploads.setState({ runner: null });
    };
  }, [api, conn]);
}
