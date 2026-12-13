import { Link, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Display, UI } from '@/design/text';
import { color, radius, space, touch } from '@/design/tokens';
import { tr } from '@/i18n/tr';

// Asıl ilk ekran (eşleştirme, sonra Kayıt) Faz 3.13 ve Faz 4'te gelir. O zamana kadar açılış
// geliştirici menüsüdür.
const links: { href: Href; label: string }[] = [
  { href: '/dev/showroom', label: tr.dev.showroom },
  { href: '/dev/horizon', label: tr.dev.horizon },
  { href: '/dev/recording-spike', label: tr.dev.recordingSpike },
];

export default function Index() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xl }]}>
      <Display>{tr.dev.menuTitle}</Display>
      <Body tone="muted">{tr.dev.menuNote}</Body>
      {links.map((l) => (
        <Link key={l.label} href={l.href} asChild>
          <Pressable accessibilityRole="button" style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <UI>{l.label}</UI>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night.base, padding: space.lg, gap: space.lg },
  link: {
    minHeight: touch.min,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.slab,
    backgroundColor: color.night.rim,
  },
  pressed: { opacity: 0.7 },
});
