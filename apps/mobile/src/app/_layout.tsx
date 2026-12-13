import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { createQueryClient } from '@/api/query';
import { useDatabaseMigrations } from '@/db/client';
import { useBackgroundWork } from '@/features/background';
import { useNotifications } from '@/features/notify';
import { fontAssets } from '@/design/fonts';
import { Body, Caption } from '@/design/text';
import { color, space } from '@/design/tokens';
import { strings } from '@/i18n';
import { useConnection } from '@/state/connection';
import '@/state/settings'; // ayarları yükler ve titreşim/hareket tercihlerini uygular

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const db = useDatabaseMigrations();
  const connection = useConnection((s) => s.status);
  const hydrate = useConnection((s) => s.hydrate);
  const ready =
    (fontsLoaded || !!fontError) && (db.success || !!db.error) && connection !== 'loading';

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Font yüklenemezse sistem fontuyla açılır (geliştirmede hata görünür); boş ekranda kalmaz.
  if (!ready) return null;

  if (db.error) {
    return (
      <View style={styles.error}>
        <StatusBar style="light" />
        <Body>{strings.boot.dbError}</Body>
        <Caption tone="muted">{db.error.message}</Caption>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="light" />
        <BackgroundWork />
        <Stack screenOptions={{ headerShown: false }} />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

/** Veritabanı hazır olduktan sonra bağlanır: yükleme kuyruğu ve senkron. */
function BackgroundWork() {
  useBackgroundWork();
  useNotifications();
  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  error: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md, backgroundColor: color.night.base },
});
