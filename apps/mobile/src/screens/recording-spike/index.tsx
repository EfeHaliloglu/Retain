import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, fontSize, radius, space } from '@/design/tokens';
import { DEFAULT_ROTATION } from '@/features/recording/rotation';
import {
  SpikeEngine,
  type SegmentLog,
  type SpikeConfig,
  type SpikeStatus,
  type Strategy,
} from '@/features/recording/spike-engine';
import { tr } from '@/i18n/tr';
import { formatBytes, formatClock } from '@/lib/time';

const t = tr.spike;

function buildConfig(strategy: Strategy, fast: boolean): SpikeConfig {
  return {
    strategy,
    chunkMs: fast ? 60_000 : 300_000,
    rotation: fast
      ? { ...DEFAULT_ROTATION, minSegmentMs: 50_000, maxSegmentMs: 75_000 }
      : DEFAULT_ROTATION,
  };
}

function listPastSessions(): Directory[] {
  const root = new Directory(Paths.document, 'spike');
  if (!root.exists) return [];
  return root
    .list()
    .filter((e): e is Directory => e instanceof Directory)
    .sort((a, b) => b.name.localeCompare(a.name));
}

async function shareSession(dir: Directory) {
  const file = new File(dir, 'session.json');
  if (!file.exists) return;
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert(t.shareUnavailable);
    return;
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: t.share });
}

