// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Faz 3.9 (README §0 kural 5, §7): ekranlar renk, font ve boşluğu yalnızca `src/design`
// token'ları ve bileşenleriyle kullanır. Sıfır boşluk serbesttir.
const SPACING_KEYS =
  '/^(margin|padding)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?$|^(gap|rowGap|columnGap)$/';
// `Link asChild` + Pressable stil fonksiyonu: stil düşüyor (emülatörde görüldü). Yönlendirme
// `router.push` ile yapılır.
const noLinkAsChild = {
  selector: 'JSXOpeningElement[name.name="Link"] > JSXAttribute[name.name="asChild"]',
  message: '`Link asChild` Pressable stilini düşürüyor; `onPress={() => router.push(...)}` kullan.',
};
const designTokensOnly = [
  noLinkAsChild,
  {
    selector: 'Literal[value=/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
    message: "Hex renk yazma; `color` token'ını kullan (src/design/tokens.ts).",
  },
  {
    selector: 'Property[key.name="fontFamily"]',
    message: 'fontFamily yazma; `src/design/text.tsx` bileşenlerini kullan.',
  },
  {
    selector: 'Property[key.name="fontSize"]',
    message: 'fontSize yazma; `src/design/text.tsx` bileşenlerini kullan.',
  },
  {
    selector: `Property[key.name=${SPACING_KEYS}] > Literal[value!=0]`,
    message: "Sayısal boşluk yazma; `space` token'ını kullan (src/design/tokens.ts).",
  },
  {
    selector: `Property[key.name=${SPACING_KEYS}] > UnaryExpression > Literal`,
    message: "Sayısal boşluk yazma; `space` token'ını kullan (src/design/tokens.ts).",
  },
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/design/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', noLinkAsChild] },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/design/**', 'src/api/schema.d.ts', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...designTokensOnly],
      // Metin cihaz diline göre seçilir (README §6.9): ekranlar `strings`'i `@/i18n`'den alır.
      'no-restricted-imports': [
        'error',
        { paths: ['@/i18n/tr', '@/i18n/en'].map((name) => ({ name, message: "`import { strings } from '@/i18n'` kullan." })) },
      ],
    },
  },
]);
