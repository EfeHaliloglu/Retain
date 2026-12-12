import type { ExpoConfig } from 'expo/config';

// Uygulama kimliği README §6.9'da sabitlendi: paket adı ilk kurulumdan sonra değişmez.
const config: ExpoConfig = {
  name: 'Retain',
  slug: 'retain',
  owner: 'efehaliloglu',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'retain',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'com.retain.app',
    versionCode: 1,
    adaptiveIcon: {
      // Geçici simge; asıl simge Faz 8'de scripts/make-icons.mjs ile üretilecek.
      backgroundColor: '#0E1830',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  ios: {
    icon: './assets/expo.icon',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0E1830',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    [
      'expo-audio',
      {
        microphonePermission: 'Retain, dersleri ve toplantıları kaydetmek için mikrofonu kullanır.',
        recordAudioAndroid: true,
        // Android'de kayıt için foreground service (mikrofon türü) ve kalıcı bildirim ekler.
        enableBackgroundRecording: true,
        enableBackgroundPlayback: false,
      },
    ],
    'expo-sharing',
    'expo-build-properties',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: "1e2febf8-7b48-4695-98ce-ea28d3174d1c",
    },
  },
};

export default config;
