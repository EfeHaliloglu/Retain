import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { QuizScreen, type QuizScope } from '@/screens/quiz';

/**
 * `/quiz?session=<id>` ya da karma sınav (S5): `/quiz?course=<id>&sessions=<a,b>&count=15`.
 * `sessions` verilmezse dersin bütün oturumları.
 */
export default function Quiz() {
  const { course, session, sessions, count } = useLocalSearchParams<{
    course?: string;
    session?: string;
    sessions?: string;
    count?: string;
  }>();
  const scope = useMemo<QuizScope>(() => {
    if (session) return { kind: 'session', id: session };
    const n = Number(count);
    return {
      kind: 'course',
      id: course ?? '',
      sessions: sessions ? sessions.split(',').filter(Boolean) : undefined,
      count: Number.isFinite(n) && n > 0 ? n : undefined,
    };
  }, [course, session, sessions, count]);
  return <QuizScreen key={`${scope.kind}:${scope.id}:${sessions ?? ''}:${count ?? ''}`} scope={scope} />;
}
