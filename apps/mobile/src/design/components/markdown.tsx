/** Tahta notu gibi kısa Markdown metinleri (bkz. `lib/markdown`): başlık, madde, kalın. */
import { StyleSheet, View } from 'react-native';

import { parseMarkdown, type Span } from '@/lib/markdown';

import { Body, BodyStrong } from '../text';
import { space } from '../tokens';

function Spans({ spans }: { spans: Span[] }) {
  return spans.map((s, i) => (s.bold ? <BodyStrong key={i}>{s.text}</BodyStrong> : s.text));
}

export function Markdown({ text }: { text: string }) {
  const lines = parseMarkdown(text);
  return (
    <View style={styles.root}>
      {lines.map((l, i) =>
        l.kind === 'heading' ? (
          <BodyStrong key={i} selectable accessibilityRole="header">
            <Spans spans={l.spans} />
          </BodyStrong>
        ) : l.kind === 'item' ? (
          <View key={i} style={styles.item}>
            <Body>{l.marker}</Body>
            <Body selectable style={styles.flex}>
              <Spans spans={l.spans} />
            </Body>
          </View>
        ) : (
          <Body key={i} selectable>
            <Spans spans={l.spans} />
          </Body>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  item: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
