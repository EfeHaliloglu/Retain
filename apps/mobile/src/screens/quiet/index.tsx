/**
 * Kayıtsız oturum (README akış B ve F; Faz 5.6, 5.9):
 * - `note`: "Not yaz". Kendi notunu yaz ya da yapıştır; istersen fotoğraf ekle.
 * - `board`: "Tahtayı çek". 1–10 fotoğraf çek ya da galeriden seç.
 * Gönderince oturum telefonda açılır ve işleme ekranına geçilir; yükleme arka planda sürer.
 * Gönderilmeden ekrandan çıkılırsa hazırlanan fotoğraflar silinir.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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

import { Button } from '@/design/components';
import { Body, Caption, Display, UI } from '@/design/text';
import { forFontScale, type } from '@/design/type';
import { color, measure, radius, space, touch } from '@/design/tokens';
import { localDb, useUploads } from '@/features/background';
import { createQuietSession } from '@/features/upload/enqueue';
import {
  discardPhoto,
  MAX_PHOTOS,
  PhotoError,
  pickPhotos,
  preparePhoto,
  takePhoto,
  type RawPhoto,
} from '@/features/upload/photos';
import { fill, strings } from '@/i18n';
import { createLogger } from '@/lib/logger';
import { SessionSetupFields, useSessionSetup } from '@/screens/shared/session-setup';

const t = strings.quiet;
const log = createLogger('quiet');

/** Sunucunun `max_note_chars` sınırı. */
const MAX_NOTE = 10_000;

export function QuietSessionScreen({ kind }: { kind: 'note' | 'board' }) {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const setup = useSessionSetup();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Ekrandan gönderilmeden çıkılırsa hazırlanan fotoğraflar silinir.
  const pending = useRef<string[]>([]);
  const sent = useRef(false);
  useEffect(
    () => () => {
      if (!sent.current) pending.current.forEach(discardPhoto);
    },
    [],
  );

  const room = MAX_PHOTOS - photos.length - preparing;
  const ready = kind === 'note' ? text.trim().length > 0 : photos.length > 0;

  async function add(source: 'camera' | 'gallery') {
    setProblem(null);
    let raws: RawPhoto[];
    try {
      if (source === 'camera') {
        const one = await takePhoto();
        raws = one ? [one] : [];
      } else {
        raws = await pickPhotos(room);
      }
    } catch (e) {
      log.warn('fotoğraf seçimi', e);
      setProblem(e instanceof PhotoError && e.code === 'camera_denied' ? t.cameraDenied : t.saveFailed);
      return;
    }
    raws = raws.slice(0, room);
    if (!raws.length) return;
    setPreparing((n) => n + raws.length);
    for (const raw of raws) {
      try {
        const uri = await preparePhoto(raw);
        pending.current.push(uri);
        setPhotos((list) => [...list, uri]);
      } catch (e) {
        log.warn('fotoğraf hazırlama', e);
        setProblem(t.saveFailed);
      } finally {
        setPreparing((n) => n - 1);
      }
    }
  }

  function remove(uri: string) {
    discardPhoto(uri);
    pending.current = pending.current.filter((u) => u !== uri);
    setPhotos((list) => list.filter((u) => u !== uri));
  }

  async function create() {
    if (!ready || creating) return;
    setCreating(true);
    setProblem(null);
    try {
      const id = await createQuietSession(localDb, {
        courseId: setup.courseId,
        title: null,
        mode: setup.mode,
        studyOutputs: setup.studyOutputs,
        cardLangMode: setup.cardLangMode,
        sourceLang: setup.course?.defaultLang ?? 'auto',
        note: kind === 'note' ? text : null,
        photoUris: photos,
      });
      sent.current = true;
      void useUploads.getState().runner?.pump();
      router.replace({ pathname: '/session/[id]', params: { id } });
    } catch (e) {
      log.warn('oturum açma', e);
      setProblem(t.createFailed);
      setCreating(false);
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
        <Display shrink>{kind === 'note' ? t.noteTitle : t.boardTitle}</Display>

        <SessionSetupFields setup={setup} />

        {kind === 'note' && (
          <View style={styles.section}>
            <Caption tone="muted">{t.noteLabel}</Caption>
            <TextInput
              accessibilityLabel={t.noteLabel}
              value={text}
              onChangeText={setText}
              placeholder={t.noteHint}
              placeholderTextColor={color.chalkMuted}
              multiline
              maxLength={MAX_NOTE}
              textAlignVertical="top"
              style={[styles.note, forFontScale(type.body, fontScale)]}
            />
            {text.length > MAX_NOTE * 0.8 && (
              <Caption tone="muted" style={styles.end}>
                {fill(t.chars, { n: text.length, max: MAX_NOTE })}
              </Caption>
            )}
          </View>
        )}

        <View style={styles.section}>
          <Caption tone="muted">{kind === 'note' ? t.photosOptional : t.photos}</Caption>
          {kind === 'board' && <Body tone="muted">{t.boardNote}</Body>}
          {(photos.length > 0 || preparing > 0) && (
            <View style={styles.grid}>
              {photos.map((uri, i) => (
                <Thumb key={uri} uri={uri} label={fill(t.photo, { n: i + 1 })} onRemove={() => remove(uri)} />
              ))}
              {Array.from({ length: preparing }, (_, i) => (
                <View key={`p${i}`} style={[styles.thumb, styles.placeholder]} accessibilityLabel={t.preparing} />
              ))}
            </View>
          )}
          <Caption tone="muted">{fill(t.photosCount, { n: photos.length, max: MAX_PHOTOS })}</Caption>
          <View style={styles.row}>
            <Button label={t.camera} disabled={room <= 0} onPress={() => add('camera')} />
            <Button label={t.gallery} disabled={room <= 0} onPress={() => add('gallery')} />
          </View>
        </View>

        {problem && (
          <Body tone="error" accessibilityLiveRegion="assertive">
            {problem}
          </Body>
        )}

        <Button
          label={t.create}
          primary
          disabled={!ready || preparing > 0}
          busy={creating}
          onPress={create}
          style={styles.start}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Thumb({ uri, label, onRemove }: { uri: string; label: string; onRemove: () => void }) {
  return (
    <View style={styles.thumb}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={label} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.remove}: ${label}`}
        hitSlop={space.sm}
        onPress={onRemove}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
      >
        <UI tone="night">×</UI>
      </Pressable>
    </View>
  );
}

const THUMB = 96;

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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  note: {
    color: color.chalk,
    minHeight: 220,
    padding: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  end: { alignSelf: 'flex-end' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.slab,
    overflow: 'hidden',
    backgroundColor: color.night.rim,
  },
  placeholder: { opacity: 0.6 },
  remove: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14, 24, 48, 0.7)', // night.base, fotoğraf üstünde okunsun diye yarı saydam
    borderBottomLeftRadius: radius.slab,
  },
  start: { alignSelf: 'stretch' },
  pressed: { opacity: 0.7 },
});
