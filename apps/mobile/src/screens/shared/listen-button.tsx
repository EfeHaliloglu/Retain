/**
 * "Kaynağı dinle" düğmesi (S2, Faz 7.1): telefondaki ses dosyasından ilgili anın 2 sn öncesinden
 * başlayarak 15 sn çalar. Ses dosyası bu telefonda yoksa ya da kaynak zamanı yoksa kendini gizler.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/design/icons';
import { Caption, UI } from '@/design/text';
import { color, radius, space, touch } from '@/design/tokens';
import { useAudioClip } from '@/features/audio/player';
import { resolveSessionClip, type ClipTarget } from '@/features/audio/source';
import { localDb } from '@/features/background';
import { fill, formatClock, strings } from '@/i18n';

const ta = strings.audio;

type Props = {
  clipKey: string;
  sessionId: string;
  target: ClipTarget;
  /** Döküm başlangıç zamanları zaten yüklüyse tekrar sorgulamadan kullanır. */
  startsSorted?: readonly number[];
  /** Bölüm satırları gibi dar yerlerde yalnızca ikon + zaman göster. */
  compact?: boolean;
  leadMs?: number;
  durationMs?: number;
};

export function ListenButton({ clipKey, sessionId, target, startsSorted, compact, leadMs, durationMs }: Props) {
  const playing = useAudioClip((s) => s.playingKey === clipKey);
  const busy = useAudioClip((s) => s.busyKey === clipKey);
  const failed = useAudioClip((s) => s.errorKey === clipKey);
  const playClip = useAudioClip((s) => s.playClip);

  const [clip, setClip] = useState<Awaited<ReturnType<typeof resolveSessionClip>>>(null);
  const targetKey = 'atMs' in target ? `at:${target.atMs}` : `src:${target.sourceIds.join(',')}`;

  useEffect(() => {
    let alive = true;
    resolveSessionClip(localDb, sessionId, target, { startsSorted, leadMs, durationMs }).then((resolved) => {
      if (alive) setClip(resolved);
    });
    return () => {
      alive = false;
    };
    // targetKey içeriği temsil eder; startsSorted değişimi de yeniden çözer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, targetKey, startsSorted, leadMs, durationMs]);

  if (!clip) return null;

  const atText = formatClock(clip.sessionStartMs);
  const a11yLabel = playing ? fill(ta.stopAt, { at: atText }) : fill(ta.playAt, { at: atText });

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={compact ? a11yLabel : playing ? ta.stop : ta.listen}
        accessibilityState={{ busy, selected: playing }}
        onPress={() => void playClip(clipKey, clip)}
        hitSlop={space.xs}
        style={({ pressed }) => [
          compact ? styles.compact : styles.pill,
          playing && styles.active,
          pressed && styles.pressed,
        ]}
      >
        <Icon name={playing ? 'stop' : 'play'} size={compact ? 16 : 18} color={playing ? color.dew : color.chalk} />
        {!compact && <UI tone={playing ? 'accent' : 'night'}>{playing ? ta.stop : ta.listen}</UI>}
      </Pressable>
      {failed && <Caption tone="error">{ta.failed}</Caption>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', gap: space.xs },
  pill: {
    minHeight: touch.min,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.night.rim,
    backgroundColor: color.night.base,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  compact: {
    minWidth: touch.min,
    minHeight: touch.min,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: {
    borderColor: color.dew,
  },
  pressed: { opacity: 0.7 },
});
