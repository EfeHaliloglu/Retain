/** Sunucu adresi ve cihaz token'ı: yalnızca `expo-secure-store`'da (README §8.1). */
import * as SecureStore from 'expo-secure-store';

import type { Connection } from '@/api/client';

const URL_KEY = 'retain.server_url';
const TOKEN_KEY = 'retain.device_token';

export async function loadConnection(): Promise<Connection | null> {
  const [baseUrl, token] = await Promise.all([SecureStore.getItemAsync(URL_KEY), SecureStore.getItemAsync(TOKEN_KEY)]);
  return baseUrl && token ? { baseUrl, token } : null;
}

export async function saveConnection(conn: Connection): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, conn.token);
  await SecureStore.setItemAsync(URL_KEY, conn.baseUrl);
}

export async function clearConnection(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(URL_KEY), SecureStore.deleteItemAsync(TOKEN_KEY)]);
}
