/**
 * Sunucu bağlantısı durumu (zustand). Ekranlar `useConnection` ile okur; `api` eşleşmeden sonra
 * hazırdır. Token durumda tutulur ama hiçbir yerde gösterilmez veya günlüğe yazılmaz.
 */
import { create } from 'zustand';

import { createApi, type Api, type Connection } from '@/api/client';
import { clearConnection, loadConnection, saveConnection } from '@/features/pairing/credentials';
import { verify, type Me } from '@/features/pairing/pairing';

type State = {
  status: 'loading' | 'unpaired' | 'paired';
  baseUrl: string | null;
  api: Api | null;
  me: Me | null;
  hydrate: () => Promise<void>;
  /** Doğrular, kaydeder ve bağlanır. Hata `PairingError` olarak fırlar. */
  pair: (conn: Connection) => Promise<Me>;
  unpair: () => Promise<void>;
};

export const useConnection = create<State>((set) => ({
  status: 'loading',
  baseUrl: null,
  api: null,
  me: null,
  async hydrate() {
    const conn = await loadConnection().catch(() => null);
    set(
      conn
        ? { status: 'paired', baseUrl: conn.baseUrl, api: createApi(conn) }
        : { status: 'unpaired', baseUrl: null, api: null },
    );
  },
  async pair(conn) {
    const me = await verify(conn);
    await saveConnection(conn);
    set({ status: 'paired', baseUrl: conn.baseUrl, api: createApi(conn), me });
    return me;
  },
  async unpair() {
    await clearConnection();
    set({ status: 'unpaired', baseUrl: null, api: null, me: null });
  },
}));
