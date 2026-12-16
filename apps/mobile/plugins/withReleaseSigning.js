/**
 * Yerel sürüm imzalama config plugin'i (Faz 9.1, README §9.3).
 *
 * Gizli değerler repoya girmez; yalnızca `RETAIN_KEYSTORE_*` ortam değişkenleri tanımlıysa
 * `android/app/build.gradle` içine `signingConfigs.release` bloğunu ekler ve `release` buildType'ını
 * buna bağlar. Değişkenler yoksa (geliştirme derlemesi veya EAS imzalama) gradle'a dokunmaz.
 *
 * Ortam değişkenleri:
 * - RETAIN_KEYSTORE_PATH
 * - RETAIN_KEYSTORE_PASSWORD
 * - RETAIN_KEY_ALIAS
 * - RETAIN_KEY_PASSWORD
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// retain-release-signing';

function withReleaseSigning(config) {
  const storeFile = process.env.RETAIN_KEYSTORE_PATH;
  const storePassword = process.env.RETAIN_KEYSTORE_PASSWORD;
  const keyAlias = process.env.RETAIN_KEY_ALIAS;
  const keyPassword = process.env.RETAIN_KEY_PASSWORD;

  if (!storeFile || !storePassword || !keyAlias || !keyPassword) {
    return config;
  }

  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes(MARKER)) return mod;

    const releaseBlock = `        release {
            ${MARKER}
            storeFile file(System.getenv("RETAIN_KEYSTORE_PATH"))
            storePassword System.getenv("RETAIN_KEYSTORE_PASSWORD")
            keyAlias System.getenv("RETAIN_KEY_ALIAS")
            keyPassword System.getenv("RETAIN_KEY_PASSWORD")
        }`;

    contents = contents.replace(
      /(signingConfigs\s*\{\s*\n)/,
      `$1${releaseBlock}\n`,
    );
    contents = contents.replace(
      /(release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release',
    );
    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withReleaseSigning;
