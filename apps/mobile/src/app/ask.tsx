import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import type { AskScope } from '@/features/ask/store';
import { AskScreen } from '@/screens/ask';

/** `/ask?session=<id>` ya da bütün ders için `/ask?course=<id>` (S11). */
export default function Ask() {
  const { course, session } = useLocalSearchParams<{ course?: string; session?: string }>();
  const scope = useMemo<AskScope>(
    () => (session ? { kind: 'session', id: session } : { kind: 'course', id: course ?? '' }),
    [course, session],
  );
  return <AskScreen key={`${scope.kind}:${scope.id}`} scope={scope} />;
}
