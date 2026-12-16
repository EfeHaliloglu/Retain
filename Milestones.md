# Retain — Kilometre Taşları

> Son güncelleme: 12 Aralık 2026

Bu belge, [README.md](README.md)'de tanımlanan uygulamanın **adım adım uygulama planıdır.** README ürünün ne olduğunu ve nasıl çalıştığını anlatır; bu dosya neyin hangi sırayla yapılacağını, her adımın ne zaman bitmiş sayılacağını ve hangi noktada kullanıcıya danışılacağını anlatır. İkisi çelişirse README'deki teknik tanım geçerlidir, sıra ve kapsam bu dosyadan gelir.

---

## İçindekiler

- [Nasıl kullanılır](#nasıl-kullanılır)
- [Bu plan README'nin ilk halinden nasıl ayrılıyor](#bu-plan-readmenin-ilk-halinden-nasıl-ayrılıyor)
- [Genel bakış](#genel-bakış)
- [Faz 0: Keşif ve risk avı](#faz-0-keşif-ve-risk-avı)
- [Faz 1: Backend çekirdeği](#faz-1-backend-çekirdeği)
- [Faz 2: AI hattı](#faz-2-ai-hattı)
- [Faz 3: Tasarım sistemi ve mobil temel](#faz-3-tasarım-sistemi-ve-mobil-temel)
- [Faz 4: Yürüyen iskelet](#faz-4-yürüyen-iskelet)
- [Faz 5: Yakalama](#faz-5-yakalama)
- [Faz 6: Çalışma ve test](#faz-6-çalışma-ve-test)
- [Faz 7: Zenginleştirme](#faz-7-zenginleştirme)
- [Faz 8: Cila, erişilebilirlik, performans](#faz-8-cila-erişilebilirlik-performans)
- [Faz 9: Sürüm ve dağıtım](#faz-9-sürüm-ve-dağıtım)
- [Her fazda tekrarlanan işler](#her-fazda-tekrarlanan-işler)
- [Karar noktaları](#karar-noktaları)
- [Kapsam dışı](#kapsam-dışı)

---

## Nasıl kullanılır

1. Fazlar sırayla yapılır. Bir fazın **kabul kriterlerinin hepsi** işaretlenmeden sonrakine geçilmez.
2. Görev bitince kutucuğu bu dosyada işaretle (`- [x]`). Görev yarıda kaldıysa işaretleme; `docs/PROGRESS.md` içine nedenini yaz.
3. Her faz sonunda:
   - README §12.3'teki kalite kapılarını çalıştır,
   - `docs/PROGRESS.md`'ye ne yapıldığını, neyin test edildiğini ve açık kalanları yaz,
   - `feat(faz-N): ...` biçiminde commit at,
   - `git push origin main` ile [GitHub reposuna](https://github.com/EfeHaliloglu/Retain) gönder ve faz sonunu `faz-N` etiketiyle işaretle (`git tag faz-N && git push origin faz-N`). Faz içinde de anlamlı her adım commit'lenip push edilebilir; etiket yalnızca kabul kriterleri tamamlanınca atılır.
4. **Durdur ve sor** ile işaretli adımlarda kullanıcıdan bilgi veya fiziksel test gerekir. Tahminle ilerleme.
5. Büyüklük etiketleri göreli efordur: **S** (birkaç saat), **M** (bir iki gün), **L** (birkaç gün), **XL** (bir haftaya yakın).
6. Bir görev planda olmayan bir karar gerektirirse `docs/adr/` altına kısa bir ADR yaz ve bu dosyadaki [Karar noktaları](#karar-noktaları) tablosuna ekle.

---

## Bu plan README'nin ilk halinden nasıl ayrılıyor

README'nin ilk sürümündeki yol haritası (Faz 0–8) bu dosyaya taşındı ve yeniden düzenlendi. Değişiklikler ve gerekçeleri:

### Ad ve marka

| Değişiklik | Neden |
|---|---|
| Uygulamanın adı **Çiy → Retain**. Marka cümlesi "Bir kez duy, aklında kalsın." | Kullanıcının kararı. "Retain" (akılda tutmak) ürünün işini doğrudan söylüyor. |
| "Çiy haritası" → **"Hafıza haritası"**; `ciy-recorder` → `retain-recorder`; `CIY_*` → `RETAIN_*` ortam değişkenleri; repo kökü `retain/`. | Adla tutarlılık. |
| Gündüz göğü / gece zemini tasarım konsepti ve yoğuşma (çiy) metaforu **korundu.** `dew` renk token'ı ve damla simgesi kalıyor. | Konsept markadan bağımsız olarak güçlü; "gündüz duyulan, gece yoğuşur" fikri "akılda kalma"yı görsel olarak anlatıyor. |

### Eklenenler

| Ekleme | Kod | Neden |
|---|---|---|
| **Hızlı not:** kayıt sırasında zaman damgalı yazılı not; yalnızca nottan oluşan oturum. Notlar AI için hem önem sinyali hem kaynak (`n..` kimliği). | M13 | Ürün tanımı "ses kaydı, fotoğraf ya da not ekleyerek" diyor; ilk README'de yazılı not yoktu. |
| **Ders programı:** o saatteki ders kendiliğinden seçilir, isteğe bağlı "ders başlıyor" bildirimi. | S10 | Derse girerken geçen 10 saniyeyi ve yanlış derse kayıt hatasını ortadan kaldırır. Ucuz: yalnızca telefonda bir tablo. |
| **Derse sor:** oturuma veya bütün derse kaynağa bağlı soru sorma. | S11 | Kartlar "ne öğreneceğim"i, Derse sor "hoca tam olarak ne dedi"yi çözer. Transkript zaten önbellekli bağlamda olduğu için vektör veritabanı gerekmez. |
| **Tekrar geçmişi yedeği** sunucuya. | S12 | İlk planda tekrar geçmişi yalnızca telefondaydı; keystore kaybı veya telefon değişimi aylar süren FSRS verisini siliyordu. "Sonrası"ndan kapsama alındı. |
| **İçe aktarılan uzun dosyalar için `/import` uç noktası** ve sunucuda bölme. | — | İlk tasarımda gizli bir hata vardı: 90 dakikalık bir dosya hem 50 MB segment sınırını hem Groq'un 25 MB sınırını aşıyordu. |
| **Faz 0'a yazıya dökme ve yapılandırılmış çıktı keşfi** (ADR-002). | — | Türkçe teknik terimlerde döküm kalitesi, kayıt motorundan sonraki en büyük risk. Hattı kurmadan önce gerçek örnekle ölçülmeli. |
| **Faz 4: Yürüyen iskelet.** Kayıt motoru bitmeden, içe aktarılan gerçek bir dersle uçtan uca akış. | — | İlk planda kullanıcı uygulamadan ilk değeri Faz 4–5'in sonunda görüyordu. Artık Faz 4'te görüyor; sonraki her şey çalışan bir akışın üstüne eklenir. |
| Kayıt bildiriminden "İşaret koy" (yalnızca Plan B ile). | Could | Telefonun kilidini açmadan işaret koymak, derste en sık yapılacak hareket. |
| **Gemini dil modeli sağlayıcısı** (`LLM_PROVIDER=gemini`), Claude'un yanında. | — | Google AI Studio'nun ücretsiz katmanı uygulamayı sıfır maliyetle çalıştırmaya izin veriyor (Groq ücretsiz katmanıyla birlikte). Varsayılan, Faz 0'da iki sağlayıcının kartları karşılaştırılarak seçilir (ADR-003). |
| **Bütün Android telefonlarda çalışma** (README §6.9): evrensel APK, üreticiye özel pil adımları, 16 KB sayfa uyumu, ekran boyutları, zayıf telefon davranışı, test matrisi. | — | Kullanıcının isteği. Birincil test cihazı Samsung Galaxy S24. |

### Çıkarılanlar ve ertelenenler

| Çıkarılan | Neden | Yerine |
|---|---|---|
| OpenAI ve yerel `faster-whisper` yazıya dökme sağlayıcıları | Tek kullanıcılı bir araçta üç sağlayıcı, üç kat test ve bakım demek. | Yalnızca Groq + testler için `fake`. `STTProvider` arayüzü korunur. |
| Uzun kayıtlar için map-reduce özetleme | 3 saatlik Türkçe ders ≈ 50–70 bin token; tek çağrıya sığıyor. | 90 dakikayı aşan kayıtlarda kart ve test üretimi bölüm gruplarıyla birkaç çağrıya bölünür; eşik aşılırsa uyarı. |
| Gürültü tabanlı Skia gök shader'ı (ilk sürümde) | Performans riski yüksek, ilk izlenime katkısı gradyandan çok farklı değil. | Skia gradyanı + 2–3 bulut yolu. Shader yalnızca Faz 8'de, bütçe izin verirse. |
| Font genişlik ekseninin sürekli animasyonu (sayacın "nefes alması", sekmenin genişlemesi) | React Native'de değişken eksen desteği zayıf; Skia Paragraph ile yapmak pahalı ve kırılgan. | Statik kesitler arasında 180 ms çapraz geçiş. Nefes alma işini güneş halesi yapar. |
| Cloudflare Tunnel ve VPS + Caddy yollarının uçtan uca testi | Kullanıcı tek bir yol kullanacak. | Yalnızca seçilen yol test edilir; diğerleri rehberde kısa not. |

### Yeniden sıralananlar

- **Toplantı modu** (Must, M10) ayrı bir zenginleştirme değil, Faz 5'te yakalamayla birlikte gelir.
- **Bütçe koruması** Faz 7'den Faz 2'ye alındı: ilk gerçek API çağrısından itibaren sürpriz fatura riski var. Maliyet *ekranı* Faz 7'de kalır.
- **Tahta fotoğrafı (görsel model)** Faz 2'den Faz 5'e taşındı: fotoğraf yakalama ile aynı fazda, uçtan uca test edilebilir halde gelir.

---

## Genel bakış

```mermaid
flowchart LR
  F0["Faz 0<br/>Keşif ve risk avı"] --> F1["Faz 1<br/>Backend çekirdeği"]
  F1 --> F2["Faz 2<br/>AI hattı"]
  F0 --> F3["Faz 3<br/>Tasarım sistemi<br/>ve mobil temel"]
  F2 --> F4["Faz 4<br/>Yürüyen iskelet"]
  F3 --> F4
  F4 --> F5["Faz 5<br/>Yakalama"]
  F5 --> F6["Faz 6<br/>Çalışma ve test"]
  F6 --> F7["Faz 7<br/>Zenginleştirme"]
  F7 --> F8["Faz 8<br/>Cila"]
  F8 --> F9["Faz 9<br/>Sürüm"]
```

Faz 3, Faz 1 ve 2'ye bağlı değildir; tek bir ajan çalıştığı için yine de sırayla yapılır. Faz 4 hem sunucuya hem tasarım sistemine ihtiyaç duyan ilk fazdır.

| Faz | Ad | Bitince kullanıcı ne görür | Büyüklük |
|---|---|---|---|
| 0 | Keşif ve risk avı | Telefonda kurulu APK; ekran kapalı kayıt ölçümleri; örnek kaydın dökümü ve ilk kartlar | L |
| 1 | Backend çekirdeği | Docker'da çalışan sunucu; sahte hatla `ready` olan oturum | L |
| 2 | AI hattı | Gerçek ses veya nottan kaynağa bağlı özet, kart ve test (henüz telefonda değil) | L |
| 3 | Tasarım sistemi ve mobil temel | Vitrin ekranı, ufuk geçişi, QR ile eşleştirme | L |
| 4 | Yürüyen iskelet | İçe aktarılan gerçek bir dersin özeti ve kartları telefonda | M |
| 5 | Yakalama | Ekran kapalı kayıt, işaret, tahta, not, toplantı modu, arşiv, ders programı | XL |
| 6 | Çalışma ve test | FSRS ile çalışma, mini test, yanlışlardan kart, hatırlatma | L |
| 7 | Zenginleştirme | Kaynağı dinle, kart düzenleme, canlı mod, Derse sor, karma sınav, arama, dışa aktarma | XL |
| 8 | Cila, erişilebilirlik, performans | Yoğuşma anı, TalkBack, 60 fps, tasarım incelemesi | L |
| 9 | Sürüm ve dağıtım | İmzalı APK, HTTPS sunucu, yedekler, kullanıcı rehberi | M |

**MVP çizgisi:** Faz 6 sonunda README §1.4'teki bütün Must maddeleri (M1–M13) çalışır durumdadır. Faz 7 ve sonrası Should ve Could maddeleri ile kalitedir.

---

## Faz 0: Keşif ve risk avı

**Amaç:** Uygulamanın var olma koşullarını kanıtlamak: APK kullanıcının telefonuna kuruluyor mu, ekran kapalıyken saatlerce kayıt alınabiliyor mu, Türkçe ders sesi yeterli kalitede yazıya dökülüp karta çevrilebiliyor mu? Bunlardan biri başarısızsa plan değişir.

**Verilmiş kararlar:**
- Görünen ad **Retain**, paket adı **`com.retain.app`**.
- Birincil test cihazı **Samsung Galaxy S24, Android 14, One UI 6.1**; hedef bütün Android telefonlar (README §6.9). Android 14 olduğu için mikrofon foreground service türü ve `FOREGROUND_SERVICE_MICROPHONE` izni zorunlu; servis yalnızca uygulama ön plandayken başlatılabilir.
- Repo: https://github.com/EfeHaliloglu/Retain (dal: `main`).
- Örnek kayıt hazır: `samples/` (Necati Çelik, Temel Fizik 1, Ders 1; bkz. `samples/README.md`).

**Durdur ve sor (fazın başında):**
- Derleme yolu: EAS (ücretsiz Expo hesabı) mı, yerel Android SDK mı? Geliştirme makinesi Windows; EAS'in `--local` seçeneği Windows'ta çalışmaz, yerel derleme `gradlew.bat` ile olur. Makinede JDK 24 var ama Android SDK, `adb` ve Docker yok. **Öneri: EAS** (kurulum gerektirmez, indirme bağlantısı verir).
- API anahtarları: `GROQ_API_KEY` ve `GEMINI_API_KEY` (ikisi de ücretsiz), isteğe bağlı `ANTHROPIC_API_KEY`. Nasıl alınacağı README §11.1'de.

### 0.A Repo ve iskelet
- [x] 0.1a Repo oluşturuldu ve belgeler ilk commit ile GitHub'a gönderildi.
- [x] 0.1 `.gitignore`'u genişlet (Node, Python, Android, `.env`, keystore dosyaları), `.editorconfig`, `.gitattributes` (satır sonları). **S**
- [x] 0.2 README §3.3'teki klasör iskeleti; `docs/PROGRESS.md`, `docs/adr/000-sablon.md`, `docs/DEVICE_TESTS.md` (boş şablon). **S**
- [x] 0.3 `apps/mobile`: en güncel kararlı Expo SDK (≥ 58), TypeScript `strict`, Expo Router, `expo-dev-client`, `app.config.ts` (`name: "Retain"`, `android.package: "com.retain.app"`), `eas.json` (README §9.2; APK evrensel, bütün mimariler). **M**
- [x] 0.4 `docs:sync` yerine Expo eklentisinin skill'leri, sürüme sabitlenmiş `docs.expo.dev/versions/v58.0.0` sayfaları ve `node_modules` içindeki tip tanımları kullanılıyor. SDK'nın `minSdkVersion` ve `targetSdkVersion` değerleri ilk derlemenin `expo config` çıktısından okunup ADR-001'e yazılacak. **S**

### 0.B İlk APK
- [x] 0.5 *(EAS `preview` APK, kayıt keşfi ekranıyla)* "Merhaba Retain" ekranlı development build'i seçilen yolla üret. **M**
- [ ] 0.6 **Durdur ve sor:** Kullanıcı APK'yı S24'e kursun ve açıldığını doğrulasın (Samsung'da "Bilinmeyen uygulamaları yükle" izni ve Otomatik Engelleyici / Auto Blocker kapalı olmalı). Kurulum adımlarını `docs/USER_GUIDE.md` taslağına not et. **S**
- [x] 0.6b Cihaz uyumluluğu temeli: aynı APK'nın en düşük desteklenen API seviyesindeki ve 16 KB sayfa boyutlu en güncel Android emülatöründe açıldığını doğrula; `docs/DEVICE_TESTS.md`'ye README §6.9 test matrisini kopyala. **M**

### 0.C Kayıt keşfi (Plan A)
- [x] 0.7 `src/features/recording/rotation.ts`: sessizlikte rotasyon kararını veren **saf fonksiyon** (README §6.3: 240 s eşiği, 700 ms sessizlik, gürültü tabanı +6 dB, 360 s üst sınırı). Sahte saat ve seviye dizileriyle Jest testleri. **M**
- [x] 0.8 *(kod hazır, cihazda denenecek)* `expo-audio` config plugin'i (arka planda kayıt açık), ses modu, metering. Test ekranı: Başlat, Bitir, segment listesi, her segmentin süresi ve dosya boyutu. Segmentler biter bitmez `documentDirectory/recordings/{sessionId}/{seq}.m4a` konumuna taşınır. **L**
- [x] 0.9 Ölçüm kaydı: her rotasyonun zamanı, segmentler arası boşluk (ms), arka planda mı gerçekleştiği. Sonuç JSON dosyası olarak dışa aktarılabilir (paylaşım menüsüyle), böylece kullanıcı sonucu gönderebilir. **M**
- [ ] 0.10 **Durdur ve sor:** Kullanıcı S24'te önce Retain'i "Hiç uyumayan uygulamalar" listesine eklesin, sonra ekran kapalıyken 30 dakikalık kayıt yapsın ve ölçüm dosyasını göndersin. Ardından segmentlerden birkaçını dinleyerek sessizleşen segment olup olmadığını kontrol etsin. İkinci deneme listeye **eklemeden** yapılır; fark, onboarding adımının ne kadar zorunlu olduğunu gösterir. **S**
- [ ] 0.11 `docs/adr/001-kayit-motoru.md`: Plan A mı Plan B mi, ölçümlerle (karar kriteri README §6.3). **S**
- [ ] 0.12 *(Yalnızca Plan B seçilirse)* `modules/retain-recorder`: Kotlin foreground service, `MediaRecorder` ve `setNextOutputFile` ile boşluksuz segment geçişi, `onSegmentFinished` olayı. Aynı 30 dakikalık test tekrarlanır. **XL**

### 0.D Yazıya dökme ve AI keşfi
- [x] 0.13 `scripts/spike_stt.py`: `samples/fizik1_ders1_sample_4dk.m4a` kaydını Groq `whisper-large-v3` ve `whisper-large-v3-turbo` ile `verbose_json` olarak yazıya dök; iki çıktıyı yan yana Markdown olarak kaydet (süre, maliyet tahmini, düşük `avg_logprob` oranı, "boyut analizi", "dimensional", birim adları gibi terimlerin doğruluğu). **M**
- [x] 0.14 *(yalnızca Gemini; Claude anahtarı yok)* Aynı script içinde aynı transkriptten (§5.2 biçimi) yapılandırılmış çıktıyla 8 kart ve 4 soru: bir kez Gemini (ücretsiz katman), anahtar verildiyse bir kez Claude. Şemaya uygunluğu ve atıfların gerçek segmentlere gittiğini kontrol et. Parametre adlarını iki sağlayıcının güncel dokümanından doğrula. **M**
- [ ] 0.15 **Durdur ve sor:** Kullanıcı iki dökümü ve iki sağlayıcının kartlarını (hangisinin hangisi olduğunu bilmeden, A/B olarak) okuyup puanlasın. **S**
- [x] 0.16 *(önerildi, 0.15 bekleniyor)* `docs/adr/002-yaziya-dokme.md`: STT model seçimi, saatlik maliyet, gözlenen hata türleri, ders sözlüğünün (S9) önceliği. **S**
- [x] 0.17 `docs/adr/003-dil-modeli.md`: varsayılan `LLM_PROVIDER` (kullanıcının kör puanlaması, maliyet, ücretsiz katman sınırları, veri kullanımı şartları). **S**

**Kabul kriterleri**
- [ ] APK kullanıcının telefonunda açılıyor.
- [ ] 30 dakikalık ekran kapalı kayıt yaklaşık 6 segment halinde eksiksiz; segmentler `documentDirectory` altında.
- [ ] ADR-001 ölçümlerle yazıldı; Plan B seçildiyse `retain-recorder` aynı testi geçiyor.
- [ ] ADR-002 ve ADR-003 yazıldı; örnek kayıttan şemaya uygun, kaynağa bağlı kartlar üretildi.
- [ ] APK, S24'e ek olarak en düşük desteklenen API seviyesindeki ve 16 KB sayfa boyutlu emülatörde açılıyor.
- [ ] `rotation.ts` testleri yeşil.

---

## Faz 1: Backend çekirdeği

**Amaç:** AI'sız ama eksiksiz bir sunucu: eşleştirme, yükleme, kuyruk, durum makinesi ve senkron. Hat aşamaları sahte sağlayıcılarla çalışır; böylece Faz 2'de yalnızca aşamaların içi doldurulur.

### 1.A Proje ve veri
- [x] 1.1 `services/api`: `uv` projesi, Python 3.12+, FastAPI, Pydantic v2, `pydantic-settings` ile `config.py`; `ruff`, `pyright`, `pytest` ayarları. **S**
- [x] 1.2 SQLAlchemy 2 modelleri (README §4.1; `notes` ve `review_backups` dahil), UUIDv7 yardımcıları, global `change_seq` sequence'i ve her yazmada güncellenmesi. **M**
- [x] 1.3 Alembic ilk migration'ı; `alembic upgrade head` boş veritabanında temiz çalışıyor. **S**

### 1.B Kimlik ve uç noktalar
- [x] 1.4 `app/cli.py pair --name`: token üretimi, yalnızca `sha256` saklama, terminalde ASCII QR ve `pair.png`. `revoke <device_id>`. **M**
- [x] 1.5 Bearer kimlik doğrulama bağımlılığı; RFC 9457 `problem+json` hata işleyicisi. **S**
- [x] 1.6 `health`, `me`, `courses` (CRUD), `PUT sessions/{id}` (idempotent). **M**
- [x] 1.7 Yüklemeler: `segments/{seq}` (aynı hash `200`, yeni `201`, farklı hash `409`), `import` (tek büyük dosya, akış halinde diske yazma), `images/{id}` (Pillow ile yeniden kodlama, EXIF temizliği), `bookmarks`, `notes`. Boyut ve içerik türü sınırları. **L**
- [x] 1.8 `finalize`, `status` (ETag ile), `GET sessions/{id}` (tam paket), `DELETE sessions/{id}`, `GET sync?cursor=`. **M**
- [x] 1.9 Depolama katmanı: UUID tabanlı yollar, kullanıcının dosya adı hiçbir zaman yol olmaz, oturum silinince dosyalar silinir. **S**

### 1.C Kuyruk ve worker
- [x] 1.10 `jobs` kuyruğu: `FOR UPDATE SKIP LOCKED`, üstel geri çekilme (5 s → 30 dk, en fazla 5 deneme), 10 dakikadan uzun kilitli işlerin geri alınması. **M**
- [x] 1.11 `advance_session()` orkestratörü: README §4.3 durum makinesi tek yerde. Sahte aşamalar (`split`, `normalize`, `transcribe`, `consolidate`, `cards`, `quiz`, `verify`, `finalize`) fixture çıktısı yazar. **M**
- [x] 1.12 `FakeSTT` ve `FakeLLM` sağlayıcıları; `tests/fixtures/` altında kayıtlı yanıtlar. **S**

### 1.D Altyapı ve sözleşme
- [x] 1.13 `Dockerfile` (ffmpeg kurulu, `api` ve `worker` aynı imaj), `infra/docker-compose.yml` (`db`, `api`, `worker`), `infra/.env.example` (README §11). **M**
- [x] 1.14 `scripts/gen-api-types.sh`: OpenAPI şemasından `apps/mobile/src/api/schema.d.ts`. Windows'ta Git Bash ile çalıştığı doğrulanır; ayrıca `npm run gen:api` olarak da tanımlanır. **S**
- [x] 1.15 Testler: uçtan uca sahte hat (ses segmentli, içe aktarılan dosyalı, yalnızca not ve yalnızca fotoğraf oturumları), idempotentlik, kuyruk geri alma ve tekrar deneme, `409` çakışmaları, senkron imleci. **L**

**Kabul kriterleri**
- [x] `docker compose up -d --build` ile her şey ayağa kalkıyor; `GET /v1/health` yanıt veriyor.
- [x] `pytest` yeşil (idempotentlik ve kuyruk testleri dahil). *(41 test; gömülü PostgreSQL ile)*
- [x] `curl` ile pair → oturum → segment → finalize → sahte hat → `ready` akışı çalışıyor.
- [x] OpenAPI'den mobil TS tipleri üretiliyor ve `git diff` temiz.

---

## Faz 2: AI hattı

**Amaç:** Sahte aşamaların yerine gerçeklerini koymak. Bu fazın sonunda sunucu, gerçek bir ses kaydını veya bir not metnini kaynağa bağlı özete, kartlara ve teste çeviriyor.

### 2.A Ses
- [x] 2.1 `split`: içe aktarılan dosyayı ffmpeg ile ~5 dakikalık parçalara böl; mümkünse bölme noktasını `silencedetect` ile sessizliğe denk getir. **M**
- [x] 2.2 `normalize`: 16 kHz mono FLAC. `sha256` ile tekrar işleme engeli. **S**
- [x] 2.3 `STTProvider` arayüzü, `stt_groq.py` (varsayılan, `prompt` yok) ve `stt_gemini.py` (`gemini-transcribe-1`, `custom_vocabulary`, kelime zaman damgaları); Groq başarısız olursa Gemini'ye düşme; 429/503'te `retry-after` ve geri çekilme (ADR-002). **L**
- [x] 2.4 Zaman damgası birleştirme (`offset_ms`), global `idx`, düşük güvenli segment işareti (`[?]`). **S**

### 2.B Metin hattı
- [x] 2.5 `transcript_format.py`: README §5.2 biçimi; `s`, `b` ve `n` kimlikleri; işaretler ve notlar blokları. Birim testleriyle (Türkçe karakterler, 999 üstü segment). **M**
- [x] 2.6 `LLMProvider` arayüzü ve iki adaptör: `llm_anthropic.py` ve `llm_gemini.py`. Ortak `strict_schema()` yardımcısı Pydantic modelinden şema üretir ve sağlayıcının desteklemediği kısıtları ayıklar; yanıt aynı Pydantic modeliyle yeniden doğrulanır; önbellek (Claude: `cache_control`, Gemini: ortak önek); `prompt_version`; ücretsiz kota 429'larında `retry-after`. Aynı fixture testleri iki adaptör için de koşar. **L**
- [x] 2.7 Prompt'lar: `consolidate.v1.md`, `cards.v1.md` (README §5.4 kuralları), `quiz.v1.md` (§5.5), `verify.v1.md`. **L**
- [x] 2.8 Aşamalar: `consolidate`, `cards` (hedef kart sayısı formülü; 90 dakikayı aşan kayıtta bölüm grupları), `quiz` (seçenekleri üretimden sonra karıştırma), `verify` (kaynağa bağlılık + `rapidfuzz` tekrar ayıklama). **L**
- [x] 2.9 Yalnızca not oturumu: transkript yoksa `split`, `normalize` ve `transcribe` atlanır; kart hedefi kelime sayısından hesaplanır. **S**
- [x] 2.10 `regenerate` işi (`cards`, `quiz`, `summary`; isteğe bağlı talimat). Arayüzü Faz 7'de gelir, sunucusu burada hazır olur. **S**

### 2.C Maliyet ve ölçüm
- [x] 2.11 `usage_events` kaydı, `pricing.toml` (kullanıcı güncel fiyatları girer), `MONTHLY_BUDGET_USD` koruması (`budget_exceeded`, iş kaybolmaz, bütçe artınca devam eder), `GET /v1/usage`. **M**
- [x] 2.12 `scripts/eval_cards.py`: kaynağa bağlılık oranı, tekrar oranı, kart uzunluğu ve Bloom dağılımı, işaret ve not karşılama oranı. **M**
- [x] 2.13 `@pytest.mark.live` testleri: `samples/` kayıtları ve bir örnek not metniyle gerçek sağlayıcılar (her iki `LLM_PROVIDER` için). **S**

> **Durum (2026-12-13):** Görevler tamam; kabul kriterleri açık. Bağlılık %44/%87 (hedef %95), `verify.v2` canlı ölçülmedi, Claude canlı testi anahtar bekliyor. Ayrıntı: `docs/PROGRESS.md`.

**Kabul kriterleri**
- [ ] 4 dakikalık örnek kayıtla gerçek sağlayıcılarla uçtan uca test hem `anthropic` hem `gemini` için geçiyor.
- [ ] Bütün çıktılar şemaya uygun; kaynağa bağlılık en az %95 (`eval_cards.py` raporu).
- [ ] Kart sayısı hedef aralıkta; işaretli anların ve önem bildiren notların hepsi kartla karşılanmış.
- [x] Çoktan seçmeli sorularda doğru cevap konumu dengeli (karıştırma testi).
- [ ] Yalnızca not metninden oluşan oturum da kart ve test üretiyor.
- [x] `samples/fizik1_ders1_full.m4a` (54 dk, ~50 MB, tek parça) `/import` ile yüklendiğinde bölünüp işleniyor.
- [x] Oturum maliyeti `usage_events` içinde; bütçe aşımı testte doğru davranıyor.

---

## Faz 3: Tasarım sistemi ve mobil temel

**Amaç:** Ekran yazmadan önce görsel dili ve uygulamanın veri omurgasını kurmak. README §0 kural 5: bu faz bitmeden hiçbir ürün ekranı yazılmaz.

### 3.A Görsel dil
- [x] 3.1 `src/design/tokens.ts`: renkler, saat gökleri, boşluk ölçeği, köşe yarıçapları (README §7.3, §7.5). **S**
- [x] 3.2 `scripts/check_contrast.ts`: bütün metin/zemin çiftleri WCAG AA; geçemeyen değer düzeltilir. **S**
- [x] 3.3 `scripts/make-fonts.py`: Anybody ve Literata'dan statik kesitler (README §7.4); `expo-font` ile yükleme. **M**
- [x] 3.4 `type.ts` ve metin bileşenleri (`Display`, `Timer`, `Title`, `UI`, `CardFront`, `Body`, `Caption`). `tabular-nums` desteği kontrol edilir. **M**
- [x] 3.5 Görsel ilkel bileşenler: `Sky` (Skia gradyanı, cihaz saatine göre palet, 2–3 bulut yolu), `Horizon`, `Sun`, `Slab` (saat göğü şeridiyle), `HorizonNavigator` (ufuk yayla yükselir/alçalır, sekmeler statik kesitler arası çapraz geçişle). **L**
- [x] 3.6 `motion.ts` (yay ayarları, azaltılmış hareket kancası), `haptics.ts` (README §7.7 tablosu, ayardan kapatılabilir). **S**
- [x] 3.7 Kendi SVG ikon seti: güneş, yıldız, tire (not), tahta, damla, katmanlar. **M**
- [x] 3.8 `app/dev/showroom.tsx`: bütün token'lar, tip ölçeği ve Türkçe glif satırı ("ĞğŞşİıÇçÖöÜü — Işığın İzmir'deki ağır gölgesi"), bileşenler, ufuk geçişleri. **M**
- [x] 3.9 Lint koruması: `src/design` dışında hex renk, `fontFamily` ve sayısal boşluk sabitlerini yasaklayan ESLint kuralı (`no-restricted-syntax` veya küçük bir yerel kural). **S**

### 3.B Veri omurgası
- [x] 3.10 `src/i18n/tr.ts`, `en.ts`; `tr-TR` büyük/küçük harf yardımcıları ve testleri (`i/İ`, `ı/I`). **S**
- [x] 3.11 Drizzle şeması (README §6.2; `notes`, `schedule_slots`, `ask_history` dahil) ve migration'lar. **M**
- [x] 3.12 API istemcisi: `openapi-fetch` + üretilmiş tipler + `zod` doğrulaması; React Query ve `zustand` kurulumu; `lib/uuid7.ts`, `lib/logger.ts`. **M**
- [x] 3.13 Eşleştirme ekranı (README §8.1): QR tarama (`expo-camera`) ve elle adres; token `expo-secure-store`'da; `GET /v1/me` ile doğrulama. Geliştirme profilinde şifresiz HTTP yalnızca `development` derlemesinde açık. **M**
- [x] 3.14 Ayarlar iskeleti (sunucu durumu, eşleştirmeyi kaldır, titreşim, azaltılmış hareket). **S**
- [x] 3.15 Cihaz uyumluluğu altyapısı (README §6.9): kenardan kenara çizim ve güvenli alanlar (`react-native-safe-area-context`), cihaz sınıfı ölçümü (düşük sınıfta statik gök), 320 dp genişlik ve tablet düzeni vitrin ekranında kontrol edilir. **M**

> **Durum (2026-12-13):** Vitrin; 320/360 dp, tablet, %200 yazı, Türkçe, API 24 (2 GB) ve 16 KB sayfalı Android 37 emülatörlerinde denendi, bulunan hatalar düzeltildi (`docs/DEVICE_TESTS.md`). Gerçek sunucuyla eşleştirme emülatörde elle adresle geçti. QR'ı kamerayla okutmak ve ufuk geçişinin 60 fps ölçümü telefonda yapılacak.

**Kabul kriterleri**
- [x] Vitrin ekranı bütün token'ları ve bileşenleri gösteriyor; Türkçe glif satırı her kesitte eksiksiz (eksikse Bricolage Grotesque'e geçildi ve ADR yazıldı).
- [x] Kontrast scripti geçiyor.
- [ ] Ufuk geçişi telefonda 60 fps (Perf Monitor ile ölçüldü).
- [x] Gerçek sunucuyla QR eşleştirmesi çalışıyor. (S24, 2026-12-13)
- [x] Lint kuralı ekranlarda sabit renk, font ve boşluk olmadığını doğruluyor.
- [x] Vitrin ekranı küçük ekran, tablet ve en düşük API emülatöründe bozulmadan açılıyor.

---

## Faz 4: Yürüyen iskelet

**Amaç:** Kullanıcının uygulamadan ilk gerçek değeri almasını kayıt motoru bitmeden sağlamak. Telefonun kendi kayıt uygulamasıyla alınmış bir dersi içe aktarıp aynı akşam kartlarını okuyabilmek. Bu fazdan sonra her şey çalışan bir akışın üstüne eklenir.

**Hazır:** `samples/fizik1_ders1_full.m4a` (54 dk); kullanıcı bunu S24'e kopyalayıp içe aktararak test eder.

**Durdur ve sor:** Sunucunun nerede duracağı. Bu fazda telefon ile sunucu aynı Wi-Fi'da olabilir; kalıcı karar Faz 9'da. Makinede Docker yok: Docker Desktop kurulumu ya da sunucuyu Docker'sız (`uv run` + yerel PostgreSQL) çalıştırma seçeneği kullanıcıya sorulur.

- [x] 4.1 Ders seçici (en basit hali: liste ve "Yeni ders" alt sayfası). **S**
- [x] 4.2 İçe aktarma: `expo-document-picker` ile ses dosyası seç, `documentDirectory` altına kopyala, oturumu yerelde oluştur. **S**
- [x] 4.3 `UploadQueue`: README §6.4 durum makinesi saf TypeScript olarak; SQLite'ta kalıcı; en fazla 2 eşzamanlı yükleme; üstel geri çekilme; bağlantı gelince tetiklenme. Jest testleri. **L**
- [x] 4.4 İşleme ekranı (README §8.4): `status` 2 saniyede bir ETag ile yoklanır; aşamalar düz liste; yükleme sırasında ufuk çizgisinde ilerleme ışığı. Yoğuşma animasyonu henüz yok, yalnızca geçiş. **M**
- [x] 4.5 Senkron: `pull.ts` ve `apply.ts` (upsert ve imleç); uygulama ön plana gelince ve işleme bitince çalışır. Jest testleri. **M**
- [x] 4.6 Oturum ekranı v1 (README §8.5): saat göğü başlığı; Özet (TL;DR, bölümler, anahtar noktalar), Tanımlar, Kartlar (salt okunur liste), Döküm. **L**
- [x] 4.7 Arşiv v1: oturumların düz listesi ve durum metni ("Yükleme bekliyor", "Tekrar dene"). Katman görünümü Faz 5'te. **S**
- [x] 4.8 Maestro E2E: elle adres girerek eşleştirme → kısa bir ses dosyasını içe aktarma → oturum ekranında kart görme (sunucu sahte sağlayıcılarla). **M**

**Kabul kriterleri**
- [ ] Kullanıcı gerçek bir ders kaydını içe aktarıyor; özet, tanımlar ve kartlar telefonda görünüyor.
  - Emülatörde sahte sağlayıcılarla 4 dk ve 54 dk'lık kayıtlarla doğrulandı. S24'te gerçek sağlayıcılarla işlenmiş 54 dk'lık dersin özeti, kartları ve dökümü senkronla geldi ve okundu (2026-12-13); telefondan yeni bir kaydı içe aktarıp gerçek sağlayıcılarla işletmek AI kredisi/kotası bekliyor.
- [x] Yükleme sırasında uygulama kapatılıp açılınca yükleme kaldığı yerden devam ediyor.
- [x] İnternet yokken daha önce senkronlanmış oturum okunabiliyor.
- [x] Maestro akışı emülatörde geçiyor.

---

## Faz 5: Yakalama

**Amaç:** Uygulamanın asıl yüzü: derste cebinde güvenle kayıt alan, işaret, tahta fotoğrafı ve not toplayan, ders ve toplantı modlarını bilen bir yakalama deneyimi.

### 5.A Kayıt motoru
- [ ] 5.1 `RecordingEngine` (ADR-001'deki plan): README §6.3 durum makinesi, `rotation.ts` ile segment döndürme, her segmentin `recordings` tablosuna yazılıp yükleme kuyruğuna girmesi (yükleme kayıt sürerken başlar). **XL**
- [ ] 5.2 Kenar durumlar: telefon araması ve ses odağı kaybında otomatik duraklatma; kulaklık/Bluetooth değişiminde segment kapatma; düşük depolama uyarısı (200 MB) ve güvenli bitiş (50 MB); uygulama yeniden açılınca yarım segment kurtarma. **L**
- [ ] 5.3 Kayıt ekranı (boşta, README §8.2) ve aktif kayıt ekranı (§8.3): güneş halesi seviyeyi izler, sayaç, 600 ms basılı tutarak bitirme, segment ve yükleme durumu, bildirimdeki Duraklat ve Bitir. **L**
- [ ] 5.4 Onboarding adımları: bildirim izni, **üreticiye özel** pil adımı (`expo-device` ile üretici okunur; Samsung için "Hiç uyumayan uygulamalar" ve "Kısıtlanmamış", Xiaomi, Huawei, Oppo, Vivo için kendi adımları, diğerlerinde standart pil optimizasyonu ekranı; `expo-intent-launcher`), mikrofon erişim anahtarı kapalıysa uyarı, "kaydetmeden önce izin al" hatırlatması. Her izin ihtiyaç anında istenir. **M**

### 5.B İşaret, tahta, not
- [ ] 5.5 İşaret koy: tek dokunuş, `Rigid` titreşim, gökte yıldız; `bookmarks` tablosu ve yükleme. **S**
- [ ] 5.6 Tahta fotoğrafı: kayıt sırasında (`at_ms` ile) ve bağımsız (1–10 fotoğraf, galeriden seçme); uzun kenar 2000 px, JPEG 0,8. **M**
  - Bağımsız kısım bitti (kamera, galeri, küçültme, kuyruk; emülatörde e2e). Kayıt sırasındaki kısım 5.3'le gelir.
- [x] 5.7 Sunucu: `board` aşaması (`board.v1.md`, görsel model, Markdown + LaTeX, `[?]` işaretleri); tahta notlarının §5.2 bloğuna `at_ms` ile yerleşmesi; yalnızca fotoğraf oturumu. **M**
- [ ] 5.8 **Hızlı not:** aktif kayıtta "Not ekle" alt sayfası (zaman damgası açıldığı an, kayıt durmaz, klavye açıkken sayaç görünür); gökte tire; `notes` tablosu ve yükleme. **M**
- [x] 5.9 **Yalnızca not oturumu:** "Not yaz" ekranı (yaz veya yapıştır, isteğe bağlı fotoğraf ekle), aynı işleme akışı. **M**
- [x] 5.10 Dökümde kullanıcı notları ve tahta notları ilgili yerde gömülü (README §8.5). **S**

### 5.C Modlar, düzen, program
- [x] 5.11 **Toplantı modu:** `meeting.v1.md`; Özet sekmesinde Kararlar, Aksiyonlar (kim, ne, ne zaman), Açık sorular; kart ve test varsayılan olarak kapalı, ayardan açılır. **M**
  - Ayrı `meeting.v1.md` yerine `consolidate.v1.md`'nin mod kuralı kullanılıyor (`docs/PROGRESS.md`).
- [x] 5.12 Arşiv (README §8.9): oturum katmanları (kalınlık süreyle orantılı, saat göğü kenarı), ders filtresi, basit arama (`LIKE`). **M**
- [x] 5.13 **Ders programı (S10):** ders sayfasında haftalık saatler (`schedule_slots`); Kayıt ekranında o saatin dersi seçili gelir. Bildirim kısmı Faz 6'da. **M**
  - Kayıt ekranı henüz yok; aynı seçim İçe aktar, Not yaz ve Tahtayı çek'te çalışıyor (yoksa son kullanılan ders).
- [ ] 5.14 **Durdur ve sor:** `docs/DEVICE_TESTS.md` listesini kullanıcıyla birlikte koş (ekran kapalı 45 ve 90 dakika, uçak modu, uygulamayı zorla kapatma, telefon araması, pil tasarrufu, not yazarken rotasyon). Sonuçları dosyaya yaz. **M**

**Kabul kriterleri**
- [ ] 45 dakikalık gerçek bir ders ekran kapalıyken kaydediliyor; bağlantı kesintisine rağmen yükleniyor; özet, kart ve test telefonda görünüyor.
- [ ] Kayıt sırasında uygulama zorla kapatılırsa en fazla bir segment kayboluyor ve oturum tamamlanabiliyor.
- [ ] İnternetsiz başlatılan kayıt, bağlantı gelince kendiliğinden işleniyor.
- [ ] Kayıt sırasında yazılan not dökümde doğru yerde görünüyor ve "vizede çıkacak" türü bir not bir kartla karşılanıyor.
- [ ] Yalnızca tahta fotoğrafıyla ve yalnızca notla oluşturulan oturumlar kart ve test üretiyor.
- [ ] Toplantı modunda kararlar ve aksiyonlar görünüyor.
- [ ] Ders programı girilen saatte Kayıt ekranı doğru dersi seçiyor.

---

## Faz 6: Çalışma ve test

**Amaç:** Üretilen kartların gerçekten öğrenmeye dönüşmesi. Bu faz bitince MVP tamamdır.

- [x] 6.1 FSRS adaptörü (`ts-fsrs`): `card_state` ve `review_logs` alanları kurulu sürümün `Card` tipine göre; hedef hatırlama oranı ayarı (0,85–0,95). Jest testleri. **M**
- [x] 6.2 `dueQueue`: bütün derslerden vadesi gelen kartlar, günlük yeni kart sınırı (varsayılan 20), `origin='mistake'` kartlarının ilk gün gösterilmesi. **M**
- [x] 6.3 Çalışma ekranı (README §8.6): kart çevirme (`rotateY`, 380 ms), dört yöne kaydırarak derecelendirme ve eşdeğer dört düğme, FSRS aralık önizlemesi, güneşin ilerleme göstermesi, bitiş ekranı, boş durum. **L**
- [x] 6.4 Mini test oynatıcısı (README §8.8): bir ekranda bir soru, `dew` / `lamp` kenar ve ikonla doğru/yanlış, açıklama; `quiz_attempts`. **M**
- [x] 6.5 Sonuç ekranı ve "Yanlışları karta çevir" (S4, `POST /v1/quiz/mistakes-to-cards`). **M**
- [x] 6.6 Ders sayfası (README §8.7): oturum listesi, ders saatleri, istatistik özeti. **M**
- [x] 6.7 Bildirimler (`expo-notifications`): günlük tekrar hatırlatması (S6) ve ders programından "Ders başlıyor, kaydı başlat?" bildirimi (S10). **M**
- [x] 6.8 Maestro E2E'ye ekleme: kart çalışma ve test çözme. **S**
  - Not (6.1): kurulu ts-fsrs 6 (FSRS-7) kartı `card_state.fsrs` sütununda JSON; sorgu alanları (`due`, `state`, `reps`, `lapses`) ayrı sütunda. Öğrenme adımları açık (Tekrar 1 dk, Zor 6 dk, İyi 10 dk).
  - Not (6.4): "Kaynağı dinle" kayıt motoruyla (5.1) gelir. Not (6.6): hafıza haritası (Could) ve "Derse sor" (S11) sonraki fazlarda.
  - Not (6.7): ders başlangıcı bildirimi kayıt ekranı (5.3) gelene kadar açılış ekranını açar.

**Kabul kriterleri**
- [ ] FSRS birim testleri geçiyor; uygulama yeniden başlatılınca tekrar durumu korunuyor.
- [ ] 50 kartlık bir deste takılmadan (60 fps) çalışılıyor.
- [ ] Test sonuçları kaydediliyor; yanlışlardan üretilen kartlar desteye giriyor.
- [ ] Hatırlatma ve ders başlangıcı bildirimleri seçilen saatte geliyor.
- [ ] README §1.4'teki M1–M13 maddelerinin hepsi çalışıyor (madde madde `docs/PROGRESS.md`'ye yazıldı).

---

## Faz 7: Zenginleştirme

**Amaç:** Should ve Could maddeleri. Sıra değere göredir; vakit daralırsa listenin sonundan kesilir.

- [x] 7.1 **Kaynağı dinle (S2):** kartta, test açıklamasında ve özet bölümlerinde; ilk kaynak segmentinin 2 saniye öncesinden 15 saniye; telefondaki dosyalar ve `offset_ms`; internetsiz. **M**
- [x] 7.2 **Kart düzenleme ve yeniden yazma (S3):** uzun basınca Düzenle, Sil, "Yeniden yaz: daha basit / daha zor"; `outbox` ve `base_version`; `409`'da iki sürümü gösterip seçtirme; `needs_review` kartlarda "Kontrol et". **L**
- [ ] 7.3 **Canlı mod (S1):** kayıt sırasında segment başına `transcribe` + `micro_extract` (hızlı model); taslak kartlar aktif kayıt ekranında zemine düşer; `consolidate` taslakları tutar, birleştirir ya da atar. **L**
- [ ] 7.4 **Derse sor (S11):** `POST /v1/ask`, `ask.v1.md`, atıf doğrulaması (bağlamda olmayan kimlik silinir); oturumda "Sor" sekmesi, ders sayfasında ders kapsamı; `ask_history`; atıflar Kaynağı dinle'ye bağlı. **L**
- [ ] 7.5 **Karma sınav (S5):** ders sayfasından birden çok oturumu seçip `POST /v1/courses/{id}/exam`. **M**
- [x] 7.6 **Çift dilli kartlar (S8)** ve kart dili ayarı (`card_lang_mode`). **S**
- [x] 7.7 **Ders sözlüğü (S9):** dersin kavramları özet/kart prompt'larına bağlam ve Gemini Transcribe'a `custom_vocabulary` olarak gider; Whisper `prompt`'una **verilmez** (ADR-002). **S**
- [x] 7.8 Arama: `expo-sqlite`'ta FTS5 açıksa kartlar, tanımlar ve döküm üzerinde tam metin arama; değilse `LIKE` (karar ADR olarak). **M**
- [x] 7.9 Dışa aktarma: Anki TSV (cloze biçimi dahil) ve Markdown; paylaşım menüsü. **M**
- [ ] 7.10 LaTeX gösterimi: yerel paketlenmiş KaTeX, WebView yalnızca formül varsa yüklenir. **M**
- [x] 7.11 Maliyet ekranı (S7): bu ay, oturum başına, bütçeye kalan; bütçe aşımında uygulamada açık uyarı. **S**
- [x] 7.12 Hafıza haritası (Could): dersin kartları retrievability opaklığıyla noktalar; bir bölgeye dokununca o kartlarla kısa tekrar; `dataviz` ilkeleri. **L**
- [ ] 7.13 *(Yalnızca Plan B ile)* Kayıt bildiriminde "İşaret koy" eylemi. **M**
  - Durum (2026-12-16): 7.1, 7.2, 7.6, 7.7, 7.8 (ADR-004, FTS5), 7.9, 7.11, 7.12 bitti (7.9'un Anki'ye aktarma denemesi ve ekranların emülatörde denenmesi açık). 7.4 ve 7.5 kodu bitti, `ask-and-exam` e2e akışı düzeltildi ama emülatör açılmadığı için koşmadı (docs/PROGRESS.md). 7.3 ve 7.13 kayıt motorunu (Faz 5.1 / ADR-001) bekliyor; 7.10 (LaTeX/WebView) açık.
  - Not (7.5): karma sınav yapay zekâsız, telefonda mevcut doğrulanmış sorulardan; `POST /v1/courses/{id}/exam` yazılmadı.

**Kabul kriterleri**
- [ ] Bir karttan "Kaynağı dinle" internetsiz ve doğru anı (±3 s) çalıyor.
- [ ] Canlı modda kayıt başladıktan en geç ~7 dakika sonra ilk taslak kartlar görünüyor.
- [ ] Derse sor, kayıtlarda geçmeyen bir soruya "Bu kayıtlarda geçmiyor" diyor; geçen bir soruda her atıf doğru ana gidiyor.
- [ ] Kart düzenleme çevrimdışı yapılıp bağlantı gelince sunucuya gidiyor; çakışma senaryosu test edildi.
- [ ] Dışa aktarılan TSV dosyası Anki'ye hatasız aktarılıyor.

---

## Faz 8: Cila, erişilebilirlik, performans

**Amaç:** Uygulamanın "bir araç" değil "özenle yapılmış bir şey" gibi hissettirmesi ve herkes için kullanılabilir olması.

- [ ] 8.1 **Yoğuşma** (README §7.6): bulutların koyulaşması, en fazla 24 damla, levhaya dönüşme, toplam ≤ 2,2 s, dokununca atlama, oturum başına bir kez. **L**
- [ ] 8.2 Dokunsal geri bildirimin bütün olaylara bağlanması; azaltılmış hareket modunun her animasyonda doğrulanması. **S**
- [ ] 8.3 TalkBack geçişi: bütün ikon düğmelerinde etiket, kart yüzü durumunun okunması, her hareketin düğme karşılığı. **M**
- [ ] 8.4 Font ölçekleme (%200) ile bütün ekranların kontrolü. **M**
- [ ] 8.4b README §6.9 test matrisinin tamamını koş (emülatörler + S24; isteğe bağlı Firebase Test Lab Robo testi); sonuçlar `docs/DEVICE_TESTS.md`'de. **M**
- [ ] 8.5 Performans profili: soğuk açılış, ufuk geçişi, uzun listeler (`FlashList`), çalışma ekranı. Bütçe izin verirse gökte gürültü shader'ı (en fazla 2 oktav, yarım çözünürlük); izin vermiyorsa gradyan kalır. **M**
- [ ] 8.6 Uygulama simgesi ve açılış ekranı (`scripts/make-icons.mjs`, adaptive icon katmanları); açılıştan Kayıt ekranına tek hareketle geçiş. **M**
- [ ] 8.7 Metin incelemesi: bütün düğme, boş durum ve hata metinleri README §7.9'a göre. **S**
- [ ] 8.8 Tasarım incelemesi: README §7.10 yasak listesinin madde madde kontrolü; bütün ekranların ekran görüntüleriyle `docs/design-review.md`. **M**

**Kabul kriterleri**
- [ ] Yasak listesindeki her madde kontrol edildi, ihlal yok.
- [ ] TalkBack ile kayıt başlatma, not ekleme, kart çalışma ve test çözme baştan sona yapılabiliyor.
- [ ] Soğuk açılış 2,5 saniyenin altında; animasyonlar orta seviye bir telefonda 60 fps.
- [ ] Test matrisindeki bütün cihazlarda açılış, eşleştirme, içe aktarma, çalışma ve test çözme sorunsuz; düşük RAM profilinde çökme yok.

---

## Faz 9: Sürüm ve dağıtım

**Amaç:** Kullanıcının uygulamayı geliştirici olmadan kurup güncelleyebilmesi ve verisinin güvende olması.

**Durdur ve sor:** Sunucunun yeri (evdeki bilgisayar + Tailscale önerilir, ya da VPS).

- [ ] 9.1 İmzalama: yerel config plugin `plugins/withReleaseSigning.js` (anahtar bilgileri `RETAIN_KEYSTORE_*` ortam değişkenlerinden) veya EAS imzalama. Varsayılan APK evrensel (bütün mimariler); isteğe bağlı ikinci profil yalnızca `arm64-v8a`. **M**
- [ ] 9.2 Sürüm numaralandırma (`version`, `versionCode`) ve kısa bir `CHANGELOG.md`. **S**
- [ ] 9.3 **Tekrar geçmişi yedeği (S12):** `GET/PUT /v1/backup/review-state`; telefonda günlük otomatik yedek ve Ayarlar'da "Şimdi yedekle" / "Geri yükle"; geri yüklemede şema sürümü kontrolü. **M**
- [ ] 9.4 Sunucu yedeği: `python -m app.cli backup` (`pg_dump` + depolama dizini) ve `cleanup` (ses saklama süresi); Windows Görev Zamanlayıcı ve cron örnekleri. **S**
- [ ] 9.5 Seçilen sunucu yolunun kurulumu (Tailscale `serve` ile HTTPS veya VPS + Caddy); diğer yollar rehberde kısa not. **M**
- [ ] 9.6 `docs/USER_GUIDE.md`: Türkçe, adım adım: sunucu kurulumu, API anahtarları, eşleştirme, APK kurulumu, pil ayarı, keystore yedeği, güncelleme, yedekten geri yükleme. **M**
- [ ] 9.7 **Durdur ve sor:** Kullanıcı yalnızca rehberi izleyerek kurulumu baştan yapsın; takıldığı her yer rehbere işlensin. **S**

**Kabul kriterleri**
- [ ] Kullanıcı yalnızca `USER_GUIDE.md` dosyasını izleyerek sunucuyu kurup APK'yı telefona yükleyebiliyor.
- [ ] Sunucuya kampüs ağından (mobil veriyle) HTTPS üzerinden erişiliyor.
- [ ] Yeni sürüm APK, eski sürümün üzerine veri kaybı olmadan kuruluyor.
- [ ] Uygulama silinip yeniden kurulduğunda tekrar geçmişi yedekten geri geliyor.

---

## Her fazda tekrarlanan işler

- **Kalite kapıları** (README §12.3): `ruff`, `pyright`, `pytest`; `tsc`, `eslint`, `jest`, `expo-doctor`; OpenAPI sözleşme farkı.
- **Gizli değerler:** API anahtarı APK'ya, repoya veya loglara girmez. `.env` ve keystore `.gitignore`'da.
- **Türkçe:** Yeni metin `src/i18n/tr.ts`'e girer; büyük/küçük harf dönüşümleri `tr-TR` ile yapılır.
- **Tasarım:** Yeni ekran yalnızca `src/design` bileşenleri ve token'larıyla yazılır; lint kuralı geçer.
- **Maliyet:** Gerçek sağlayıcıyla yapılan her test sonrası `GET /v1/usage` kontrol edilir; beklenmedik artış `PROGRESS.md`'ye yazılır.
- **Kayıt:** `docs/PROGRESS.md` güncellenir, kutucuklar işaretlenir, commit atılır ve GitHub'a push edilir.

---

## Karar noktaları

| Ne zaman | Karar | Kayıt | Seçenekler |
|---|---|---|---|
| Faz 0 başı | Derleme yolu | `PROGRESS.md` | EAS (önerilen) / yerel Android SDK |
| ~~Faz 0 başı~~ | ~~Paket adı~~ | README §6.9 | **Karar verildi:** `com.retain.app` |
| Faz 0 sonu | Kayıt motoru | ADR-001 | Plan A `expo-audio` / Plan B `retain-recorder` |
| Faz 0 sonu | Yazıya dökme modeli, ders sözlüğünün önceliği | ADR-002 | `whisper-large-v3` / `whisper-large-v3-turbo` |
| Faz 0 sonu | Varsayılan dil modeli sağlayıcısı | ADR-003 | `gemini` (ücretsiz) / `anthropic` (ücretli) |
| Faz 4 öncesi | Sunucuyu çalıştırma biçimi | `PROGRESS.md` | Docker Desktop / Docker'sız (`uv` + yerel PostgreSQL) |
| Faz 3 | Başlık fontu | ADR (gerekirse) | Anybody / Bricolage Grotesque (Türkçe glif eksikse) |
| Faz 4 öncesi | Geliştirme sırasında sunucunun yeri | `PROGRESS.md` | Aynı Wi-Fi / Tailscale |
| Faz 7 | Arama altyapısı | ADR | FTS5 / `LIKE` |
| Faz 8 | Gök shader'ı | `design-review.md` | Gradyan kalır / gürültü shader'ı |
| Faz 9 başı | Kalıcı sunucu yeri | ADR | Ev bilgisayarı + Tailscale / VPS + Caddy |

---

## Kapsam dışı

README §1.4 "Won't" ve §16'daki maddeler bu planda yoktur: iOS, çok kullanıcılı paylaşım, gerçek zamanlı akış halinde döküm, cihaz üstünde dil modeli, konuşmacı ayrımı, slayt (PDF) içe aktarma, açık uçlu sorular, ek yazıya dökme sağlayıcıları, map-reduce, widget ve Hızlı Ayarlar kutucuğu. Bunlardan biri gerekirse önce README'de kapsama alınır, sonra buraya yeni bir faz veya görev olarak eklenir.
