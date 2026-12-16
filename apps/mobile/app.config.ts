import type { ExpoConfig } from 'expo/config';

// Şifresiz HTTP (aynı Wi-Fi'da http://192.168.x.x:8000) yalnızca `development` profilinde
// (README §10). EAS derlemede EAS_BUILD_PROFILE'ı verir; yerelde `expo start` geliştirmedir.
const profile = process.env.EAS_BUILD_PROFILE;
const allowCleartext = profile === undefined || profile === 'development';
// Geliştirme derlemesi veya `RETAIN_ARCH=arm64` yalnızca arm64-v8a üretir (daha küçük APK /
// hızlı derleme). Varsayılan sürüm APK'sı evrenseldir (bütün mimariler, README §6.9, Faz 9.1).
const buildArchs = profile === 'development' || process.env.RETAIN_ARCH === 'arm64' ? ['arm64-v8a'] : undefined;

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
      // scripts/make-icons.mjs (Faz 8.6, README §7.8) ile SVG'den üretilir.
      backgroundColor: '#0E1830',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Hatırlatma ve "Ders başlıyor" bildirimi tam saatinde gelsin (Faz 6.7): izin yoksa Android
    // alarmı esnek kurar ve günler sonrası için saatlerce geciktirebilir. USE_EXACT_ALARM 13+'ta
    // kendiliğinden verilir (uygulama mağaza dışı APK); 12 için SCHEDULE_EXACT_ALARM.
    permissions: ['android.permission.USE_EXACT_ALARM', 'android.permission.SCHEDULE_EXACT_ALARM'],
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
        imageWidth: 160,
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
    ['expo-build-properties', { android: { usesCleartextTraffic: allowCleartext, buildArchs } }],
    [
      'expo-camera',
      {
        cameraPermission: 'Retain, sunucunun QR kodunu okumak ve tahtanın fotoğrafını çekmek için kamerayı kullanır.',
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
    'expo-secure-store',
    ['expo-notifications', { color: '#0E1830' }],
    'expo-sqlite',
    './plugins/withReleaseSigning.js',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    allowCleartext,
    eas: {
      projectId: "1e2febf8-7b48-4695-98ce-ea28d3174d1c",
    },
  },
};

export default config;
