import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import type { Scope } from '@/features/study/store';
import { StudyScreen } from '@/screens/study';

/** `/study`, `/study?course=<id>`, `/study?session=<id>` ya da `/study?cards=<id1,id2,...>`. */
export default function Study() {
  const { course, session, cards } = useLocalSearchParams<{ course?: string; session?: string; cards?: string }>();
  const scope = useMemo<Scope>(() => {
    if (cards) {
      const ids = cards
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return { kind: 'cards', ids };
    }
    if (session) return { kind: 'session', id: session };
    if (course) return { kind: 'course', id: course };
    return { kind: 'all' };
  }, [course, session, cards]);
  return <StudyScreen key={`${scope.kind}:${cards ?? session ?? course ?? ''}`} scope={scope} />;
}