export function RecordingSpike() {
  const [status, setStatus] = useState<SpikeStatus>({
    running: false,
    elapsedMs: 0,
    levelDb: null,
    segments: 0,
    lastError: null,
  });
  const [strategy, setStrategy] = useState<Strategy>('stream');
  const [fast, setFast] = useState(true);
  const [past, setPast] = useState<Directory[]>(() => listPastSessions());
  const [playing, setPlaying] = useState<string | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);

  const engine = useMemo(
    () =>
      new SpikeEngine(
        Constants.expoConfig?.version ?? '0.0.0',
        `${Device.manufacturer ?? '?'} ${Device.modelName ?? '?'} / Android ${Device.osVersion ?? '?'} (API ${Device.platformApiLevel ?? '?'})`,
        setStatus,
      ),
    [],
  );

  useEffect(() => () => playerRef.current?.release(), []);

  const session = engine.current();
  const segments: SegmentLog[] = session?.segments ?? [];

  async function toggle() {
    try {
      if (status.running) {
        await engine.stop();
        setPast(listPastSessions());
      } else {
        await engine.start(buildConfig(strategy, fast));
      }
    } catch (e) {
      Alert.alert(e instanceof Error ? e.message : String(e));
    }
  }

  function togglePlay(seg: SegmentLog) {
    const dir = engine.sessionDir();
    if (!dir) return;
    playerRef.current?.release();
    playerRef.current = null;
    if (playing === seg.fileName) {
      setPlaying(null);
      return;
    }
    const player = createAudioPlayer(new File(dir, seg.fileName).uri);
    playerRef.current = player;
    player.play();
    setPlaying(seg.fileName);
  }

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t.title}</Text>
        <Text style={styles.muted}>{t.subtitle}</Text>
        <Text style={[styles.muted, styles.howTo]}>{t.howTo}</Text>

        <Text style={styles.label}>{t.strategy}</Text>
        <Choice
          options={[
            { value: 'stream', label: t.strategyStream },
            { value: 'rotate', label: t.strategyRotate },
          ]}
          value={strategy}
          disabled={status.running}
          onChange={setStrategy}
        />

        <Text style={styles.label}>{t.pace}</Text>
        <Choice
          options={[
            { value: 'fast', label: t.paceFast },
            { value: 'real', label: t.paceReal },
          ]}
          value={fast ? 'fast' : 'real'}
          disabled={status.running}
          onChange={(v) => setFast(v === 'fast')}
        />

        <View style={styles.meter}>
          <Text style={styles.timer}>{formatClock(status.elapsedMs)}</Text>
          <Text style={styles.muted}>
            {t.level}: {status.levelDb === null ? '–' : `${status.levelDb.toFixed(0)} dB`}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={toggle}
          style={({ pressed }) => [
            styles.primary,
            status.running && styles.primaryStop,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.primaryText}>{status.running ? t.stop : t.start}</Text>
        </Pressable>

        {status.lastError ? <Text style={styles.error}>{status.lastError}</Text> : null}

        <Text style={styles.label}>
          {t.segments} ({segments.length})
        </Text>
        {segments.length === 0 ? <Text style={styles.muted}>{t.noSegments}</Text> : null}
        {segments.map((seg) => (
          <View key={seg.seq} style={styles.slab}>
            <View style={styles.slabText}>
              <Text style={styles.body}>
                {seg.fileName}  {formatClock(seg.audioMs)}  {formatBytes(seg.bytes)}
              </Text>
              <Text style={styles.caption}>
                {seg.appState === 'active' ? t.foreground : t.background}
                {'  '}ort. {seg.levelAvgDb ?? '–'} dB  ölü {seg.deadRatio ?? '–'}
                {seg.overlapMs !== undefined ? `  bindirme ${seg.overlapMs} ms` : ''}
              </Text>
            </View>
            {!status.running ? (
              <Pressable accessibilityRole="button" onPress={() => togglePlay(seg)} style={styles.small}>
                <Text style={styles.smallText}>
                  {playing === seg.fileName ? t.stopListening : t.listen}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}

        {!status.running && past.length > 0 ? (
          <>
            <Text style={styles.label}>{t.pastTests}</Text>
            {past.map((dir) => (
              <View key={dir.name} style={styles.slab}>
                <Text style={[styles.body, styles.slabText]}>{dir.name}</Text>
                <Pressable accessibilityRole="button" onPress={() => shareSession(dir)} style={styles.small}>
                  <Text style={styles.smallText}>{t.share}</Text>
                </Pressable>
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Choice<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  disabled?: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {props.options.map((o) => {
        const selected = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: props.disabled }}
            disabled={props.disabled}
            onPress={() => props.onChange(o.value)}
            style={[styles.choice, selected && styles.choiceSelected, props.disabled && styles.disabled]}>
            <Text style={styles.body}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base },
  content: { padding: space.lg, gap: space.sm, paddingBottom: space.xxl },
  title: { color: color.chalk, fontSize: fontSize.title, fontWeight: '600' },
  label: { color: color.chalk, fontSize: fontSize.ui, fontWeight: '600', marginTop: space.lg },
  body: { color: color.chalk, fontSize: fontSize.ui },
  caption: { color: color.chalkMuted, fontSize: fontSize.caption, marginTop: space.xs },
  muted: { color: color.chalkMuted, fontSize: fontSize.caption },
  howTo: { marginTop: space.sm },
  error: { color: color.alarm, fontSize: fontSize.ui },
  meter: { alignItems: 'center', marginTop: space.xl, gap: space.xs },
  timer: { color: color.chalk, fontSize: fontSize.timer, fontVariant: ['tabular-nums'] },
  primary: {
    marginTop: space.lg,
    minHeight: 56,
    borderRadius: radius.pill,
    backgroundColor: color.sky.zenith,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryStop: { backgroundColor: color.lamp },
  primaryText: { color: color.ink, fontSize: fontSize.ui, fontWeight: '600' },
  pressed: { opacity: 0.8 },
  choices: { gap: space.sm },
  choice: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.slab,
    borderWidth: 1,
    borderColor: color.night.rim,
  },
  choiceSelected: { borderColor: color.dew },
  disabled: { opacity: 0.5 },
  slab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  slabText: { flex: 1 },
  small: {
    minHeight: 48,
    minWidth: 64,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.dew,
  },
  smallText: { color: color.dew, fontSize: fontSize.caption },
});
