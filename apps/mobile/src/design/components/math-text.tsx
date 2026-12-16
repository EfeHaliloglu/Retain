/**
 * LaTeX metin bileşeni (Faz 7.10): yerel KaTeX çıktısını WebView'de gösterir.
 * Kritik kural: `displayOnly` kapalıysa ve metinde LaTeX yoksa WebView HİÇ yüklenmez, doğrudan
 * yerel `Body` / `CardFront` / `Question` metin bileşeni döner.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Body, CardFront, Question } from '@/design/text';
import { color } from '@/design/tokens';
import { forFontScale, type } from '@/design/type';
import { hasLatex, renderLatexHtml } from '@/features/math/latex';

type Variant = 'body' | 'card' | 'question';

type Props = {
  text: string;
  /** Metnin tamamı ham LaTeX formülü (ör. Özet → Formüller). */
  displayOnly?: boolean;
  variant?: Variant;
  tone?: 'night' | 'muted';
  align?: 'left' | 'center';
};

export function MathText({ text, displayOnly = false, variant = 'body', tone = 'night', align = 'left' }: Props) {
  const { fontScale } = useWindowDimensions();
  const useMath = displayOnly || hasLatex(text);
  const scale = variant === 'card' ? type.cardFront : variant === 'question' ? type.question : type.body;
  const scaled = forFontScale(scale, fontScale);
  const textColor = tone === 'muted' ? color.chalkMuted : color.chalk;
  const minHeight = Math.ceil(scaled.lineHeight * (displayOnly ? 1.4 : 1.2));
  const [height, setHeight] = useState(minHeight);

  const html = useMemo(
    () =>
      useMath
        ? renderLatexHtml(text, {
            displayOnly,
            fontSize: scaled.fontSize,
            lineHeight: scaled.lineHeight,
            textColor,
            backgroundColor: 'transparent',
            align,
          })
        : '',
    [useMath, text, displayOnly, scaled.fontSize, scaled.lineHeight, textColor, align],
  );

  if (!useMath) {
    if (variant === 'card') return <CardFront tone={tone}>{text}</CardFront>;
    if (variant === 'question') return <Question tone={tone}>{text}</Question>;
    return <Body tone={tone}>{text}</Body>;
  }

  return (
    <View style={[styles.wrap, { height }]} accessible accessibilityLabel={text}>
      <WebView
        source={{ html }}
        originWhitelist={['about:blank']}
        scrollEnabled={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        androidLayerType="hardware"
        style={styles.web}
        onMessage={(e) => {
          const parsed = Number(e.nativeEvent.data);
          if (Number.isFinite(parsed) && parsed > 0) {
            setHeight(Math.max(minHeight, Math.ceil(parsed) + 4));
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  web: { flex: 1, backgroundColor: 'transparent' },
});
