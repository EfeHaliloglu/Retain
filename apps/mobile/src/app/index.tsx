import { Redirect, router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Display, UI } from '@/design/text';
import { color, radius, space, touch } from '@/design/tokens';
import { strings } from '@/i18n';
import { useConnection } from '@/state/connection';

// Asıl ilk ekran (eşleştirme, sonra Kayıt) Faz 3.13 ve Faz 4'te gelir. O zamana kadar açılış
// geliştirici menüsüdür.
const links: { href: Href; label: string }[] = [
  { href: '/dev/showroom', label: strings.dev.showroom },
  { href: '/dev/horizon', label: strings.dev.horizon },
  { href: '/dev/recording-spike', label: strings.dev.recordingSpike },
  { href: '/settings', label: strings.settings.title },
];

export default function Index() {
  const insets = useSafeAreaInsets();
  const status = useConnection((s) => s.status);
  if (status === 'unpaired') return <Redirect href="/pair" />;
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xl }]}>
      <Display>{strings.dev.menuTitle}</Display>
      <Body tone="muted">{strings.dev.menuNote}</Body>
      {links.map((l) => (
        // `Link asChild`, Pressable'ın stil fonksiyonunu düşürüyor; yönlendirme elle.
        <Pressable
          key={l.label}
          accessibilityRole="link"
          onPress={() => router.push(l.href)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <UI>{l.label}</UI>
        </Pressable>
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
