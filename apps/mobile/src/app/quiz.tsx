import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { QuizScreen, type QuizScope } from '@/screens/quiz';

/** `/quiz?session=<id>` ya da karma test için `/quiz?course=<id>` (S5). */
export default function Quiz() {
  const { course, session } = useLocalSearchParams<{ course?: string; session?: string }>();
  const scope = useMemo<QuizScope>(
    () => (session ? { kind: 'session', id: session } : { kind: 'course', id: course ?? '' }),
    [course, session],
  );
  return <QuizScreen key={`${scope.kind}:${scope.id}`} scope={scope} />;
}
