import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import type { Scope } from '@/features/study/store';
import { StudyScreen } from '@/screens/study';

/** `/study`, `/study?course=<id>` ya da `/study?session=<id>`. */
export default function Study() {
  const { course, session } = useLocalSearchParams<{ course?: string; session?: string }>();
  const scope = useMemo<Scope>(
    () =>
      session ? { kind: 'session', id: session } : course ? { kind: 'course', id: course } : { kind: 'all' },
    [course, session],
  );
  return <StudyScreen key={`${scope.kind}:${session ?? course ?? ''}`} scope={scope} />;
}
