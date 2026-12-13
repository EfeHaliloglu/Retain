/**
 * İçe aktarma (Faz 4.1, 4.2): önce ders seçilir (liste ve "Yeni ders"), sonra ses dosyası.
 * Dosya taşınıp özetlenir, oturum telefonda açılır ve işleme ekranına geçilir; yükleme arka
 * planda, internet yoksa bağlantı gelince başlar.
 */
import { asc, eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button } from '@/design/components';
import { Body, Caption, Display, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, space, touch } from '@/design/tokens';
import { localDb, useUploads } from '@/features/background';
import { createLocalCourse } from '@/features/upload/enqueue';
import { importPicked, ImportError, pickAudio } from '@/features/upload/import-file';
import { fill, formatPercent, lang, strings } from '@/i18n';
import { createLogger } from '@/lib/logger';

const t = strings.importing;
const log = createLogger('import');

type Course = { id: string; title: string; defaultLang: string };

const loadCourses = (): Promise<Course[]> =>
  db
    .select({
      id: schema.courses.id,
      title: schema.courses.title,
      defaultLang: schema.courses.defaultLang,
    })
    .from(schema.courses)
    .where(eq(schema.courses.archived, false))
    .orderBy(asc(schema.courses.title));

export function ImportScreen() {
  const insets = useSafeAreaInsets();
  const courses = useLive(['courses'], loadCourses, [], [] as Course[]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [hashing, setHashing] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const course = courses.data.find((c) => c.id === courseId) ?? null;

  async function saveCourse() {
    const title = name.trim();
    if (!title) return;
    // Aynı adda ders varsa yenisini açma, onu seç (büyük/küçük harf ve Türkçe İ/ı farkı gözetilmez).
    const key = title.toLocaleLowerCase(lang);
    const same = courses.data.find((c) => c.title.toLocaleLowerCase(lang) === key);
    const id = same?.id ?? (await createLocalCourse(localDb, { title, defaultLang: lang }));
    setCourseId(id);
    setName('');
    setAdding(false);
  }

  async function pick() {
    setProblem(null);
    try {
      const picked = await pickAudio();
      if (!picked) return;
      setHashing(0);
      const id = await importPicked(localDb, picked, {
        courseId,
        sourceLang: course?.defaultLang ?? 'auto',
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
          {
            paddingTop: insets.top + space.xl,
            paddingBottom: insets.bottom + space.xxl,
          },
        ]}
      >
        <Display shrink>{t.title}</Display>

        <View style={styles.section}>
          <Caption tone="muted">{t.course}</Caption>
          <View style={styles.chips}>
            <Chip label={t.noCourse} selected={courseId === null} onPress={() => setCourseId(null)} />
            {courses.data.map((c) => (
              <Chip key={c.id} label={c.title} selected={c.id === courseId} onPress={() => setCourseId(c.id)} />
            ))}
            {!adding && <Chip label={`+ ${t.newCourse}`} onPress={() => setAdding(true)} />}
          </View>
          {adding && (
            <View style={styles.newCourse}>
              <NameField value={name} onChangeText={setName} onSubmit={saveCourse} />
              <View style={styles.row}>
                <Button label={t.save} primary disabled={!name.trim()} onPress={saveCourse} />
                <Button
                  label={t.cancel}
                  onPress={() => {
                    setAdding(false);
                    setName('');
                  }}
                />
              </View>
            </View>
          )}
        </View>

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

function Chip({ label, selected = false, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}
    >
      <UI tone={selected ? 'sky' : 'night'} numberOfLines={1}>
        {label}
      </UI>
    </Pressable>
  );
}

function NameField({
  value,
  onChangeText,
  onSubmit,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.field}>
      <Caption tone="muted">{t.courseName}</Caption>
      <TextInput
        accessibilityLabel={t.courseName}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={t.courseNameHint}
        placeholderTextColor={color.chalkMuted}
        autoFocus
        maxLength={200}
        returnKeyType="done"
        style={[styles.input, forFontScale(type.ui, fontScale)]}
      />
    </View>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touch.min,
    maxWidth: '100%',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: color.night.rim,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: color.dew },
  newCourse: { gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  pick: { alignSelf: 'flex-start' },
  field: { gap: space.xs },
  input: {
    color: color.chalk,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  pressed: { opacity: 0.7 },
});
