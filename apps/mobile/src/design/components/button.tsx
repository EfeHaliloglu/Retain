/**
 * Zemindeki düğme (README §7.5): levha biçimi, en az 48 dp. `primary` çiy dolgu üstünde koyu metin;
 * diğerleri levha renginde. `busy` iken basılamaz ve ekran okuyucuya meşgul bildirir.
 */
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { UI } from '../text';
import { color, radius, space, touch } from '../tokens';

type Props = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, primary = false, disabled = false, busy = false, style }: Props) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, primary && styles.primary, (pressed || off) && styles.dim, style]}
    >
      {busy ? (
        <ActivityIndicator color={primary ? color.ink : color.chalk} />
      ) : (
        <UI tone={primary ? 'sky' : 'night'}>{label}</UI>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touch.min,
    paddingHorizontal: space.xl,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primary: { backgroundColor: color.dew },
  dim: { opacity: 0.7 },
});
