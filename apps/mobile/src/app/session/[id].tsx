import { useLocalSearchParams } from 'expo-router';

import { SessionScreen } from '@/screens/session';

/** `/session/<id>`; `?at=<ms>` dökümü o anda açar (Derse sor atıfı). */
export default function SessionRoute() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: string }>();
  const ms = at ? Number(at) : NaN;
  return <SessionScreen id={id} at={Number.isFinite(ms) ? ms : undefined} />;
}
