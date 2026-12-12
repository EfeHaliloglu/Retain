# İlerleme günlüğü

En yeni kayıt en üstte. Her faz sonunda: ne yapıldı, ne test edildi, açık kalanlar.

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
- EAS girişi (kullanıcı) → `eas init` → `preview` APK → S24'e kurulum (0.5, 0.6).
- S24'te kayıt testleri (`docs/DEVICE_TESTS.md`, 0.10) → ADR-001.
- 16 KB sayfa ve en düşük API emülatör kontrolü (0.6b): makinede Android SDK yok; EAS'in bulut emülatörü veya kullanıcının Android Studio kurulumu gerekecek.
- Kullanıcının kör döküm değerlendirmesi (0.15).
