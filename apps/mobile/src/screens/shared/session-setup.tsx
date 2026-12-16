/**
 * Yeni oturum ayarları (İçe aktar, Not yaz, Tahtayı çek): ders seçimi ("Yeni ders" dahil) ve mod
 * (Ders / Toplantı, Faz 5.11). Dersler canlı listedir; aynı adda ders varsa yenisi açılmaz.
 * Ders kendiliğinden seçili gelir (README §8.2): önce ders programındaki o saatin dersi (S10),
 * yoksa son kullanılan ders. Kullanıcı bir kez seçince o seçim kalır.
 */
import { asc, desc, eq, isNotNull } from 'drizzle-orm';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { db } from '@/db/client';
import { useLive } from '@/db/live';
import * as schema from '@/db/schema';
import { Button } from '@/design/components';
import { Caption, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, radius, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { courseAt, type Slot } from '@/features/schedule/slots';
import { createLocalCourse, type SessionMode } from '@/features/upload/enqueue';
import { lang, strings } from '@/i18n';
import { useSettings } from '@/state/settings';

const t = strings.setup;

export type Course = { id: string; title: string; defaultLang: string };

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

export const loadSlots = (): Promise<Slot[]> => db.select().from(schema.scheduleSlots);

async function loadDefaults() {
  const slots = await loadSlots();
  const [last] = await db
    .select({ courseId: schema.sessions.courseId })
    .from(schema.sessions)
    .where(isNotNull(schema.sessions.courseId))
    .orderBy(desc(schema.sessions.createdAt))
    .limit(1);
  return { slots, lastCourseId: last?.courseId ?? null };
}

/** Seçili ders ve modu tutar; `course` seçili dersin satırı (derssizse `null`). */
export function useSessionSetup() {
  const courses = useLive(['courses'], loadCourses, [], [] as Course[]);
  const defaults = useLive(['schedule_slots', 'sessions'], loadDefaults, [], {
    slots: [] as Slot[],
    lastCourseId: null as string | null,
  });
  const [now] = useState(() => new Date());
  // `undefined`: kullanıcı henüz seçmedi, varsayılan geçerli.
  const [picked, setCourseId] = useState<string | null | undefined>(undefined);
  const [mode, setMode] = useState<SessionMode>('lecture');
  const meetingStudy = useSettings((s) => s.meetingStudy);
  const cardLangMode = useSettings((s) => s.cardLangMode);
  const active = (id: string | null) => (id && courses.data.some((c) => c.id === id) ? id : null);
  const courseId =
    picked !== undefined ? picked : (active(courseAt(defaults.data.slots, now)) ?? active(defaults.data.lastCourseId));
  const course = courses.data.find((c) => c.id === courseId) ?? null;
  const studyOutputs = mode === 'meeting' ? meetingStudy : true;
  return { courses: courses.data, courseId, setCourseId, course, mode, setMode, studyOutputs, cardLangMode };
}

export type SessionSetup = ReturnType<typeof useSessionSetup>;

export function SessionSetupFields({ setup }: { setup: SessionSetup }) {
  const { courses, courseId, setCourseId, mode, setMode, studyOutputs } = setup;
  return (
    <>
      <CoursePicker courses={courses} value={courseId} onChange={setCourseId} />

      <View style={styles.section}>
        <Caption tone="muted">{t.mode}</Caption>
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip label={t.lecture} selected={mode === 'lecture'} onPress={() => setMode('lecture')} />
          <Chip label={t.meeting} selected={mode === 'meeting'} onPress={() => setMode('meeting')} />
        </View>
        {mode === 'meeting' && (
          <Caption tone="muted">{studyOutputs ? t.meetingNote : `${t.meetingNote} ${t.meetingNoStudy}`}</Caption>
        )}
      </View>
    </>
  );
}

/** Ders çipleri ve "Yeni ders". `allowNone` yanlışsa "Derssiz" yok (ders programı). */
export function CoursePicker({
  courses,
  value,
  onChange,
  allowNone = true,
}: {
  courses: readonly Course[];
  value: string | null;
  onChange: (id: string | null) => void;
  allowNone?: boolean;
}) {
  const courseId = value;
  const setCourseId = onChange;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  async function saveCourse() {
    const title = name.trim();
    if (!title) return;
    // Aynı adda ders varsa yenisini açma, onu seç (büyük/küçük harf ve Türkçe İ/ı farkı gözetilmez).
    const key = title.toLocaleLowerCase(lang);
    const same = courses.find((c) => c.title.toLocaleLowerCase(lang) === key);
    const id = same?.id ?? (await createLocalCourse(localDb, { title, defaultLang: lang }));
    setCourseId(id);
    setName('');
    setAdding(false);
  }

  return (
    <View style={styles.section}>
      <Caption tone="muted">{t.course}</Caption>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {allowNone && <Chip label={t.noCourse} selected={courseId === null} onPress={() => setCourseId(null)} />}
        {courses.map((c) => (
          <Chip key={c.id} label={c.title} selected={c.id === courseId} onPress={() => setCourseId(c.id)} />
        ))}
        {!adding && <Chip label={`+ ${t.newCourse}`} onPress={() => setAdding(true)} />}
      </View>
      {adding && (
        <View style={styles.section}>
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
  );
}

/** Seçim çipi. `multi`: birden çok seçilebilir (onay kutusu gibi okunur), yoksa radyo. */
export function Chip({
  label,
  selected = false,
  multi = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  multi?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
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

export const setupStyles = StyleSheet.create({
  input: {
    color: color.chalk,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
});

const styles = StyleSheet.create({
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  field: { gap: space.xs },
  input: setupStyles.input,
  pressed: { opacity: 0.7 },
});
