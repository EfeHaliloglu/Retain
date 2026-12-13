/**
 * Metin bileşenleri (Faz 3.4). Her bileşen bir tip stili ve bir yüzey tonu taşır:
 * `night` (gece zemini, varsayılan), `muted` (ikincil), `sky` (gök üstü), `accent` (dew),
 * `attention` (lamp), `error` (alarm). Saat göğü üstünde `color={sky.text}` verilir.
 * Uzun okuma stilleri (`Body`, `Caption`) satır uzunluğunu `measure.maxWidth` ile sınırlar.
 */
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { FIT_STEPS, splitsWord } from './fit';
import { color as palette, measure } from './tokens';
import { forFontScale, type, type TypeVariant } from './type';

export const tones = {
  night: palette.chalk,
  muted: palette.chalkMuted,
  sky: palette.ink,
  accent: palette.dew,
  attention: palette.lamp,
  error: palette.alarm,
} as const;
export type Tone = keyof typeof tones;

export type RText = Omit<TextProps, 'style'> & {
  tone?: Tone;
  /** Saat göğü gibi token'dan gelen bir renk; `tone`'u ezer. */
  color?: string;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
};

function make(variant: TypeVariant, displayName: string, extra?: TextStyle) {
  const base = { ...type[variant], ...extra };
  const s = StyleSheet.create({ fixed: base, scaled: forFontScale(base, 2) });
  function Component({ tone = 'night', color, style, ...rest }: RText) {
    const { fontScale } = useWindowDimensions();
    return <Text {...rest} style={[fontScale > 1 ? s.scaled : s.fixed, { color: color ?? tones[tone] }, style]} />;
  }
  Component.displayName = displayName;
  return Component;
}

const reading: TextStyle = { maxWidth: measure.maxWidth };
const styles = StyleSheet.create({ shrink: { flexShrink: 1 } });


/**
 * Büyük başlık. Satırlardan biri kelime ortasında bölünürse yazı `FIT_STEPS` adımlarıyla
 * küçülür (320 dp ekran, uzun Türkçe kelime). Metin değişince baştan ölçülür.
 */
export function Display({
  tone = 'night',
  color,
  style,
  children,
  onTextLayout,
  shrink = false,
  ...rest
}: RText & {
  /**
   * Gökteki başlık: ufkun üstündeki alana sığana kadar küçülür (kısa ekran, büyük yazı ayarı;
   * README §6.9 "gök içeriği sıkışır, düğmeler küçülmez"). En çok 4 satır.
   */
  shrink?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const key = typeof children === 'string' ? children : undefined;
  const [fit, setFit] = useState({ key, step: 0 });
  const step = fit.key === key ? fit.step : 0;
  const scale = FIT_STEPS[step];
  return (
    <Text
      {...(shrink ? { numberOfLines: 4, adjustsFontSizeToFit: true, minimumFontScale: 0.4 } : null)}
      {...rest}
      onTextLayout={(e) => {
        onTextLayout?.(e);
        if (step < FIT_STEPS.length - 1 && splitsWord(e.nativeEvent.lines)) setFit({ key, step: step + 1 });
      }}
      style={[
        forFontScale(
          {
            ...type.display,
            fontSize: Math.round(type.display.fontSize * scale),
            lineHeight: Math.round(type.display.lineHeight * scale),
          },
          fontScale,
        ),
        { color: color ?? tones[tone] },
        shrink && styles.shrink,
        style,
      ]}>
      {children}
    </Text>
  );
}
const TimerBase = make('timer', 'Timer');

/**
 * Kayıt sayacı. 72 sp geniş kesitte "01:24:07" telefona sığmıyor; tek satırda kalır ve sığana
 * kadar küçülür (eşit genişlikli rakam olduğu için saniyeler değişirken boyut oynamaz).
 */
export function Timer(props: RText) {
  return <TimerBase numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4} {...props} />;
}
export const Title = make('title', 'Title');
export const UI = make('ui', 'UI');
export const CardFront = make('cardFront', 'CardFront', { textAlign: 'center' });
export const Question = make('question', 'Question', reading);
export const Body = make('body', 'Body', reading);
export const BodyStrong = make('bodyStrong', 'BodyStrong', reading);
export const Caption = make('caption', 'Caption', reading);
