# Cihaz testleri

Birincil cihaz: **Samsung Galaxy S24, Android 14, One UI 6.1.** Test matrisi README §6.9'dadır. Her test satırına tarih, APK sürümü ve sonuç yazılır.

## Test matrisi (README §6.9)

En düşük desteklenen sürüm: **API 24 (Android 7.0)**, Expo SDK 58 / React Native 0.88 `minSdk` değeri (`node_modules/react-native/gradle/libs.versions.toml`).

| Cihaz | Nasıl | Ne test edilir | Tarih / APK | Sonuç |
|---|---|---|---|---|
| Samsung Galaxy S24 (Android 14, One UI 6.1) | Fiziksel, kullanıcı | Her şey; özellikle ekran kapalı uzun kayıt ve pil yönetimi. | | |
| En düşük desteklenen API seviyesi (24) | Emülatör | Açılış, eşleştirme, içe aktarma, çalışma. | 2026-12-13, yerel debug x86_64 (`1f107d0`+) | Açılış ve elle eşleştirme geçti. Klavye eşleştirme alanlarını örtüyordu, düzeltildi. İçe aktarma ve çalışma Faz 4–6'da. |
| Android 10 ve Android 13 | Emülatör | İzin akışları (bildirim izni farkı). | | |
| En güncel Android, 16 KB sayfa imajı | Emülatör | Açılış ve yerel kütüphaneler. | 2026-12-13, Android 37.2 `google_apis_ps16k`, `PAGE_SIZE` 16384 | Geçti: Skia, Reanimated, Hermes, SQLite, güvenli depo yükleniyor. Gerçek sunucuyla elle eşleştirme geçti. |
| Küçük ekran (ör. 360×640 dp) ve tablet | Emülatör | Düzen, font ölçekleme %200. | 2026-12-13, `wm size/density` ile 320×640, 360×640, 800×1280 dp | Hatalar bulundu ve düzeltildi (`1f107d0`): kelime ortasında bölünen başlık, iki satıra taşan sayaç, %200'de kesilen satırlar (Android 14+ doğrusal olmayan ölçek), kırpılan sekme adları, gök alanını aşan başlık. Düzeltmeden sonra bozulma yok. |
| Düşük RAM'li cihaz profili (2–3 GB) | Emülatör | Soğuk açılış, düşük sınıf görsel davranışı. | 2026-12-13, API 24, 2 GB | Açılıyor; düşük sınıf: gök 4 s arayla piksel piksel aynı (statik). 4 GB'lık emülatörde bulutlar akıyor. |
| Çeşitli gerçek cihazlar (isteğe bağlı) | Firebase Test Lab ücretsiz kotası, Robo testi | Açılış ve çökme taraması. | | |

Emülatörler bu makinede: Android SDK `E:\Android\Sdk`, AVD'ler `E:\Android\avd` (WHPX hızlandırma). Emülatör x86_64 olduğu için yerel derleme `./gradlew assembleDebug -PreactNativeArchitectures=x86_64` ile yapılır; EAS geliştirme APK'sı yalnızca arm64-v8a.

## Faz 0: kayıt keşfi

Uygulama "Kayıt testi" ekranıyla açılır. Her test sonunda "Sonucu paylaş" ile `session.json` gönderilir.

Ön hazırlık (S24): Ayarlar → Pil → Arka plan kullanım sınırları → **Hiç uyumayan uygulamalar** → Retain'i ekle. Ayarlar → Uygulamalar → Retain → Pil → **Kısıtlanmamış**.

| # | Test | Strateji | Parça | Pil ayarı | Süre | Tarih / APK | Sonuç |
|---|---|---|---|---|---|---|---|
| 1 | Hızlı deneme, ekran kapalı | Akış | 1 dk | Hiç uyumayan | 10 dk | | |
| 2 | Hızlı deneme, ekran kapalı | Döndürme | 1 dk | Hiç uyumayan | 10 dk | | |
| 3 | Kabul testi, ekran kapalı | Kazanan strateji | 5 dk | Hiç uyumayan | 30 dk | | |
| 4 | Pil ayarı olmadan, ekran kapalı | Kazanan strateji | 5 dk | Varsayılan (Optimize) | 30 dk | | |

Her test için bakılacaklar (`session.json`):
- Bütün parçalar var mı, `appState` "background" iken de oluşmuşlar mı?
- `audioMs` toplamı, gerçek süreye ne kadar yakın? (Akışta fark ~0 olmalı.)
- `deadRatio` 0'a yakın mı? 1'e yakın parça, mikrofonun kesildiğini gösterir.
- Döndürmede `overlapMs` ve parça başlarında sessizlik var mı (birkaç parçayı "Dinle" ile dinle).
- `maxTickDriftMs`: arka planda JS zamanlayıcılarının ne kadar geciktiği.
- `events` içinde `error` var mı?

## Faz 5 ve sonrası

(README §12.2 listesi buraya taşınacak.)
