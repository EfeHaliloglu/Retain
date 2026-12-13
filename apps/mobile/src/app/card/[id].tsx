import { useLocalSearchParams } from 'expo-router';

import { CardScreen } from '@/screens/card';

/** `/card/<id>`: kart düzenleme (S3). Oturumun Kartlar sekmesinde karta basılı tutunca açılır. */
export default function Card() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CardScreen id={id} />;
}
