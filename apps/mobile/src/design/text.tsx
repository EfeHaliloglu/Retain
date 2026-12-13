/**
 * Metin bileşenleri (Faz 3.4). Her bileşen bir tip stili ve bir yüzey tonu taşır:
 * `night` (gece zemini, varsayılan), `muted` (ikincil), `sky` (gök üstü), `accent` (dew),
 * `attention` (lamp), `error` (alarm). Saat göğü üstünde `color={sky.text}` verilir.
 * Uzun okuma stilleri (`Body`, `Caption`) satır uzunluğunu `measure.maxWidth` ile sınırlar.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { color as palette, measure } from './tokens';
import { type, type TypeVariant } from './type';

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
  const base = StyleSheet.create({ s: { ...type[variant], ...extra } }).s;
  function Component({ tone = 'night', color, style, ...rest }: RText) {
    return <Text {...rest} style={[base, { color: color ?? tones[tone] }, style]} />;
  }
  Component.displayName = displayName;
  return Component;
}

const reading: TextStyle = { maxWidth: measure.maxWidth };

export const Display = make('display', 'Display');
export const Timer = make('timer', 'Timer');
export const Title = make('title', 'Title');
export const UI = make('ui', 'UI');
export const CardFront = make('cardFront', 'CardFront', { textAlign: 'center' });
export const Body = make('body', 'Body', reading);
export const BodyStrong = make('bodyStrong', 'BodyStrong', reading);
export const Caption = make('caption', 'Caption', reading);
