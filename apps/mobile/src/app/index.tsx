import { Redirect } from 'expo-router';

import { ArchiveScreen } from '@/screens/archive';
import { useConnection } from '@/state/connection';

// Kayıt ekranı (Faz 5) gelene kadar açılış ekranı arşivdir.
export default function Index() {
  const status = useConnection((s) => s.status);
  if (status === 'unpaired') return <Redirect href="/pair" />;
  return <ArchiveScreen />;
}
