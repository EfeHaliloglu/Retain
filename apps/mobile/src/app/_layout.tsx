import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDatabaseMigrations } from '@/db/client';
import { fontAssets } from '@/design/fonts';
import { Body, Caption } from '@/design/text';
import { color, space } from '@/design/tokens';
import { tr } from '@/i18n/tr';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const db = useDatabaseMigrations();
  const ready = (fontsLoaded || !!fontError) && (db.success || !!db.error);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Font yüklenemezse sistem fontuyla açılır (geliştirmede hata görünür); boş ekranda kalmaz.
  if (!ready) return null;

  if (db.error) {
    return (
      <View style={styles.error}>
        <StatusBar style="light" />
        <Body>{tr.boot.dbError}</Body>
        <Caption tone="muted">{db.error.message}</Caption>
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md, backgroundColor: color.night.base },
});
