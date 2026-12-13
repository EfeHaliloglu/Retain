/**
 * Ders programı (S10, Faz 5.13): haftalık ders saatleri. Gün gün liste; dokununca düzenlenir.
 * Yeni oturum ekranları o saatin dersini kendiliğinden seçer (`useSessionSetup`). Ders başlarken
 * gelen "Kaydı başlat" bildirimi Faz 6'da.
 */
import { asc, eq } from 'drizzle-orm';
import { useState } from 'react';
import {
  Alert,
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
import { Body, Caption, Display, Title, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, space, touch } from '@/design/tokens';
import { localDb } from '@/features/background';
import { checkSlot, formatHm, parseHm, sortSlots, type Slot } from '@/features/schedule/slots';
import { deleteSlot, saveSlot } from '@/features/schedule/store';
import { fill, strings } from '@/i18n';
import { Chip, CoursePicker, type Course } from '@/screens/shared/session-setup';

const t = strings.schedule;

type Row = Slot & { courseTitle: string };

async function load() {
  const slots: Row[] = await db
    .select({
      id: schema.scheduleSlots.id,
      courseId: schema.scheduleSlots.courseId,
      weekday: schema.scheduleSlots.weekday,
      startMin: schema.scheduleSlots.startMin,
      endMin: schema.scheduleSlots.endMin,
      courseTitle: schema.courses.title,
    })
    .from(schema.scheduleSlots)
    .innerJoin(schema.courses, eq(schema.courses.id, schema.scheduleSlots.courseId));
  const courses: Course[] = await db
    .select({ id: schema.courses.id, title: schema.courses.title, defaultLang: schema.courses.defaultLang })
    .from(schema.courses)
    .where(eq(schema.courses.archived, false))
    .orderBy(asc(schema.courses.title));
  return { slots: sortSlots(slots), courses };
}

/** Düzenlenen saat: yeni ise `id` yok. Saatler yazıldığı gibi tutulur, kaydederken okunur. */
type Draft = { id?: string; courseId: string | null; weekday: number; start: string; end: string };

export function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const live = useLive(['schedule_slots', 'courses'], load, [], { slots: [] as Row[], courses: [] as Course[] });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { slots, courses } = live.data;

  function open(d: Draft) {
    setProblem(null);
    setDraft(d);
  }

  async function save() {
    if (!draft) return;
    if (!draft.courseId) return setProblem(t.needCourse);
    const startMin = parseHm(draft.start);
    const endMin = parseHm(draft.end);
    if (startMin === null || endMin === null) return setProblem(t.badTime);
    const slot = { id: draft.id, courseId: draft.courseId, weekday: draft.weekday, startMin, endMin };
    const bad = checkSlot(slot, slots);
    if (bad) return setProblem(bad === 'overlap' ? t.overlap : t.endBeforeStart);
    await saveSlot(localDb, slot);
    setDraft(null);
  }

  function remove(id: string) {
    Alert.alert(t.removeConfirm, undefined, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.remove,
        style: 'destructive',
        onPress: async () => {
          await deleteSlot(localDb, id);
          setDraft(null);
        },
      },
    ]);
  }

  const days = [...new Set(slots.map((s) => s.weekday))];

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
        <Body tone="muted">{t.note}</Body>

        {live.loaded && !slots.length && !draft && <Caption tone="muted">{t.empty}</Caption>}
        {days.map((day) => (
          <View key={day} style={styles.section}>
            <Title>{t.days[day - 1]}</Title>
            {slots
              .filter((s) => s.weekday === day)
              .map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={fill(t.slot, {
                    day: t.days[day - 1],
                    start: formatHm(s.startMin),
                    end: formatHm(s.endMin),
                    course: s.courseTitle,
                  })}
                  onPress={() =>
                    open({
                      id: s.id,
                      courseId: s.courseId,
                      weekday: s.weekday,
                      start: formatHm(s.startMin),
                      end: formatHm(s.endMin),
                    })
                  }
                  style={({ pressed }) => [
                    styles.slot,
                    draft?.id === s.id && styles.slotEditing,
                    pressed && styles.pressed,
                  ]}
                >
                  <UI tone="muted">{`${formatHm(s.startMin)}–${formatHm(s.endMin)}`}</UI>
                  <UI style={styles.flex} numberOfLines={1}>
                    {s.courseTitle}
                  </UI>
                </Pressable>
              ))}
          </View>
        ))}

        {draft ? (
          <View style={styles.form}>
            <Title>{draft.id ? t.edit : t.add}</Title>
            <CoursePicker
              courses={courses}
              value={draft.courseId}
              onChange={(courseId) => setDraft({ ...draft, courseId })}
              allowNone={false}
            />
            <View style={styles.section}>
              <Caption tone="muted">{t.day}</Caption>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {t.daysShort.map((label, i) => (
                  <Chip
                    key={label}
                    label={label}
                    selected={draft.weekday === i + 1}
                    onPress={() => setDraft({ ...draft, weekday: i + 1 })}
                  />
                ))}
              </View>
            </View>
            <View style={styles.times}>
              <TimeField label={t.start} value={draft.start} onChange={(start) => setDraft({ ...draft, start })} />
              <TimeField label={t.end} value={draft.end} onChange={(end) => setDraft({ ...draft, end })} />
            </View>
            {problem && (
              <Body tone="error" accessibilityLiveRegion="assertive">
                {problem}
              </Body>
            )}
            <View style={styles.chips}>
              <Button label={t.save} primary onPress={save} />
              <Button label={t.cancel} onPress={() => setDraft(null)} />
              {draft.id && <Button label={t.remove} onPress={() => remove(draft.id!)} />}
            </View>
          </View>
        ) : (
          <Button
            label={`+ ${t.add}`}
            primary
            style={styles.start}
            onPress={() =>
              open({
                courseId: courses.length === 1 ? courses[0].id : null,
                // Yeni saat son eklenen günden başlar: aynı günün dersleri art arda girilir.
                weekday: slots.at(-1)?.weekday ?? 1,
                start: '',
                end: '',
              })
            }
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={[styles.field, styles.flex]}>
      <Caption tone="muted">{label}</Caption>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        // Odak çıkınca "930" → "09:30": yazılanın nasıl okunduğu görünsün.
        onBlur={() => {
          const m = parseHm(value);
          if (m !== null) onChange(formatHm(m));
        }}
        placeholder={t.timeHint}
        placeholderTextColor={color.chalkMuted}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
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
  section: { gap: space.sm },
  slot: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  slotEditing: { borderWidth: 1, borderColor: color.dew },
  // Çipler `night.rim` renginde: form zemini değil, çerçevesi belli olsun.
  form: {
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.slab,
    borderWidth: 1,
    borderColor: color.night.glow,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  times: { flexDirection: 'row', gap: space.md },
  field: { gap: space.xs },
  input: {
    color: color.chalk,
    minHeight: touch.min,
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
});
