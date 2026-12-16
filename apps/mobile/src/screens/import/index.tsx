/**
 * İçe aktarma (Faz 4.1, 4.2): önce ders ve mod seçilir, sonra ses dosyası. Dosya taşınıp
 * özetlenir, oturum telefonda açılır ve işleme ekranına geçilir; yükleme arka planda, internet
 * yoksa bağlantı gelince başlar.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/design/components';
import { Body, Caption, Display } from '@/design/text';
import { color, measure, space } from '@/design/tokens';
import { localDb, useUploads } from '@/features/background';
import { importPicked, ImportError, pickAudio } from '@/features/upload/import-file';
import { fill, formatPercent, strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { SessionSetupFields, useSessionSetup } from '@/screens/shared/session-setup';

const t = strings.importing;
const log = createLogger('import');

export function ImportScreen() {
  const insets = useSafeAreaInsets();
  const setup = useSessionSetup();
  const [hashing, setHashing] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function pick() {
    setProblem(null);
    try {
      const picked = await pickAudio();
      if (!picked) return;
      setHashing(0);
      const id = await importPicked(localDb, picked, {
        courseId: setup.courseId,
        mode: setup.mode,
        studyOutputs: setup.studyOutputs,
        cardLangMode: setup.cardLangMode,
        sourceLang: setup.course?.defaultLang ?? 'auto',
        onHashProgress: setHashing,
      });
      void useUploads.getState().runner?.pump();
      router.replace({ pathname: '/session/[id]', params: { id } });
    } catch (e) {
      log.warn('içe aktarma', e);
      setProblem(e instanceof ImportError && e.code === 'unsupported_type' ? t.unsupported : t.copyFailed);
    } finally {
      setHashing(null);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxl },
        ]}
      >
        <Display shrink>{t.title}</Display>

        <SessionSetupFields setup={setup} />

        <View style={styles.section}>
          <Body tone="muted">{t.pickNote}</Body>
          <Button label={t.pick} primary busy={hashing !== null} onPress={pick} style={styles.pick} />
          {hashing !== null && (
            <Caption tone="accent" accessibilityLiveRegion="polite">
              {fill(t.preparing, { p: formatPercent(hashing) })}
            </Caption>
          )}
          {problem && (
            <Body tone="error" accessibilityLiveRegion="assertive">
              {problem}
            </Body>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: {
    padding: space.lg,
    gap: space.xl,
    maxWidth: measure.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  section: { gap: space.md },
  pick: { alignSelf: 'flex-start' },
});
