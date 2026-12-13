import { useLocalSearchParams } from 'expo-router';

import { SessionScreen } from '@/screens/session';

export default function SessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SessionScreen id={id} />;
}
