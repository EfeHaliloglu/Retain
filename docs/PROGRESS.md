# İlerleme günlüğü

En yeni kayıt en üstte. Her faz sonunda: ne yapıldı, ne test edildi, açık kalanlar.

## Faz 1: Backend çekirdeği (tamam, `faz-1`)

### 2026-12-13

**Yapıldı**
- `services/api`: Python 3.12, FastAPI, SQLAlchemy 2, psycopg 3, Alembic, `uv`. README §4.1 veri modeli (ek: `tombstones` tablosu silinen kayıtları senkrona bildirmek için; `courses` da `change_seq` taşıyor; `sessions.import_path`, `audio_segments.transcribed_at`, `board_images.processed_at` aşama takibi için).
- Uç noktalar: `health`, `me`, `courses` (CRUD, silme boş derste), `PUT/GET/DELETE sessions/{id}`, `segments/{seq}` (201/200/409, sha256 denetimi), `import`, `images/{id}` (Pillow ile yeniden kodlama, EXIF temizliği, uzun kenar 2000 px), `bookmarks`, `notes`, `finalize` (oturum `failed` ise "yeniden dene"), `status` (ETag/304), `sync` (global imleç, sayfalama, `deleted`). Hatalar RFC 9457.
- Kuyruk: `FOR UPDATE SKIP LOCKED`, kısmi benzersiz indeksle tekilleştirme, üstel geri çekilme, `RetryLater` (kota/503: hak düşmez), takılı iş geri alma. Orkestratör `advance_session()` durum makinesinin tek merkezi.
- Hat aşamaları sağlayıcı arayüzleriyle yazıldı; Faz 1'de `FakeSTT`/`FakeLLM` ve `AUDIO_BACKEND=passthrough`. Faz 2'de yalnızca gerçek adaptörler ve ffmpeg eklenecek. `transcript_format.py` (§5.2) ve `strict_schema()` şimdiden hazır.
- Prompt taslakları: `consolidate.v1`, `cards.v1`, `quiz.v1`, `verify.v1`, `board.v1` (Faz 2.7'de ölçülerek iyileştirilecek).
- `app.cli`: `pair` (terminalde QR + `pair.png`), `devices`, `revoke`, `migrate`, `run-jobs`.
- `app.devdb`: Docker'sız gömülü PostgreSQL (`pgserver` ikili dosyaları). Windows'ta `initdb` Türkçe bölge ayarında çöktüğü için `--no-locale`.
- `Dockerfile` (ffmpeg dahil, api ve worker aynı imaj), `infra/docker-compose.yml`, `infra/.env.example`.
- `scripts/gen-api-types.sh` → `apps/mobile/src/api/schema.d.ts` (`npm run gen:api`).

**Test edildi**
- `ruff check`, `ruff format --check`, `pyright` (0 hata), `pytest` 41/41: birimler, API, yüklemeler, uçtan uca hat (ses segmentli, içe aktarılan, yalnızca not, yalnızca fotoğraf), doğrulama, hata → yeniden dene, `partial`, kuyruk, eşzamanlı iş alma, senkron sayfalama.
- Gerçek uvicorn + `curl`: pair → oturum → segment → finalize → `run-jobs` → `ready`.

**Testlerin yakaladığı hatalar**
- `ON CONFLICT` kısmi indeks koşulu parametreli yazılınca eşleşmiyordu.
- Uzun ömürlü ORM oturumu bayat oturum durumunu okuyordu (`populate_existing` eklendi).
- UUIDv7 aynı milisaniyede sıralı değildi (RFC 9562 sayaç yöntemi).
- `pair` komutu Windows'ta çıktı yönlendirilince QR karakterlerinde çöküyordu.

**Docker denemesi (kullanıcı Docker Desktop kurdu)**
- `docker compose -f infra/docker-compose.yml up -d --build`: `db`, `api`, `worker` ayakta; migration açılışta çalışıyor; `health`, `pair` (konteyner içinde), oturum, segment yükleme, `finalize` çalıştı.
- Docker'ın yakaladığı iki hata düzeltildi: `config.py` imajdaki daha sığ klasör yapısında açılışta çöküyordu; worker, sağlayıcı kurulamayınca iş parçacığını kaybediyordu (artık 30 s'de bir yeniden dener).
- `pair` artık önce QR dosyasını yazıp sonra cihazı kaydediyor (dosya yazılamazsa yetim cihaz kalmıyor).
- Kullanıcının kurduğu yerel PostgreSQL 19'da veritabanı oluşmamış: kurucunun `initdb` adımı Windows bölge adındaki "ü" harfinde düştü ("Turkish_Türkiye.1254" contains non-ASCII characters). Servis ve veri klasörü yok. Geliştirme Docker'daki PostgreSQL 17 ile, testler gömülü PostgreSQL ile yürüdüğü için yerel kurulum gerekmiyor.
- **Karar (Faz 4 öncesi karar noktası):** Sunucu Docker Desktop ile çalışır.

