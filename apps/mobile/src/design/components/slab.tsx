/**
 * Levha (README §7.5): zemindeki köşeli nesne. Köşe 6 dp, gölge yok. `sky` verilirse üst kenarda
 * 10 dp'lik saat göğü şeridi ("her kart geldiği göğü hatırlar"); yoksa 1 dp'lik ufuk ışığı.
 * `layer` arşiv katmanıdır (README §8.9): köşesiz, yükseklik oturum süresiyle orantılı (en az 56 dp),
 * saat göğü sol kenarda dikey şerit.
 */
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius, slab, space, type SkyPalette } from '../tokens';

type Props = {
  sky?: SkyPalette;
  layer?: boolean;
  /** Arşiv katmanı için yükseklik (dp); `slab.archiveMinHeight` altına inmez. */
  height?: number;
  /** Gövde levhanın kalan yüksekliğini doldurur (çalışma kartı). */
  fill?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Slab({ sky, layer = false, height, fill = false, children, style }: Props) {
  if (layer) {
    return (
      <View style={[styles.slab, styles.layer, { minHeight: Math.max(height ?? 0, slab.archiveMinHeight) }, style]}>
        {sky ? (
          <LinearGradient
            colors={[sky.top, sky.horizon]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.edge}
          />
        ) : (
          <View style={[styles.edge, styles.edgePlain]} />
        )}
        <View style={[styles.body, styles.layerBody]}>{children}</View>
      </View>
    );
  }
  return (
    <View style={[styles.slab, styles.card, style]}>
      {sky ? (
        <LinearGradient
          colors={[sky.top, sky.horizon]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.stripe}
        />
      ) : (
        <View style={styles.rimLight} />
      )}
      <View style={[styles.body, fill && styles.fill]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  slab: { backgroundColor: color.night.rim, overflow: 'hidden' },
  card: { borderRadius: radius.slab },
  layer: { borderRadius: 0, flexDirection: 'row' },
  edge: { width: slab.skyStripe },
  edgePlain: { backgroundColor: color.night.glow },
  layerBody: { flex: 1, justifyContent: 'center' },
  stripe: { height: slab.skyStripe },
  rimLight: { height: slab.rimLight, backgroundColor: color.night.glow },
  body: { padding: space.lg, gap: space.sm },
  fill: { flex: 1 },
});
