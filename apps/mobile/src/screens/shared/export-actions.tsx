/**
 * Dışa aktarma düğmeleri (Faz 7.9): Ayarlar'da bütün dersler, ders sayfasında o ders. Dosya hazır
 * olunca Android paylaşım menüsü açılır (Anki, Drive, e-posta…).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { haptic } from '@/design/haptics';
import { Caption, UI } from '@/design/text';
import { space, touch } from '@/design/tokens';
import type { ExportScope } from '@/features/export/load';
import { exportAndShare, type ExportFormat } from '@/features/export/share';
import { strings } from '@/i18n';
import { createLogger } from '@/lib/logger';

const t = strings.export;
const log = createLogger('export');

export function ExportActions({ scope, name, note = true }: { scope: ExportScope; name: string; note?: boolean }) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(format: ExportFormat) {
    setBusy(format);
    setMessage(null);
    try {
      const r = await exportAndShare(format, scope, name);
      if (r === 'empty') setMessage(t.empty);
      if (r === 'unavailable') setMessage(t.unavailable);
    } catch (e) {
      log.warn(e);
      haptic('error');
      setMessage(t.failed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.root}>
      {(['anki', 'markdown'] as const).map((f) => (
        <Pressable
          key={f}
          accessibilityRole="button"
          accessibilityState={{ busy: busy === f, disabled: busy !== null }}
          disabled={busy !== null}
          onPress={() => run(f)}
          style={({ pressed }) => [styles.action, (pressed || busy !== null) && styles.dim]}
        >
          <UI tone="accent">{busy === f ? t.working : f === 'anki' ? t.anki : t.markdown}</UI>
        </Pressable>
      ))}
      {note && <Caption tone="muted">{t.note}</Caption>}
      {message && (
        <Caption tone="error" accessibilityLiveRegion="polite">
          {message}
        </Caption>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  action: { minHeight: touch.min, justifyContent: 'center' },
  dim: { opacity: 0.7 },
});