## Faz 0: Keşif ve risk avı (sürüyor)

### 2026-12-13

**Yapıldı**
- Repo: GitHub `EfeHaliloglu/Retain`, `main`. `.gitignore`, `.gitattributes`, `.editorconfig`. Örnek ses kayıtları ve `infra/.env` git dışında.
- Mobil: `apps/mobile`, Expo SDK 58.1 (React Native 0.88, React 19.3, TypeScript 6 strict), Expo Router (`src/app`). Ad **Retain**, paket **`com.retain.app`**. `expo-audio` arka planda kayıt açık; birleşik manifestte `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE` var. `eas.json`: `development`, `preview`, `production` profilleri, hepsi APK.
- Kayıt keşfi ekranı (`src/screens/recording-spike`) ve motoru (`spike-engine.ts`), iki stratejiyle:
  - **Akış:** Tek MediaRecorder, tek ADTS (`.aac`) dosyası, hiç durmaz; tamamlanmış çerçeveler belirli aralıklarla parça dosyalarına kesilir. Neden: expo-audio'nun kayıt servisi, kayıtlı kaydedici kalmayınca kendini durduruyor (`AudioRecordingService.unregisterRecorder`). Android 14'te ekran kapalıyken servisi yeniden başlatmak engellenebilir. Akışta servis hiç durmaz, parça arası boşluk yapısal olarak sıfırdır, uygulama çökse de dosya son tam çerçeveye kadar okunur.
  - **Döndürme:** README'deki ilk Plan A; yeni kaydedici eskisi durmadan başlatılır (bindirme).
  - Ölçümler: parça süresi (ADTS çerçevelerinden), boyut, seviye istatistikleri, "ölü" örnek oranı, ön/arka plan durumu, bindirme süresi, zamanlayıcı kayması, olaylar. `session.json` her parçadan sonra diske yazılır ve paylaşılabilir.
- Saf mantık ve testler: `rotation.ts` (sessizlikte döndürme kararı), `adts.ts` (ADTS çerçeve ayrıştırma ve güvenli kesme), `lib/time.ts`. Toplam 19 Jest testi.
- AI keşfi (`scripts/spike_stt.py`, `scripts/gemini_smoke.py`): Gemini Interactions API çalışıyor. Groq Whisper (iki model) ve Gemini Transcribe karşılaştırıldı; Gemini `gemini-4-hydrogen` ile şemalı kart ve test üretildi. Kararlar: [ADR-002](adr/002-yaziya-dokme.md), [ADR-003](adr/003-dil-modeli.md).
- Araçlar: Expo eklentisi (Claude Code), `gemini-api-dev` skill'i.

**Test edildi**
- `npx tsc --noEmit`, `npx expo lint`, `npx jest` (19/19), `npx expo-doctor` (20/20): geçti.
- `uv run scripts/spike_stt.py` 4 dk kesit ve 54 dk tam ders üzerinde: sonuçlar ADR-002'de.

**Önemli bulgu**
- Whisper'a terim listesi `prompt` olarak verilince liste dökümün içine sızıyor (54 dk'da 11 kez) ve konuşmanın ~%22'si kayboluyor. README ve plan buna göre güncellendi: Whisper'a ipucu verilmez.

**Açık kalanlar**
- ~~EAS girişi → `eas init` → `preview` APK~~ (tamam, 2026-12-13). S24'e kurulum (0.6).
- S24'te kayıt testleri (`docs/DEVICE_TESTS.md`, 0.10) → ADR-001.
- 16 KB sayfa ve en düşük API emülatör kontrolü (0.6b): makinede Android SDK yok; EAS'in bulut emülatörü veya kullanıcının Android Studio kurulumu gerekecek.
- Kullanıcının kör döküm değerlendirmesi (0.15).
