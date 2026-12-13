import { useLocalSearchParams } from 'expo-router';

import { CourseScreen } from '@/screens/course';

export default function Course() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CourseScreen id={id} />;
}
