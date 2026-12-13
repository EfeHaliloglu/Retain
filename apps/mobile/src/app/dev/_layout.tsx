import { Redirect, Stack } from 'expo-router';

// Geliştirici ekranları yalnızca geliştirme sürümünde açılır (README §8.11).
export default function DevLayout() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
