# Retain — Ders ve Toplantı Kaydından Anında Bilgi Kartı

> Bir kez duy, aklında kalsın.

Retain; bir üniversite dersini ya da toplantıyı kaydeden, tahtanın fotoğrafını çeken ve o an aklına gelenleri kısa yazılı notlar olarak eklemene izin veren, sonra bunların hepsini yapay zekâ ile **özete, tanımlara, bilgi kartlarına (flashcard) ve mini testlere** dönüştüren bir Android uygulamasıdır. Kartlar aralıklı tekrar algoritmasıyla (FSRS) planlanır; uygulama telefona **APK olarak kurulur**.

Bu belge, uygulamayı sıfırdan inşa edecek **AI kodlama ajanı** için yazılmış tek doğruluk kaynağıdır. Ürün tanımı, mimari, veri modeli, AI hattı, tasarım dili, ekranlar ve APK üretimi buradadır. **Adım adım uygulama planı ve her fazın kabul kriterleri [Milestones.md](Milestones.md) dosyasındadır.**

---

## İçindekiler

0. [Ajan için çalışma talimatı](#0-ajan-için-çalışma-talimatı)
1. [Ürün](#1-ürün)
2. [Kullanıcı akışları](#2-kullanıcı-akışları)
3. [Mimari](#3-mimari)
4. [Backend](#4-backend)
5. [AI katmanı](#5-ai-katmanı)
6. [Mobil uygulama](#6-mobil-uygulama)
7. [Tasarım dili](#7-tasarım-dili)
8. [Ekranlar](#8-ekranlar)
9. [APK üretimi ve telefona kurulum](#9-apk-üretimi-ve-telefona-kurulum)
10. [Sunucuyu çalıştırma ve telefondan erişim](#10-sunucuyu-çalıştırma-ve-telefondan-erişim)
11. [Ortam değişkenleri](#11-ortam-değişkenleri)
12. [Test ve kalite kapıları](#12-test-ve-kalite-kapıları)
13. [Yol haritası](#13-yol-haritası)
14. [Riskler ve önlemler](#14-riskler-ve-önlemler)
15. [Kullanıcıdan istenecekler](#15-kullanıcıdan-istenecekler)
16. [Sonrası için fikirler](#16-sonrası-için-fikirler)

---

## 0. Ajan için çalışma talimatı

Bu kurallar, bu belgedeki diğer her şeyden önce gelir.

1. **Fazları sırayla uygula** (bkz. [Milestones.md](Milestones.md)). Bir fazın kabul kriterlerinin hepsi sağlanmadan sonrakine geçme. Biten görevlerin kutucuklarını Milestones.md içinde işaretle. Her faz sonunda `docs/PROGRESS.md` dosyasına ne yaptığını, neyi test ettiğini ve açık kalanları yaz, sonra commit at (`feat(faz-2): ...` biçiminde) ve `origin`'e push et (https://github.com/EfeHaliloglu/Retain).
2. **Önce riskli kısım.** Faz 0'daki keşifler (APK'nın telefona kurulması, ekran kapalıyken uzun kayıt ve Türkçe yazıya dökme kalitesi) her şeyden önce yapılır. Bunlar çalışmazsa uygulamanın geri kalanı anlamsızdır.
3. **Sürüm uydurma.** Kütüphane sürümlerini ezberden yazma.
   - Expo tarafında her paketi `npx expo install <paket>` ile kur (SDK ile uyumlu sürümü seçer). Projenin SDK'sına ait güncel dokümanları yerel olarak indirmek için `npx @expo/agent-cli docs:sync` komutunu çalıştır ve API'leri oradan doğrula.
   - Python tarafında `uv add <paket>` kullan.
   - Yazım anında (Aralık 2026) en güncel kararlı Expo sürümü **SDK 58**'dir. Daha yeni bir kararlı sürüm çıkmışsa onu kullan.
4. **API anahtarları asla APK'ya girmez.** Tüm AI sağlayıcı anahtarları yalnızca sunucudaki `.env` dosyasında durur. Telefon yalnızca kendi sunucumuzla konuşur.
5. **Tasarım sistemi önce gelir.** Faz 3'te token'lar ve temel bileşenler kurulmadan hiçbir ekran yazılmaz. Hiçbir ekranda sabit renk, font ya da boşluk değeri olmaz; her şey `src/design/tokens.ts` üzerinden gelir. "Sonra güzelleştiririz" yaklaşımı yasaktır.
6. **Her AI çıktısı şemayla doğrulanır.** Şemaya uymayan veya kaynağa dayanmayan çıktı veritabanına yazılmaz (bkz. §5.6).
7. **Kod İngilizce, arayüz Türkçe.** Değişken, dosya ve fonksiyon adları İngilizce; kullanıcıya görünen bütün metinler `src/i18n/tr.ts` içinde Türkçe. Türkçe karakterler (ğ, Ğ, ş, Ş, ı, İ, ç, Ç, ö, Ö, ü, Ü) her yerde test edilir; `toUpperCase()` yerine `toLocaleUpperCase('tr-TR')` kullanılır.
8. **Mimari kararları kaydet.** Önemli her kararı `docs/adr/NNN-baslik.md` olarak kısa bir ADR (bağlam, karar, sonuç) şeklinde yaz. Faz 0'daki kayıt motoru kararı ADR-001 olur.
9. **Gereğinden fazla mühendislik yapma.** Uygulama tek kullanıcılı, kişisel bir araç. Veri modeli çok kullanıcıya hazır olsun, ama mikroservis, Kubernetes ya da Redis gibi ek bileşenler ekleme.
10. **Takıldığında kullanıcıya sor.** Fiziksel telefonda test, API anahtarı ve örnek ses kaydı gerektiren adımlarda dur ve kullanıcıdan iste (bkz. §15). Tahminle ilerleme.

---

## 1. Ürün

### 1.1 Tek cümle

Dersi ya da toplantıyı kaydet, tahtayı çek, aklına geleni not al; Retain bunları dakikalar içinde okunabilir bir özete, temiz tanımlara, çalışılabilir kartlara ve kısa bir teste çevirsin. Her kart, hocanın o şeyi söylediği ana bağlı kalsın.

### 1.2 Kimin için

- Türkçe veya İngilizce eğitim veren bir üniversitede, hızlı anlatılan derslerde not tutmakta zorlanan öğrenci.
- Toplantıdan sonra "ne karar verdik, kim ne yapacak" sorusuna net cevap isteyen biri.
- Kart hazırlamaya vakit ayıramadığı için aralıklı tekrardan yararlanamayan herkes.

### 1.3 Olmazsa olmaz iki yetenek

| # | Yetenek | Kapsam |
|---|---|---|
| 1 | **Yakalama** | Ders veya toplantı sesini ekran kapalıyken bile 3 saate kadar kaydetmek. Kayıt sırasında veya bağımsız olarak tahta fotoğrafı çekmek. O an aklına geleni zaman damgalı kısa bir not olarak yazmak. Telefondaki hazır ses dosyasını ve galerideki fotoğrafları içe aktarmak. |
| 2 | **AI katmanı** | Konuşmayı yazıya dökmek; tahtayı ve kullanıcının notlarını bununla birleştirmek. Özet ve bölümler çıkarmak, önemli tanımları ayıklamak. Bunlardan doğrudan çalışılabilir **soru-cevap kartları** ve **mini testler** üretmek. |

### 1.4 Özellik kapsamı

**Must (MVP, mutlaka):**

| Kod | Özellik |
|---|---|
| M1 | Arka planda, ekran kapalıyken kayıt (3 saate kadar). Duraklat ve devam et. |
| M2 | **İşaret koy:** Kayıt sırasında tek dokunuşla "burası önemli" anını işaretlemek. AI işaretli anları mutlaka karta çevirir. |
| M3 | Tahta fotoğrafı: kayıt sırasında (zaman damgasıyla) veya bağımsız, birden çok fotoğraf. |
| M4 | Ses dosyası ve fotoğraf içe aktarma. |
| M5 | Döküm (zaman damgalı transkript), özet, bölümler, tanımlar. |
| M6 | Bilgi kartları: temel, boşluk doldurma (cloze) ve ters kart. Her kartta kaynak bağlantısı. |
| M7 | Mini test: çoktan seçmeli, doğru/yanlış, boşluk doldurma. Her soruda açıklama. |
| M8 | FSRS ile tekrar planlama ve çalışma ekranı. |
| M9 | Ders (klasör) yapısı, arşiv, arama. |
| M10 | **Ders modu ve Toplantı modu.** Toplantı modunda ek olarak kararlar, aksiyon maddeleri ve açık sorular çıkar. |
| M11 | Çevrimdışı öncelik: kayıt ve çalışma internetsiz çalışır, işleme bağlantı gelince başlar. |
| M12 | Sunucuyla QR kodla eşleştirme. |
| M13 | **Hızlı not:** Kayıt sırasında zaman damgalı yazılı not eklemek (kayıt durmaz). Kayıt olmadan yalnızca nottan oluşan oturum açmak (kendi notlarını yaz ya da yapıştır). AI notları kaynak olarak kullanır ve işaretler gibi öncelikli sayar. |

**Should (güçlü istek):**

| Kod | Özellik |
|---|---|
| S1 | **Canlı mod:** Kayıt sürerken her ~5 dakikada bir taslak kartlar belirir ("anında" kart). |
| S2 | **Kaynağı dinle:** Kartın üzerindeki kontrolle, o bilginin söylendiği anı ses kaydından çalmak. |
| S3 | Kart düzenleme, silme, yeniden üretme ("daha basit yaz", "daha zor yap"). |
| S4 | Testteki yanlış cevapları tek dokunuşla karta çevirmek. |
| S5 | Sınav hazırlığı: bir dersin birden çok oturumundan karma test. |
| S6 | Günlük tekrar hatırlatması (yerel bildirim). |
| S7 | Maliyet sayacı: oturum başına ve aylık AI harcaması. |
| S8 | Çift dilli kartlar (İngilizce terim ve Türkçe açıklama; İngilizce eğitim veren bölümler için). |
| S9 | Ders sözlüğü: dersin önceki terimleri özet/kart prompt'larına bağlam olarak ve Gemini Transcribe'a `custom_vocabulary` olarak verilir. **Whisper'ın `prompt` parametresine verilmez** (ipucu metni dökümün içine sızıyor, ADR-002). |
| S10 | **Ders programı:** Haftalık ders saatleri bir kez girilir; Kayıt ekranında o saatteki ders kendiliğinden seçili gelir. İsteğe bağlı olarak ders başlarken "Kaydı başlat" bildirimi gelir. |
| S11 | **Derse sor:** Bir oturuma ya da bütün derse soru sorulur ("Hoca amortize analiz için hangi örneği verdi?"). Cevap yalnızca transkript, tahta ve notlardan gelir; her cümle kaynağa bağlıdır ve "Kaynağı dinle" ile açılır. |
| S12 | Tekrar geçmişinin yedeği: `card_state` ve `review_logs` sunucuya yedeklenir; telefon değişince ya da APK yeniden kurulunca geri yüklenir. |

**Could (vakit kalırsa):** Anki için TSV ve Markdown dışa aktarım, LaTeX formül gösterimi, "Hafıza haritası" (§8.7), tam metin arama (FTS5), kayıt bildiriminden "İşaret koy" eylemi (yalnızca Plan B kayıt motoruyla mümkün, bkz. §6.3).

**Won't (şimdilik yok):** iOS sürümü, çok kullanıcılı paylaşım, gerçek zamanlı akış halinde yazıya dökme, cihaz üstünde çalışan dil modeli, birden fazla yazıya dökme sağlayıcısının aynı anda bakımı (bkz. §5.1).

---

## 2. Kullanıcı akışları

**A. Ders kaydı (ana akış)**
1. Uygulamayı aç. Ders programı girildiyse o saatteki ders (ör. "Veri Yapıları") zaten seçilidir; değilse seç. Mod: Ders.
2. "Kaydı başlat"a dokun. Bildirim çubuğunda kalıcı kayıt bildirimi belirir; telefon cebe girer.
3. Ders sırasında önemli bir an olursa telefonu çıkar, "İşaret koy"a dokun. Tahtaya formül yazıldıysa "Tahtayı çek". Aklına bir şey gelirse ("bu sınavda çıkar dedi", "geçen haftaki örnekle bağlantılı") "Not ekle" ile iki satır yaz; kayıt durmaz.
4. "Kaydı bitir". Segmentler arka planda sunucuya yüklenir (zaten kayıt sırasında yüklenmeye başlamışlardı).
5. İşleme ekranında aşamalar ilerler. Kartlar hazır olunca tek bir yoğuşma animasyonuyla zemine düşer.
6. Oturum ekranında Özet, Tanımlar, Kartlar, Test ve Döküm sekmeleri açılır. Mini testi hemen çözebilir ya da kartları akşam çalışabilirsin.

**B. Yalnızca tahta fotoğrafı:** Kayıt yokken "Tahtayı çek" ile 1–10 fotoğraf çek veya galeriden seç. Sunucu fotoğrafları görsel modelle okur, aynı hatla özet, kart ve test üretir.

**C. Hazır ses dosyası:** Telefonun kendi kayıt uygulamasıyla alınmış dosyayı "İçe aktar" ile seç. Dosya tek parça halinde yüklenir, sunucu onu parçalara böler (§4.5). Akış A'nın 5. adımından devam eder.

**F. Yalnızca not:** Kayıt yokken "Not yaz" ile kendi notlarını yaz ya da başka bir yerden yapıştır; istersen fotoğraf da ekle. Sunucu notları aynı hatla özete, karta ve teste çevirir.

**D. Akşam çalışma:** Çalış sekmesi bugün vadesi gelen kartları bütün derslerden toplar. Kartı çevir, dört dereceden birini seç (Tekrar, Zor, İyi, Kolay). FSRS bir sonraki tarihi hesaplar.

**E. Toplantı:** Mod: Toplantı. Çıktıda ek olarak "Kararlar", "Aksiyonlar (kim, ne, ne zaman)" ve "Açık sorular" bulunur. Toplantılarda kart ve test varsayılan olarak kapalıdır, ayarlardan açılabilir.

---

## 3. Mimari

### 3.1 Genel bakış

```mermaid
flowchart LR
  subgraph PHONE["Android telefon (Retain APK)"]
    UI["Arayüz<br/>Expo Router + Skia + Reanimated"]
    REC["Kayıt motoru<br/>(foreground service)"]
    LDB[("SQLite<br/>Drizzle ORM")]
    UQ["Yükleme kuyruğu"]
    SRS["FSRS planlayıcı"]
  end
  subgraph SERVER["Retain sunucusu (Docker)"]
    API["FastAPI"]
    WRK["Worker"]
    PG[("PostgreSQL")]
    FS[("Dosya deposu")]
  end
  STT["Yazıya dökme<br/>Groq Whisper"]
  LLM["Dil modeli<br/>Claude API veya Gemini API<br/>metin + görsel"]

  REC --> LDB
  LDB --> UQ
  UQ -->|"HTTPS + Bearer token"| API
  UI <-->|"senkron"| API
  UI --> SRS
  SRS --> LDB
  API --> PG
  API --> FS
  WRK --> PG
  WRK --> FS
  WRK --> STT
  WRK --> LLM
```

**Neden ayrı bir sunucu var?**
- API anahtarları telefonda durmaz.
- 90 dakikalık bir kaydın işlenmesi (ffmpeg, parçalama, birkaç model çağrısı) telefon kilitliyken de sürer.
- Uzun işler kuyrukta tekrar denenebilir ve kalıcıdır.
- İleride web veya ikinci bir cihaz eklemek kolaylaşır.

**Neden React Native (Expo), Flutter değil?**
- TypeScript ekosistemi ve `@shopify/react-native-skia` ile shader tabanlı görseller (gökyüzü, bulutlar, yoğuşma) mümkün.
- `expo-audio` config plugin'i, Android'de kayıt için gereken foreground service, izin ve kalıcı bildirim ayarlarını kendisi ekliyor.
- EAS ile tek komutla indirilebilir APK almak mümkün.
- Kullanıcının JavaScript geçmişi var.

### 3.2 Teknoloji yığını

| Katman | Seçim | Not |
|---|---|---|
| Mobil çatı | Expo (en güncel kararlı SDK, ≥ 58), React Native New Architecture, TypeScript `strict` | Expo Go **kullanılmaz**; `expo-dev-client` ile development build. |
| Yönlendirme | Expo Router | Dosya tabanlı. |
| Animasyon ve grafik | `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/react-native-skia` | Gök gradyanı ve bulutlar, ufuk, yoğuşma, kart çevirme. |
| Ses | `expo-audio` (Plan A) veya yerel Expo modülü `retain-recorder` (Plan B, Kotlin) | Karar Faz 0'da verilir (§6.3). |
| Kamera | `expo-camera` (fotoğraf ve QR tarama), `expo-image-picker` (galeri), `expo-image-manipulator` (sıkıştırma) | |
| Dosya | `expo-file-system`, `expo-document-picker` (ses içe aktarma) | Kayıtlar `documentDirectory` altında tutulur. |
| Yerel veritabanı | `expo-sqlite` ve `drizzle-orm` | Migration'lar Drizzle ile. |
| Sunucu durumu | `@tanstack/react-query` | |
| Arayüz durumu | `zustand` | |
| Doğrulama | `zod` | API yanıtları çalışma anında doğrulanır. |
| API istemcisi | `openapi-typescript` ve `openapi-fetch` | Tipler FastAPI'nin OpenAPI şemasından üretilir. |
| Aralıklı tekrar | `ts-fsrs` | FSRS v6. |
| Diğer | `expo-secure-store`, `expo-notifications`, `expo-haptics`, `expo-font`, `expo-intent-launcher` | |
| Backend | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, `uv` | |
| Veritabanı | PostgreSQL 16+ | İş kuyruğu da burada (`SKIP LOCKED`), Redis yok. |
| Ses işleme | ffmpeg | Sunucu imajına kurulur. |
| AI SDK | `anthropic` (Claude), `google-genai` (Gemini), `openai` (Groq'un OpenAI uyumlu uç noktası için) | Dil modeli sağlayıcısı `LLM_PROVIDER` ile seçilir (§5.1). |
| Altyapı | Docker Compose, Caddy (HTTPS) veya Tailscale / Cloudflare Tunnel | §10. |
| Kalite | `ruff`, `pyright`, `pytest`; `eslint`, `tsc`, `jest`, Maestro (E2E) | |

### 3.3 Repo yapısı

```
retain/
├── README.md
├── Milestones.md                # adım adım uygulama planı (fazlar, görevler, kabul kriterleri)
├── docs/
│   ├── PROGRESS.md              # faz ilerleme günlüğü
│   ├── DEVICE_TESTS.md          # fiziksel cihaz test listesi ve sonuçları
│   ├── USER_GUIDE.md            # kullanıcı için Türkçe kurulum rehberi (Faz 9)
│   └── adr/                     # mimari karar kayıtları
├── apps/
│   └── mobile/
│       ├── app.config.ts
│       ├── eas.json
│       ├── app/                 # Expo Router rotaları
│       │   ├── _layout.tsx
│       │   ├── pair.tsx
│       │   ├── (main)/_layout.tsx      # HorizonNavigator (özel alt gezinme)
│       │   ├── (main)/record.tsx
│       │   ├── (main)/study.tsx
│       │   ├── (main)/archive.tsx
│       │   ├── recording.tsx           # aktif kayıt ekranı (modal)
│       │   ├── session/[id]/index.tsx
│       │   ├── session/[id]/processing.tsx
│       │   ├── session/[id]/quiz.tsx
│       │   ├── session/[id]/ask.tsx        # Derse sor (S11)
│       │   ├── note.tsx                    # yalnızca not oturumu (M13)
│       │   ├── course/[id].tsx
│       │   ├── settings.tsx
│       │   └── dev/showroom.tsx        # tasarım vitrini (yalnızca geliştirme)
│       ├── src/
│       │   ├── design/          # tokens.ts, type.ts, Sky.tsx, Horizon.tsx, Sun.tsx, Slab.tsx, motion.ts, haptics.ts
│       │   ├── features/
│       │   │   ├── recording/   # RecordingEngine.ts, rotation.ts, useRecorder.ts
│       │   │   ├── notes/       # NoteSheet.tsx, notes.ts
│       │   │   ├── schedule/    # ders programı (S10)
│       │   │   ├── upload/      # UploadQueue.ts
│       │   │   ├── sync/        # pull.ts, apply.ts
│       │   │   ├── study/       # fsrs.ts, StudyCard.tsx, dueQueue.ts
│       │   │   ├── quiz/
│       │   │   ├── sessions/
│       │   │   └── pairing/
│       │   ├── db/              # schema.ts, client.ts, migrations/
│       │   ├── api/             # schema.d.ts (üretilmiş), client.ts
│       │   ├── i18n/            # tr.ts, en.ts
│       │   └── lib/             # uuid7.ts, time.ts, logger.ts
│       ├── modules/
│       │   └── retain-recorder/    # yalnızca Plan B seçilirse: yerel Expo modülü (Kotlin)
│       └── assets/              # fonts/, icons/, icon.png, adaptive-icon.png, splash.png
├── services/
│   └── api/
│       ├── pyproject.toml
│       ├── Dockerfile
│       ├── alembic/
│       ├── app/
│       │   ├── main.py
│       │   ├── config.py
│       │   ├── db.py
│       │   ├── models.py
│       │   ├── auth.py
│       │   ├── storage.py
│       │   ├── cli.py                  # pair, budget, cleanup komutları
│       │   ├── api/v1/                 # health, courses, sessions, uploads, notes, cards, quiz, ask, sync, usage, backup
│       │   ├── worker/
│       │   │   ├── runner.py           # python -m app.worker
│       │   │   ├── queue.py
│       │   │   └── stages/             # split, normalize, transcribe, board, micro_extract, consolidate, cards, quiz, verify, finalize
│       │   ├── ai/
│       │   │   ├── providers/          # base.py, stt_groq.py, llm_anthropic.py, llm_gemini.py, fake.py
│       │   │   ├── prompts/            # consolidate.v1.md, cards.v1.md, quiz.v1.md, verify.v1.md, board.v1.md, meeting.v1.md, ask.v1.md
│       │   │   ├── schemas.py          # Pydantic çıktı modelleri
│       │   │   ├── transcript_format.py
│       │   │   └── pricing.py
│       │   └── audio/ffmpeg.py
│       └── tests/
│           ├── fixtures/               # sahte sağlayıcı yanıtları, kısa örnek ses
│           └── test_*.py
├── samples/                     # yerel test kayıtları; git'e girmez (samples/README.md)
├── infra/
│   ├── docker-compose.yml
│   ├── Caddyfile
│   └── .env.example
└── scripts/
    ├── gen-api-types.sh         # OpenAPI'den mobil TS tiplerini üretir
    ├── eval_cards.py            # kart kalitesi ölçümü
    ├── check_contrast.ts        # renk kontrastı denetimi
    ├── make-fonts.py            # değişken fontlardan statik kesitler
    ├── spike_stt.py             # Faz 0: yazıya dökme ve yapılandırılmış çıktı keşfi
    └── make-icons.mjs           # SVG'den uygulama simgeleri
```

Mobil ve backend birbirinden bağımsız iki projedir; JavaScript monorepo aracı (pnpm workspace, Turborepo) kullanılmaz.

---

## 4. Backend

### 4.1 Veri modeli (PostgreSQL)

Tüm kimlikler UUIDv7'dir. Oturum, segment ve fotoğraf kimliklerini **istemci üretir**; böylece kayıt internetsiz başlayabilir ve yüklemeler idempotent olur. Her tabloda `created_at` ve `updated_at` bulunur. Senkron için ayrıca global ve monoton artan bir `change_seq` (bigint, sequence) tutulur.

```text
devices         id, name, token_hash, last_seen_at, revoked_at
courses         id, device_id, title, glyph, default_lang, glossary(jsonb), archived
sessions        id, course_id, mode('lecture'|'meeting'), title, status, live(bool),
                source_lang('auto'|'tr'|'en'|...), card_lang_mode('same'|'tr'|'bilingual'),
                recorded_at, duration_ms, expected_segments, error, stats(jsonb), change_seq
audio_segments  id, session_id, seq, path, offset_ms, duration_ms, sha256, bytes, normalized_path
board_images    id, session_id, path, at_ms(nullable), sha256
bookmarks       id, session_id, at_ms, note
notes           id, session_id, at_ms(nullable), text, change_seq      # M13; at_ms null = kayıttan bağımsız not
transcript_segs id, session_id, idx, start_ms, end_ms, text, avg_logprob, audio_segment_id
board_notes     id, session_id, board_image_id, content_md, latex(jsonb), uncertain(bool)
summaries       session_id(pk), title, tldr, chapters(jsonb), key_points(jsonb),
                meeting(jsonb: decisions, action_items, open_questions), prompt_version, change_seq
concepts        id, session_id, term, definition, example, importance(1..3), source_ids(text[]), change_seq
cards           id, session_id, concept_id, type('basic'|'cloze'|'reverse'), front, back, extra,
                bloom('remember'|'understand'|'apply'), source_ids(text[]), status('active'|'draft'|
                'needs_review'|'deleted'), origin('ai'|'user'|'mistake'), version, prompt_version, change_seq
quiz_items      id, session_id, type('mcq'|'true_false'|'cloze'), prompt, options(jsonb),
                correct_index, answer_text, explanation, source_ids(text[]), status, change_seq
jobs            id, session_id, kind, status('queued'|'running'|'done'|'failed'), attempts,
                run_after, locked_by, locked_at, payload(jsonb), error
usage_events    id, session_id, job_id, provider, model, input_tokens, output_tokens,
                cache_read_tokens, audio_seconds, cost_usd_estimate
review_backups  device_id(pk), payload(bytea, gzip JSON), schema_version, updated_at   # S12
```

`source_ids` alanı, transkript segmentlerine (`s012`), tahta notlarına (`b03`) ve kullanıcı notlarına (`n02`) verilen kısa kimlikleri tutar (bkz. §5.2).

### 4.2 API sözleşmesi (`/v1`)

Kimlik doğrulama: `Authorization: Bearer <device_token>`. Hata yanıtları RFC 9457 `application/problem+json` biçimindedir.

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/v1/health` | Sağlık kontrolü (kimlik doğrulama yok). |
| GET | `/v1/me` | Cihaz bilgisi, sunucu sürümü, etkin sağlayıcılar. |
| GET, POST | `/v1/courses` | Dersleri listele veya oluştur. |
| PATCH, DELETE | `/v1/courses/{id}` | |
| PUT | `/v1/sessions/{id}` | Oturumu oluştur veya güncelle (idempotent; istemci UUID'si). |
| PUT | `/v1/sessions/{id}/segments/{seq}` | Ses segmenti yükle (multipart: `file`, `offset_ms`, `duration_ms`, `sha256`). Aynı `seq` ve aynı hash gelirse `200`, yeni ise `201`, farklı hash gelirse `409`. |
| PUT | `/v1/sessions/{id}/images/{image_id}` | Tahta fotoğrafı yükle (multipart: `file`, `at_ms` isteğe bağlı). |
| PUT | `/v1/sessions/{id}/import` | İçe aktarılan tek parça ses dosyası (multipart: `file`, `sha256`; en fazla `MAX_IMPORT_MB`). Sunucu dosyayı ~5 dakikalık segmentlere böler (§4.5). |
| PUT | `/v1/sessions/{id}/bookmarks` | İşaret listesini toptan değiştir. |
| PUT | `/v1/sessions/{id}/notes` | Not listesini toptan değiştir (`[{id, at_ms, text}]`). |
| POST | `/v1/sessions/{id}/finalize` | `{expected_segments, duration_ms}`. Bütün segmentler gelince işleme başlar. |
| GET | `/v1/sessions/{id}/status` | Aşama ve ilerleme (aşağıdaki örnek). |
| GET | `/v1/sessions/{id}` | Tam paket: özet, kavramlar, kartlar, test, transkript, tahta notları. |
| POST | `/v1/sessions/{id}/regenerate` | `{target: 'cards'|'quiz'|'summary', instruction?: string}` |
| DELETE | `/v1/sessions/{id}` | |
| PATCH | `/v1/cards/{id}` | `{front?, back?, extra?, status?, base_version}`. Sürüm çakışırsa `409`. |
| DELETE | `/v1/cards/{id}` | Yumuşak silme. |
| POST | `/v1/courses/{id}/exam` | `{session_ids?, count}`: karma test üretir. |
| POST | `/v1/quiz/mistakes-to-cards` | `{quiz_item_ids}`: yanlış yapılan sorulardan kart üretir. |
| POST | `/v1/ask` | `{question, session_id?, course_id?}` → `{answer_md, citations: [{source_id, session_id, start_ms}]}` (S11, §5.13). Eşzamanlı çalışır, kuyruğa girmez. |
| GET | `/v1/sync?cursor=<change_seq>` | İmleçten sonra değişen her şey. |
| GET | `/v1/usage?month=2026-12` | Maliyet özeti. |
| GET, PUT | `/v1/backup/review-state` | Tekrar geçmişi yedeğini al veya yaz (S12). |

`GET /v1/sessions/{id}/status` örnek yanıtı:

```json
{
  "status": "generating",
  "stages": [
    {"key": "upload",     "done": 18, "total": 18},
    {"key": "transcribe", "done": 18, "total": 18},
    {"key": "board",      "done": 2,  "total": 2},
    {"key": "consolidate","done": 1,  "total": 1},
    {"key": "cards",      "done": 0,  "total": 1},
    {"key": "quiz",       "done": 0,  "total": 1},
    {"key": "verify",     "done": 0,  "total": 1}
  ],
  "drafts_available": 7,
  "eta_seconds": 40
}
```

Mobil istemci bu uç noktayı işleme ekranı açıkken 2 saniyede bir yoklar (ETag ile). Tek kullanıcılı bir uygulama için WebSocket'e gerek yoktur.

### 4.3 Oturum durum makinesi

```mermaid
stateDiagram-v2
  [*] --> recording: PUT /sessions
  recording --> uploading: finalize
  uploading --> transcribing: tüm segmentler geldi
  transcribing --> generating: transkript ve tahta notları hazır
  generating --> verifying
  verifying --> ready
  transcribing --> failed
  generating --> failed
  verifying --> partial: bazı çıktılar düştü
  partial --> ready: yeniden üretim
  failed --> transcribing: yeniden dene
```

Canlı modda `recording` sırasında da her segment için `transcribe` ve `micro_extract` işleri çalışır.

### 4.4 İş kuyruğu ve worker

- Kuyruk PostgreSQL'deki `jobs` tablosudur. Worker `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1` ile iş alır.
- Çalıştırma: `python -m app.worker`, Compose'da ayrı bir servis. Eşzamanlılık `WORKER_CONCURRENCY` ile ayarlanır.
- İş türleri: `split` (içe aktarılan dosyayı bölme), `normalize`, `transcribe`, `board`, `micro_extract`, `consolidate`, `cards`, `quiz`, `verify`, `finalize`, `regenerate`, `exam`, `cleanup`.
- Her aşama idempotenttir; çıktısını `(session_id, aşama)` için silip yeniden yazar.
- Bir aşama bitince `advance_session(session_id)` çağrılır. Bu fonksiyon önkoşulları kontrol eder ve sıradaki işleri kuyruğa ekler (orkestratör tek yerde).
- Tekrar deneme: üstel geri çekilme (5 s, 30 s, 2 dk, 10 dk, 30 dk), en fazla 5 deneme. Sağlayıcıdan 429 gelirse `retry-after` başlığına uyulur.
- 10 dakikadan uzun süredir `running` durumunda kalan işler (worker çökmüş) yeniden `queued` yapılır.

### 4.5 Ses işleme

0. **İçe aktarma bölme:** `/import` ile gelen tek parça dosya (ör. 90 dakikalık bir kayıt) ffmpeg ile ~5 dakikalık `audio_segments` satırlarına bölünür. Mümkünse bölme noktası sessizliğe denk getirilir (`silencedetect`). Sonraki adımlar telefondan gelen segmentlerle aynıdır.
1. **Normalize:** Her segment ffmpeg ile 16 kHz, mono, FLAC'a çevrilir. Whisper sesi zaten 16 kHz monoya indirger, bu yüzden kalite kaybı olmaz; dosya küçülür.
2. **Yazıya dökme:** Segment başına bir çağrı. Telefon segmentleri ~5 dakikalık parçalar halinde gönderdiği için Groq'un ücretsiz katmandaki 25 MB dosya sınırına takılmaz.
3. **Birleştirme:** Her segmentin `verbose_json` çıktısındaki zaman damgalarına `offset_ms` eklenir, segmentler sırayla `transcript_segs` tablosuna yazılır ve global `idx` verilir.
4. **Ses parmak izi:** `sha256` ile aynı dosyanın iki kez işlenmesi engellenir.

### 4.6 Depolama, saklama, gizlilik

- Dosyalar `STORAGE_DIR/{session_id}/audio/{seq}.m4a` ve `.../images/{id}.jpg` altında, UUID tabanlı yollarla saklanır. Kullanıcıdan gelen dosya adı asla yol olarak kullanılmaz.
- `AUDIO_RETENTION_DAYS` (varsayılan 7) sonunda sunucudaki ses dosyaları `cleanup` işiyle silinir. Asıl kayıt telefonda kalır. `0` değeri, işlem biter bitmez silmek demektir.
- Transkript ve üretilen içerik kalıcıdır; kullanıcı oturumu silince hepsi silinir.
- Uygulama sesi hiçbir yerde paylaşmaz. Onboarding'de tek cümlelik bir hatırlatma bulunur: "Ders ya da toplantıyı kaydetmeden önce konuşanlardan izin al."

### 4.7 Güvenlik ve eşleştirme

- `python -m app.cli pair --name "Telefonum"` komutu yeni bir cihaz token'ı üretir. Token veritabanında yalnızca `sha256` özeti olarak saklanır. Komut terminale QR kodu (ASCII) basar ve `pair.png` dosyasını kaydeder. QR içeriği: `{"v":1,"url":"https://...","token":"..."}`.
- Telefon QR'ı tarar ve token'ı `expo-secure-store` ile saklar.
- `python -m app.cli revoke <device_id>` token'ı iptal eder.
- Yükleme sınırları: segment ≤ 50 MB, içe aktarılan dosya ≤ 500 MB, fotoğraf ≤ 15 MB, not ≤ 10 000 karakter. İçerik türü kontrol edilir; görseller sunucuda yeniden kodlanır (EXIF temizlenir).
- Üretimde yalnızca HTTPS kullanılır (§10).

---

## 5. AI katmanı

### 5.1 Hat (pipeline)

```mermaid
flowchart TD
  A["Ses segmentleri"] --> N["normalize<br/>ffmpeg → 16 kHz mono FLAC"]
  N --> T["transcribe<br/>Whisper verbose_json"]
  I["Tahta fotoğrafları"] --> B["board<br/>Claude görsel → Markdown + LaTeX"]
  NT["Kullanıcı notları"] --> C
  T --> M["micro_extract (canlı mod)<br/>hızlı model → taslak kartlar"]
  T --> C["consolidate<br/>özet, bölümler, kavramlar"]
  B --> C
  K["İşaretler"] --> C
  M --> CA
  C --> CA["cards<br/>kart üretimi"]
  C --> Q["quiz<br/>test üretimi"]
  CA --> V["verify<br/>kaynağa bağlılık + tekrar ayıklama"]
  Q --> V
  V --> F["finalize<br/>durum: ready, kullanım kaydı, temizlik"]
```

**Dil modeli sağlayıcısı** (`LLMProvider` arayüzü: `generate(system, blocks, schema) -> pydantic model`, `vision(images, prompt, schema)`):

| `LLM_PROVIDER` | Ne zaman | Not |
|---|---|---|
| `anthropic` | Kart kalitesi en önemli ölçüt olduğunda | Ücretsiz katman yok; kredi yüklenir (en az 5 $). §11.1 |
| `gemini` | Sıfır maliyetle başlamak için | Google AI Studio'nun ücretsiz katmanıyla çalışır; dakikalık ve günlük istek sınırları düşüktür. Ücretsiz katmanda gönderilen içeriğin Google tarafından ürün geliştirmede kullanılabileceğini güncel şartlardan kontrol et. §11.1 |
| `fake` | Testler | `tests/fixtures/` altındaki kayıtlı yanıtlar. |

İki sağlayıcı da aynı prompt dosyalarını, aynı Pydantic şemalarını ve aynı `verify` aşamasını kullanır; fark yalnızca `providers/` altındaki adaptördedir. Varsayılan sağlayıcıya Faz 0'da örnek kayıttan iki sağlayıcının ürettiği kartlar yan yana karşılaştırılarak karar verilir (ADR-003). Kullanılan sağlayıcı her oturumun `stats` alanına ve `usage_events` tablosuna yazılır.

**Model ataması** (yalnızca ortam değişkenleriyle değiştirilir, koda gömülmez):

| Görev | Ortam değişkeni | `anthropic` varsayılanı | `gemini` varsayılanı |
|---|---|---|---|
| Özet, kavram, kart, test, Derse sor | `LLM_MODEL_SMART` | `claude-sonnet-5-5` | AI Studio'daki en güçlü (ücretsiz katmanda açık) model |
| Canlı taslak, doğrulama, tekrar kontrolü | `LLM_MODEL_FAST` | `claude-haiku-5-5` | Güncel "Flash" modeli |
| Tahta fotoğrafı | `LLM_MODEL_VISION` | `claude-sonnet-5-5` | `LLM_MODEL_SMART` ile aynı |
| Yazıya dökme | `STT_PROVIDER` ve `GROQ_STT_MODEL` | `groq` / `whisper-large-v3` | aynı |

Güncel model kimliklerini https://docs.claude.com ve https://ai.google.dev adreslerinden kontrol et. Gemini model adları sık değiştiği için koda yazılmaz, `.env`'de tutulur.

**Tahmini maliyet** (`anthropic`, Aralık 2026 fiyatlarıyla: Sonnet 5.5 girdi 2 $, çıktı 10 $, önbellekten okuma 0,10 $ / milyon token; Groq `whisper-large-v3` saatte 0,111 $): 90 dakikalık bir ders kabaca **0,40–0,60 $** tutar (yazıya dökme ~0,17 $, özet/kart/test ~0,30 $, doğrulama birkaç sent). Haftada 3 ders için ayda yaklaşık 5–8 $. `gemini` ve Groq ücretsiz katmanlarıyla bu tutar 0 olabilir; sınır aşılırsa işler kuyrukta bekleyip sonra devam eder. Fiyatlar `pricing.toml`'dan okunur, kodda yazmaz.

**Yazıya dökme sağlayıcıları** (`STTProvider` arayüzü: `transcribe(path, lang, prompt) -> list[Segment]`):

- `groq` (varsayılan, ADR-002): OpenAI uyumlu uç nokta (`base_url="https://api.groq.com/openai/v1"`), `response_format="verbose_json"` ile segment zaman damgaları gelir. Türkçe teknik terimlerde hata oranı daha düşük olduğu için varsayılan `whisper-large-v3`. Daha ucuz ve hızlı seçenek `whisper-large-v3-turbo`. Faz 0 ölçümü: 54 dakikalık ders 14 saniyede. **`prompt` parametresi kullanılmaz**; terim ipucu dökümün içine sızıp konuşmanın ~%22'sini kaybettirdi (ADR-002). Groq her istek için en az 10 saniye ücretlendirir; 5 dakikalık segmentlerde bu önemsizdir.
- `fake`: testler için, `tests/fixtures/` altındaki kayıtlı yanıtları döndürür.
- `gemini` (`gemini-transcribe-1`, `v1beta`): kelime düzeyinde zaman damgası ve en fazla 1 000 terimlik `custom_vocabulary`. Faz 0'da en doğru metni verdi ama 60 kat yavaştı ve uzun dosyada 503 döndü; bu yüzden `STT_PROVIDER=gemini` ile seçilebilen ikinci sağlayıcı ve Groq başarısız olursa yedektir.
- OpenAI ve yerel `faster-whisper` sağlayıcıları tek kullanıcılı bir araç için bakım yükünü katlar; şimdilik yazılmaz. Arayüz bunları sonradan eklemeye hazırdır (§16). Hangi sağlayıcı eklenirse eklensin zaman damgası vermek zorundadır; zaman damgası yoksa "kaynağı dinle" bozulur.
- Bilinen dil `language` (Groq) veya `language_codes` (Gemini) ile gönderilir. Ders sözlüğü (S9) yalnızca Gemini'nin `custom_vocabulary` alanına gider.

**Claude çağrıları (`anthropic`):**
- Yapılandırılmış çıktı: `output_config.format` alanında `{"type": "json_schema", "schema": ...}`. Şemadaki her nesnede `additionalProperties: false` zorunludur. Desteklenmeyen JSON Schema kısıtlarını dokümandaki "JSON schema limitations" bölümünden kontrol et. Yanıt geldikten sonra **aynı Pydantic modeliyle yeniden doğrula.**
- Prompt önbelleği: Aynı oturum için `consolidate`, `cards` ve `quiz` çağrıları aynı transkript bloğunu kullanır. Transkript bloğuna `cache_control: {"type": "ephemeral"}` ekle ve üç çağrıyı arka arkaya yap.
- Her çıktıya `prompt_version` yazılır (ör. `cards.v1`). Prompt dosyası değişince sürüm artar.

**Gemini çağrıları (`gemini`):**
- `google-genai` SDK'sı; yapılandırılmış çıktı için JSON şeması verilir (alan adını güncel dokümandan doğrula). Gemini'nin desteklemediği şema kısıtları `strict_schema()` içinde sağlayıcıya göre ayıklanır. Yanıt yine **aynı Pydantic modeliyle** doğrulanır.
- Önbellek: Gemini aynı önekle gelen istekleri kendiliğinden önbelleğe alabilir; transkript bloğunu her çağrıda isteğin başına koy.
- Ücretsiz katmanda 429 sık gelir: kuyruk `retry-after` değerine uyar, oturum "Sıra bekliyor (ücretsiz kota)" durumunu gösterir.

```python
# app/ai/providers/llm_anthropic.py içinden taslak (parametre adlarını SDK dokümanından doğrula)
resp = client.messages.create(
    model=settings.llm_model_smart,
    max_tokens=8000,
    system=load_prompt("cards.v1"),
    messages=[{
        "role": "user",
        "content": [
            {"type": "text", "text": transcript_block, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": task_block},
        ],
    }],
    output_config={"format": {"type": "json_schema", "schema": strict_schema(CardsOutput)}},
)
cards = CardsOutput.model_validate_json(resp.content[0].text)
```

### 5.2 Transkripti modele verme biçimi

Model; transkripti, tahta notlarını, kullanıcı notlarını ve işaretleri kısa kimliklerle görür ve çıktıda bu kimliklere atıf yapar:

```text
<ders>Veri Yapıları — 2026-12-12, 09:40, 87 dk, mod: ders</ders>
<isaretler>
★ 00:37:05
★ 01:02:40
</isaretler>
<tahta>
[b01 @00:21:10] Yığın (stack): LIFO. push O(1), pop O(1). $T(n) = O(1)$
[b02 @00:48:55] (diyagram) Bağlı liste düğümü: [veri | sonraki] → [veri | sonraki] → null
</tahta>
<notlar>
[n01 @00:36:50] bunu vizede soracakmış
[n02] geçen haftaki dizi örneğiyle karşılaştır
</notlar>
<dokum>
[s000 00:00] Evet arkadaşlar, bugün yığın ve kuyruk yapılarına giriyoruz...
[s001 00:12] ...
</dokum>
```

Kurallar:
- Segment kimliği `s` ve üç basamaklı sayı; 999'u geçerse dört basamak kullan.
- Ortalama log olasılığı düşük segmentlerin (`avg_logprob < -1.0`) sonuna `[?]` eklenir; model bu segmentlere dayanarak kesin kart üretmez.
- Kullanıcı notları iki işe yarar: **önem sinyali** ("vizede soracak" → yakınındaki kavramın `importance` değeri 3 olur, işaret gibi kartla karşılanır) ve **kaynak** (notta geçen bilgi `n..` kimliğiyle atıf alabilir). Notta yazım hatası olabilir; model notu transkriptle çelişiyorsa transkripti esas alır. Yalnızca nottan oluşan oturumda `<dokum>` bloğu boştur ve kaynak yalnızca `n..` ve `b..` kimlikleridir.

### 5.3 Çıktı şemaları

Doğruluk kaynağı `app/ai/schemas.py` içindeki Pydantic modelleridir. Aşağıdaki özet TypeScript notasyonuyla yazılmıştır:

```ts
type ConsolidateOutput = {
  title: string;                       // oturum için kısa başlık
  tldr: string;                        // en fazla 3 cümle
  chapters: { title: string; start_id: string; end_id: string; summary: string }[];
  key_points: { text: string; source_ids: string[] }[];
  concepts: {
    term: string; definition: string; example: string | null;
    importance: 1 | 2 | 3;             // 3 = sınavda çıkma olasılığı yüksek / hoca vurguladı
    source_ids: string[];
  }[];
  formulas: { latex: string; meaning: string; source_ids: string[] }[];
  meeting: null | {
    decisions: { text: string; source_ids: string[] }[];
    action_items: { task: string; owner: string | null; due: string | null; source_ids: string[] }[];
    open_questions: { text: string; source_ids: string[] }[];
  };
};

type CardsOutput = {
  cards: {
    concept_term: string | null;
    type: 'basic' | 'cloze' | 'reverse';
    front: string;                     // cloze ise boşluk {{c1::...}} biçiminde
    back: string;
    extra: string | null;              // kısa ek açıklama veya örnek
    bloom: 'remember' | 'understand' | 'apply';
    source_ids: string[];              // en az 1
    covers_bookmark: string | null;    // "00:37:05" gibi
  }[];
};

type QuizOutput = {
  items: {
    type: 'mcq' | 'true_false' | 'cloze';
    prompt: string;
    options: string[] | null;          // mcq: tam 4 seçenek
    correct_index: number | null;      // mcq ve true_false
    answer_text: string | null;        // cloze
    explanation: string;               // neden doğru + en çekici yanlışın neden yanlış olduğu
    source_ids: string[];
  }[];
};

type VerifyOutput = {
  verdicts: { item_id: string; verdict: 'supported' | 'partial' | 'unsupported'; note: string | null }[];
};
```

`CardsOutput` için katı JSON Schema örneği (diğerleri aynı kalıpla Pydantic'ten üretilir):

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["cards"],
  "properties": {
    "cards": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["concept_term", "type", "front", "back", "extra", "bloom", "source_ids", "covers_bookmark"],
        "properties": {
          "concept_term":    {"type": ["string", "null"]},
          "type":            {"type": "string", "enum": ["basic", "cloze", "reverse"]},
          "front":           {"type": "string"},
          "back":            {"type": "string"},
          "extra":           {"type": ["string", "null"]},
          "bloom":           {"type": "string", "enum": ["remember", "understand", "apply"]},
          "source_ids":      {"type": "array", "items": {"type": "string"}},
          "covers_bookmark": {"type": ["string", "null"]}
        }
      }
    }
  }
}
```

### 5.4 Kart kalite kuralları (prompt'a girer)

1. **Atomik:** Bir kart, tek bir bilgi.
2. Ön yüz **tek ve net cevabı olan** bir soru. Her kart "X nedir?" olmasın; "neden", "nasıl", "farkı ne", "hangi durumda" ve uygulama soruları karışık gelsin.
3. Arka yüz kısa olsun (genelde 25 kelimeden az). Uzun açıklama `extra` alanına gider.
4. Soru cevabı ele vermesin.
5. Cloze kartlarda boşluk anahtar terimdir, dolgu kelime değildir. Kart başına bir boşluk.
6. Listeler tek karta sığdırılmaz. Saymalı içerik (ör. "OSI'nin 7 katmanı") ya ayrı kartlara ya da madde başına bir cloze karta bölünür.
7. Mümkünse hocanın kendi örneği kullanılır.
8. Her kartta en az bir `source_ids` bulunur. Formül tahtadan geldiyse `b..`, bilgi kullanıcı notundan geldiyse `n..` kimliği verilir.
9. Kaynakta olmayan bilgi eklenmez. Hoca açıkça yanlış konuştuysa (ör. kendini düzelttiyse) düzeltilmiş hali kullanılır. Emin olunamayan kart `needs_review` olarak işaretlenir.
10. Bloom dağılımı (içerik izin verdikçe): en az %50 hatırlama, en az %30 anlama, en az %10 uygulama.
11. **Her işaretli an** (±60 saniye) ve önem bildiren **her kullanıcı notu** en az bir kartla karşılanır.
12. **Kart sayısı:** `hedef = clamp(round(süre_dk / 2), 8, 40)`, yoğunluk ayarıyla çarpılır (az ×0,6, normal ×1, çok ×1,5). Tahta fotoğrafı tek başına işleniyorsa fotoğraf başına 3–8 kart. Yalnızca nottan oluşan oturumda `clamp(round(kelime / 60), 3, 30)`.

### 5.5 Test kuralları

- Oturum başına 8–12 soru: yaklaşık %60 çoktan seçmeli, %20 doğru/yanlış, %20 boşluk doldurma.
- Çoktan seçmelide tam 4 seçenek ve tek doğru cevap bulunur. Çeldiriciler aynı dersteki ilgili kavramlardan ve tipik yanılgılardan gelir; uzunluk ve dil bilgisi bakımından doğru cevaba benzer. "Hepsi" ve "Hiçbiri" seçenekleri yasaktır.
- **Konum yanlılığına karşı:** Modeller doğru cevabı belirli konumlara yığma eğilimindedir. Seçenekleri sunucuda üretimden **sonra** karıştır ve `correct_index` değerini buna göre güncelle.
- Doğru/yanlış sorularında doğru ve yanlış cevaplar yaklaşık eşit dağılır.
- Açıklama iki şeyi söyler: doğru cevabın neden doğru olduğunu ve en çekici yanlış seçeneğin neden yanlış olduğunu.

### 5.6 Kaynağa bağlılık doğrulaması (verify)

1. Her kart ve soru için atıf yapılan segmentlerin, tahta notlarının ve kullanıcı notlarının metni toplanır.
2. Hızlı model her öğe için `supported`, `partial` veya `unsupported` kararı verir.
3. `unsupported` öğe silinir. `partial` öğe `needs_review` olur ve arayüzde küçük bir "kontrol et" işareti gösterilir.
4. Tekrar ayıklama: Aynı oturumda ve aynı dersin mevcut kartlarında normalize metin benzerliği (`rapidfuzz.token_set_ratio > 90`) olanlardan yalnızca iyisi kalır.
5. Hedef: kaynağa bağlılık oranı en az %95. Oran `sessions.stats` içine yazılır ve `scripts/eval_cards.py` tarafından raporlanır.

### 5.7 Canlı mod (S1)

- Kayıt sırasında her segment geldiğinde `transcribe` ve ardından `micro_extract` çalışır. Hızlı model, son segment ile bir önceki segmentin son 60 saniyesine bakar; en fazla 3 taslak kart ve aday terimler döndürür.
- Taslaklar `status='draft'` ile yazılır ve kayıt ekranında görünür (§8.3).
- `finalize` sonrasında `consolidate` taslakları da girdi olarak alır ve her birini tutar, birleştirir ya da atar. Böylece canlı mod son kalitenin önüne geçmez.

### 5.8 Toplantı modu

`meeting.v1.md` prompt'u kullanılır. Çıktıda kararlar, aksiyonlar (sahibi ve tarihi, yalnızca konuşmada söylendiyse) ve açık sorular bulunur. Kart ve test üretimi varsayılan olarak kapalıdır; ayarlardan açılabilir. Konuşmacı ayrımı (diarization) MVP'de yoktur. Model, kimin söylediği konuşmadan açıkça anlaşılmıyorsa sahip alanını `null` bırakır.

### 5.9 Tahta fotoğrafı

- Telefonda uzun kenar 2000 piksele indirilir ve JPEG kalite 0,8 ile sıkıştırılır.
- `board.v1.md` kuralları: Yazıyı olduğu gibi aktar; formülleri LaTeX'e çevir; diyagramları kısa ve yapısal biçimde betimle; okunamayan yeri `[?]` ile işaretle; yorum katma.
- Fotoğraf kayıt sırasında çekildiyse `at_ms` değeriyle transkriptteki doğru yere yerleştirilir (§5.2'deki `<tahta>` bloğu).

### 5.10 Dil

- `source_lang='auto'` ise ilk segmentin yazıya dökme çıktısındaki dil kullanılır; diğer segmentler bu dille gönderilir.
- `card_lang_mode`:
  - `same`: kaynak dil,
  - `tr`: her şey Türkçe,
  - `bilingual`: terim kaynak dilde, açıklama Türkçe (ör. ön yüz "*Amortized analysis* nedir?", arka yüz Türkçe).
- Özet her zaman kullanıcının arayüz dilindedir.

### 5.11 Maliyet kontrolü

- Her model çağrısı `usage_events` tablosuna yazılır (token sayıları, önbellekten okunan token, ses saniyesi).
- Fiyatlar koda gömülmez; `pricing.toml` dosyasından okunur. Kullanıcı fiyatları sağlayıcının güncel sayfasından günceller.
- `MONTHLY_BUDGET_USD` aşılırsa yeni AI işleri `budget_exceeded` hatasıyla bekletilir ve uygulamada açıkça gösterilir. Kayıtlar kaybolmaz; bütçe artırılınca işleme devam eder.
- `MAX_SESSION_MINUTES` (varsayılan 240) üstündeki kayıtlar reddedilmez, uyarıyla işlenir.

### 5.12 Uzun kayıtlar

3 saatlik bir Türkçe ders yaklaşık 20–25 bin kelime, yani kabaca 50–70 bin token eder ve tek bir çağrıya rahatça sığar. Bu yüzden ayrı bir map-reduce hattı **yazılmaz**. Bunun yerine:
- Kart ve test üretimi, süre 90 dakikayı aşınca bölüm (chapter) gruplarına ayrılmış birkaç çağrıyla yapılır (aynı önbellekli transkript bloğu, farklı görev bloğu). Böylece çıktı token sınırına takılmaz.
- Transkript `LLM_LONG_CONTEXT_TOKENS` eşiğini (varsayılan 150 000) aşarsa oturum uyarıyla işlenir ve olay kaydedilir. Bu durum gerçekte sık görülürse map-reduce eklenir (§16).

### 5.13 Derse sor (S11)

- Kapsam bir oturumsa o oturumun §5.2 biçimindeki bloğu, bir dersse dersin bütün oturumlarının özetleri ve kavramları ile soruya en çok benzeyen transkript pencereleri (basit anahtar kelime ve `rapidfuzz` puanı, vektör veritabanı yok) verilir.
- `ask.v1.md`: Yalnızca verilen kaynaklardan cevap ver; kaynakta yoksa "Bu kayıtlarda geçmiyor" de; her cümle sonunda `[s123]` biçiminde atıf yap.
- Çıktı şemayla doğrulanır; atıf yapılan kimliklerin gerçekten verilen bağlamda bulunduğu kontrol edilir, bulunmayan atıf silinir.
- Aynı oturuma arka arkaya sorulan sorularda transkript bloğu önbellekten okunur.
- Soru ve cevaplar yalnızca telefonda tutulur (oturum ekranındaki "Sor" sekmesi).

---

## 6. Mobil uygulama

### 6.1 Katmanlar

```
app/ (rotalar, ince)  →  src/features/* (iş mantığı, hook'lar)  →  src/db, src/api (veri)
                                     ↓
                          src/design/* (görsel ilkel bileşenler, token'lar)
```

- Rota dosyaları sadece kompozisyon yapar; mantık `features/` altında bulunur.
- Saf mantık (rotasyon kararı, FSRS adaptörü, senkron birleştirme, yükleme durum makinesi) React'tan bağımsız yazılır ve Jest ile test edilir.

### 6.2 Yerel veritabanı (Drizzle şeması özeti)

```text
courses, sessions, transcript_segs, concepts, summaries, quiz_items   # sunucudan senkronlanan içerik
cards           (+ yerel alan: local_edit_pending)
card_state      card_id(pk), due, stability, difficulty, elapsed_days, scheduled_days,
                learning_steps, reps, lapses, state, last_review     # ts-fsrs Card alanları
review_logs     id, card_id, rating, reviewed_at, elapsed_days, scheduled_days, state
quiz_attempts   id, session_id, item_id, chosen, correct, answered_at
recordings      id, session_id, seq, uri, offset_ms, duration_ms, sha256, upload_state, attempts, last_error
board_photos    id, session_id, uri, at_ms, upload_state
bookmarks       id, session_id, at_ms
notes           id, session_id, at_ms, text, upload_state                # M13
schedule_slots  id, course_id, weekday(1..7), start_min, end_min, remind  # S10, yalnızca telefonda
ask_history     id, session_id, course_id, question, answer_md, citations, asked_at   # S11
outbox          id, kind, payload, created_at, attempts      # sunucuya gidecek değişiklikler
sync_meta       key, value                                    # cursor vb.
```

- `card_state` alan adları kurulu `ts-fsrs` sürümünün `Card` tipine göre ayarlanır; sürüm değişince migration yazılır.
- FTS5 (Could): `expo-sqlite` derlemesinde FTS5'in açık olduğunu doğrula; değilse kartlar ve transkript üzerinde `LIKE` ile ara.

### 6.3 Kayıt motoru

**Amaç:** 3 saate kadar, ekran kapalıyken, kesintisiz kayıt. Kayıt ~5 dakikalık segmentlere bölünür. Bunun üç faydası var:
- Uygulama çökerse en fazla bir segment kaybolur.
- Yükleme kayıt sürerken başlar.
- Canlı mod mümkün olur.

**Ortak ayarlar:** AAC (`.m4a`), mono, 22 050 Hz, 48 kbps. Saatte yaklaşık 21 MB, 5 dakikalık segment yaklaşık 1,8 MB.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> arming: Kaydı başlat
  arming --> recording: izinler ve ses modu tamam
  recording --> rotating: segment sınırı
  rotating --> recording: yeni segment başladı
  recording --> paused: Duraklat / telefon araması
  paused --> recording: Devam et
  recording --> stopping: Kaydı bitir
  stopping --> finished
  arming --> idle: izin reddedildi
```

**Plan A: `expo-audio`** (önce bu denenir)
- Config plugin: `["expo-audio", { "microphonePermission": "...", "enableBackgroundRecording": true }]`. Android'de bu ayar kayıt için foreground service ile izinleri ekler ve kayıt boyunca kalıcı bir bildirim gösterir.
- Çalışma anında arka planda kaydı ses modu ayarıyla etkinleştir (`setAudioModeAsync`; seçenek adını SDK dokümanından doğrula).
- Metering açık; seviye 250 ms'de bir okunur.
- **Sessizlikte rotasyon:** Segment 240 saniyeyi geçtiyse ve ölçülen seviye en az 700 ms boyunca gürültü tabanının (son 30 saniyenin 10. yüzdeliği) +6 dB altında kaldıysa kaydı durdur ve hemen yenisini başlat. 360 saniyeye kadar uygun sessizlik bulunamazsa yine de döndür. Böylece durdurup başlatma arasındaki kısa boşluk bir duraksamaya denk gelir.
- `expo-audio` kayıtları varsayılan olarak cache klasörüne yazar ve sistem yer azaldığında cache'i silebilir. Bu yüzden her segment biter bitmez `documentDirectory/recordings/{sessionId}/{seq}.m4a` konumuna taşınır, `recordings` tablosuna yazılır ve yükleme kuyruğuna eklenir.

**Plan B: yerel Expo modülü `retain-recorder`** (Plan A, Faz 0 testini geçemezse)
- `npx create-expo-module@latest --local retain-recorder` ile Kotlin modülü.
- `foregroundServiceType="microphone"` olan kendi foreground service'i, `FOREGROUND_SERVICE_MICROPHONE` izni ve kalıcı bildirim (Duraklat ve Bitir eylemleriyle).
- `MediaRecorder` ile `setMaxFileSize(~1,8 MB)` kullanılır. `MEDIA_RECORDER_INFO_MAX_FILESIZE_APPROACHING` olayında `setNextOutputFile(...)` çağrılır. Bu yöntem **boşluksuz** segment geçişi sağlar ve kayıt hiç durmaz.
- JS'e olaylar: `onSegmentFinished({uri, seq, durationMs})`, `onLevel({db})`, `onInterrupted({reason})`.
- Android 14 ve sonrasında mikrofon foreground service'i yalnızca uygulama ön plandayken başlatılabilir. Kullanıcı "Kaydı başlat"a dokunduğunda başlatmak bu koşulu sağlar; servis kayıt boyunca durdurulmaz.

**Faz 0 karar kriteri (ADR-001):** Plan A ile gerçek telefonda, ekran kapalı, 30 dakikalık kayıtta:
- (a) bütün rotasyonlar arka planda başarılı olmalı,
- (b) segment arası boşluk ortalama 300 ms'den az olmalı,
- (c) sesin sessizliğe dönüştüğü bir segment olmamalı.

Biri bile sağlanmazsa Plan B'ye geçilir.

**Kenar durumlar:**
- **Telefon araması veya ses odağı kaybı:** Otomatik duraklat; boşluk süresini işaretle, kullanıcıya göster.
- **Kulaklık veya Bluetooth mikrofon değişimi:** Kayıt kesilirse segmenti kapat ve yenisini başlat.
- **Depolama 200 MB'nin altına inerse** uyar, 50 MB'nin altına inerse kaydı güvenle bitir.
- **Pil optimizasyonu:** Samsung, Xiaomi ve benzeri üreticilerin agresif pil yönetimi foreground service'i bile öldürebilir. Onboarding'de üreticiye özel "Pil kısıtlamasını kaldır" adımı bulunur (§6.9).
- **Uygulama yeniden açıldığında** `recordings` tablosunda yarım kalan segment varsa kurtarmayı dene. Kurtarılamazsa atla ve oturumu "eksik segment" bilgisiyle tamamla.

### 6.4 Yükleme kuyruğu

- Durum makinesi: `pending → uploading → uploaded | failed(retry)`. Bilgiler SQLite'ta durur, uygulama yeniden açılınca kaldığı yerden devam eder.
- Aynı anda en fazla 2 yükleme. Üstel geri çekilme (2 s'den başlar, üst sınır 5 dk). Bağlantı geri gelince (`@react-native-community/netinfo` veya Expo eşdeğeri) kuyruk hemen tetiklenir.
- Kayıt sürerken foreground service süreci canlı tuttuğu için yüklemeler arka planda da ilerler.
- Sıra: önce `PUT /sessions/{id}`, sonra segmentler `seq` sırasıyla (ya da içe aktarılan tek dosya), sonra fotoğraflar, işaretler ve notlar, en son `finalize`.
- Yükleme kuyruğu saf bir durum makinesi olarak yazılır (React'tan bağımsız) ve Jest ile test edilir.

### 6.5 Senkronizasyon

- Sunucu, AI'ın ürettiği içeriğin sahibidir; kullanıcının tekrar durumu (`card_state`, `review_logs`) ise yalnızca telefondadır.
- Çekme: `GET /v1/sync?cursor=` ile gelen kayıtlar `upsert` edilir ve imleç ilerletilir. Uygulama ön plana gelince, işleme tamamlanınca ve aşağı çekip yenileyince çalışır.
- Gönderme: Kart düzenleme ve silme işlemleri `outbox` tablosuna yazılır, `base_version` ile gönderilir. `409` gelirse sunucu sürümü gösterilir ve kullanıcıya seçim yaptırılır.
- Sunucuda silinen kart yerelde de silinir; `card_state` verisi 30 gün çöp kutusunda tutulur.

### 6.6 Aralıklı tekrar (FSRS)

```ts
import { fsrs, generatorParameters, createEmptyCard, Rating } from 'ts-fsrs';

const scheduler = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: true }));
const preview = scheduler.repeat(card, new Date());   // dört derece için sonraki durum
// preview[Rating.Good].card.due → "İyi" düğmesinin altında gösterilecek aralık
```

- Hedef hatırlama oranı ayarlardan değiştirilebilir (0,85–0,95; varsayılan 0,90).
- Günlük yeni kart sınırı varsayılan 20, tekrar sınırı yok.
- Testte yanlış yapılan sorudan üretilen kart (`origin='mistake'`) desteye girer ve ilk gün gösterilir.
- Ders sayfasındaki "Hafıza haritası", her kartın bugünkü hatırlanma olasılığını (retrievability) kullanır (§8.7).

### 6.7 Çevrimdışı davranış

| İşlem | İnternet yokken |
|---|---|
| Kayıt, işaret, fotoğraf, not | Tamamen çalışır; yükleme bekler. |
| Derse sor | Çalışmaz; "Bağlantı gelince sorabilirsin" yazar. Önceki sorular ve cevaplar okunabilir. |
| Kart çalışma, test çözme | Tamamen çalışır (içerik daha önce senkronlandıysa). |
| AI işleme | Bağlantı gelince başlar. Arayüzde "Bağlantı bekleniyor, kayıt telefonda güvende" yazar. |
| Kaynağı dinle | Ses telefonda olduğu için çalışır. |

### 6.8 İzinler

`RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS` (Android 13+), `CAMERA`. Her izin ihtiyaç anında, kısa bir açıklamayla istenir; uygulama açılır açılmaz toplu izin istenmez.

### 6.9 Cihaz uyumluluğu (bütün Android telefonlar)

Hedef: Uygulama tek bir APK ile piyasadaki Android telefonların büyük çoğunluğunda çalışır. **Birincil test cihazı Samsung Galaxy S24'tür**; diğer cihazlar emülatörle ve kontrol listesiyle güvenceye alınır.

| Konu | Karar |
|---|---|
| Uygulama adı ve paket | Görünen ad **Retain**; paket adı (`android.package`) **`com.retain.app`**. Paket adı ilk kurulumdan sonra değiştirilmez; değişirse telefon onu ayrı bir uygulama sayar. |
| En düşük Android sürümü | Kurulu Expo SDK'nın desteklediği alt sınır (`minSdkVersion`, Faz 0'da `docs.expo.dev/versions/v58.0.0` tablosundan doğrulanıp ADR-001'e yazılır). Bu sınırı yükseltecek bir kütüphane eklenmez; eklenmesi gerekirse ADR yazılır. |
| `targetSdkVersion` | SDK'nın varsayılanı (en güncel Android). Android 14+ için mikrofon foreground service türü, Android 13+ için bildirim izni, Android 15+ için kenardan kenara (edge-to-edge) çizim zorunlulukları buna göre karşılanır. |
| İşlemci mimarisi | **Evrensel APK**: `arm64-v8a`, `armeabi-v7a`, `x86_64` (emülatör). Eski 32 bit telefonlar da çalışır. Yalnızca `arm64-v8a` içeren küçük APK isteğe bağlı ikinci bir profildir (§9.3). |
| 16 KB bellek sayfası | Android 15+ cihazların bir kısmı 16 KB sayfa boyutu kullanır. Bütün yerel kütüphanelerin (Skia, Reanimated, Plan B modülü) 16 KB hizalı olduğu Faz 0'da 16 KB emülatör imajında doğrulanır. |
| Ekran boyutları | 320 dp genişlikten tablete kadar düzen bozulmaz; katlanabilir cihazlarda katlama/açma sırasında kayıt sürer. Ufuk oranları yüzde olarak tanımlı olduğu için ölçeklenir; çok kısa ekranlarda (yükseklik < 640 dp) gök içeriği sıkışır, düğmeler küçülmez. |
| Kenardan kenara | Durum çubuğu ve hareket çubuğu için `react-native-safe-area-context`; gök durum çubuğunun arkasına uzanır, alt gezinme hareket çubuğunun üstünde kalır. |
| Zayıf telefonlar | Cihaz sınıfı (RAM, `PixelRatio`) ilk açılışta ölçülür. Düşük sınıfta bulut animasyonu ve yoğuşma basitleşir (azaltılmış hareket davranışı), gök statik gradyan olur. Kayıt ve çalışma hiçbir cihazda bundan etkilenmez. |
| Üretici pil yönetimi | `expo-device` ile üretici okunur ve onboarding o üreticiye özel adımı gösterir. **Samsung (One UI):** Ayarlar → Pil → Arka plan kullanım sınırları → "Hiç uyumayan uygulamalar" listesine Retain eklenir ve uygulamanın pil ayarı "Kısıtlanmamış" yapılır. **Xiaomi/Redmi/POCO:** Otomatik başlatma açık, pil tasarrufu "Kısıtlama yok". **Huawei/Honor, Oppo/Realme/OnePlus, Vivo:** benzer adımlar (güncel yollar için dontkillmyapp.com). Diğer üreticilerde standart `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` ekranı açılır. |
| Mikrofon erişimi | Android 12+ gizlilik göstergesi ve mikrofon erişim anahtarı kapalıysa kullanıcıya açık bir mesaj gösterilir ("Mikrofon erişimi kapalı; hızlı ayarlardan aç"). Başka bir uygulama mikrofonu kullanıyorsa kayıt başlamaz ve bu söylenir. |
| Dil ve bölge | Arayüz Türkçe ve İngilizce; cihaz dili başka bir şeyse İngilizce. Tarih ve saat biçimleri cihaz yerel ayarından. |

**Test matrisi** (Faz 0'dan itibaren güncellenir, sonuçlar `docs/DEVICE_TESTS.md`'de):

| Cihaz | Nasıl | Ne test edilir |
|---|---|---|
| Samsung Galaxy S24 (Android 14, One UI 6.1) | Fiziksel, kullanıcı | Her şey; özellikle ekran kapalı uzun kayıt ve pil yönetimi. |
| En düşük desteklenen API seviyesi | Emülatör | Açılış, eşleştirme, içe aktarma, çalışma. |
| Android 10 ve Android 13 | Emülatör | İzin akışları (bildirim izni farkı). |
| En güncel Android, 16 KB sayfa imajı | Emülatör | Açılış ve yerel kütüphaneler. |
| Küçük ekran (ör. 360×640 dp) ve tablet | Emülatör | Düzen, font ölçekleme %200. |
| Düşük RAM'li cihaz profili (2–3 GB) | Emülatör | Soğuk açılış, düşük sınıf görsel davranışı. |
| Çeşitli gerçek cihazlar (isteğe bağlı) | Firebase Test Lab ücretsiz kotası, Robo testi | Açılış ve çökme taraması. |

---

## 7. Tasarım dili

### 7.1 Konsept: Gündüz göğü, gece zemini

Sürrealist resim geleneğinde (Magritte, de Chirico) sık görülen bir paradoks vardır: aydınlık bir gündüz göğü, altında gece karanlığında bir zemin. Retain bu paradoksu bir **bilgi mimarisi** olarak kullanır. Hiçbir eserin kompozisyonu kopyalanmaz; yalnızca fikir alınır.

- **Gök (üst):** Duyulan, girdi, şu an. Kayıt, işaret koyma, fotoğraf çekme ve not ekleme burada olur.
- **Zemin (alt):** Saklanan, öğrenilen, kalıcı olan. Kartlar, arşiv ve testler burada yaşar.
- **Ufuk:** İkisinin sınırı. Uygulamanın tek cesur fikri **hareket eden ufuktur.** Ekrandan ekrana geçerken ufuk yükselir ya da alçalır. Kayıt ekranında ekranın çoğu gök, çalışma ekranında ekranın çoğu gecedir. Kullanıcı nerede olduğunu ufkun yüksekliğinden anlar.
- **Yoğuşma:** Gündüz duyulan ses işlenince damlalar halinde ufuktan geçip zemine düşer ve kartlara dönüşür; tıpkı gece yoğunlaşan çiy gibi. Unutmak da buharlaşmaktır: Hafıza haritasında hatırlanma olasılığı düşen kartların noktaları soluklaşır.

### 7.2 Altı ilke

1. **Cesaret tek yerde harcanır.** Hareket eden ufuk ve yoğuşma anı akılda kalan şeylerdir. Geri kalan her şey sessiz ve disiplinlidir.
2. **Mekân bilgidir.** Bir öğenin nerede durduğu ne olduğunu söyler: gökte eylem, zeminde bilgi.
3. **Biçim bilgidir.** Gökteki nesneler yuvarlaktır (güneş, düğmeler, işaretler). Zemindeki nesneler köşeli levhalardır (kartlar, arşiv katmanları).
4. **Renk bilgidir.** Her oturum, kaydedildiği saatin gökyüzü rengini taşır. Sabah dersinin kartlarının üst kenarında şafak, akşam toplantısının kartlarında akşam rengi bulunur. Bir kartın hangi dersten geldiği bir bakışta anlaşılır.
5. **Hareket bir sonuca hizmet eder.** Kendiliğinden oynayan tek orkestra anı yoğuşmadır. Diğer bütün hareketler kullanıcının bir eylemine cevaptır (sekme değiştirme, kart çevirme, cevap verme). Bulutların ağır akışı yalnızca kayıt ekranında, çok yavaş ve sessizdir.
6. **Sözcükler sadedir.** Düz Türkçe fiiller ve cümle düzeni kullanılır. Şiirsellik yalnızca marka cümlesinde ("Bir kez duy, aklında kalsın.") bulunur.

### 7.3 Renk

`src/design/tokens.ts` içinde tanımlanır. Ekranlarda yalnızca anlamsal adlar kullanılır.

| Token | Hex | Kullanım |
|---|---|---|
| `sky.zenith` | `#7FA8D8` | Göğün tepesi. |
| `sky.horizon` | `#DCE8F1` | Ufka yakın gök. Fiziksel olarak doğru olduğu için ufka yaklaştıkça açılır. |
| `night.rim` | `#1A2A4A` | Ufkun hemen altı (gökten yansıyan hafif aydınlık). |
| `night.base` | `#0E1830` | Zeminin derinliği. Bu bir lacivert, siyah değil. |
| `ink` | `#13213A` | Gök üstündeki metin. |
| `chalk` | `#E6EDF5` | Gece üstündeki ana metin (soğuk beyaz, krem değil). |
| `chalk.muted` | `#9AA9C0` | İkincil metin. |
| `dew` | `#9FE6D8` | Zemindeki etkileşim: odak halkası, seçim, doğru cevap. |
| `lamp` | `#F3B13F` | Dikkat: canlı kayıt halesi, vadesi gelmiş kart, yanlış cevap. |
| `alarm` | `#EF6F82` | Yalnızca sistem hataları (yükleme başarısız, sunucuya ulaşılamıyor). |

**Saat gökleri** (oturumun `recorded_at` saatine göre; kart kenarı, arşiv katmanı ve oturum başlığı şeridi için):

| Ad | Saat aralığı | Üst → ufuk |
|---|---|---|
| Şafak | 05:00–10:00 | `#C9D6EA` → `#F2C7B8` |
| Öğle | 10:00–15:00 | `#8FB6E0` → `#D7E6F2` |
| İkindi | 15:00–19:00 | `#9DB4D6` → `#E8B77A` |
| Akşam | 19:00–05:00 | `#4E4F86` → `#9F5541` |

Ana ekrandaki gök, cihaz saatine göre bu dört palet arasında çok yavaş ve fark edilmeyecek kadar hafif yumuşar.

Akşam ufku ilk taslakta `#C98B7A` idi; üst ucu koyu olduğu için akşam göğünde metin `chalk` ve `chalk` o ufukta 2,39:1 kalıyordu. Aynı tonun koyusu `#9F5541` (4,62:1) kullanılır. Paletler arası 45 dakikalık geçişlerde ara tonlar yüzünden gök metni en az 3:1'dir (WCAG büyük metin eşiği); bu yüzden gök üstünde doğrudan yalnızca büyük metin (`title` ve üstü) durur, küçük metin dolgulu bir yüzeyde (hap düğme) olur. Metin rengi (`ink` ya da `chalk`) gradyanın iki ucuna göre seçilir (`src/design/sky.ts`).

**Kural:** Metin ve zemin çiftlerinin hepsi WCAG AA'yı (normal metin için en az 4,5:1) sağlar. `scripts/check_contrast.ts` bütün token çiftlerini denetler; geçemeyen değer ayarlanır.

### 7.4 Tipografi

İki aile var ve birbirinden açıkça farklılar:

| Aile | Rol | Neden |
|---|---|---|
| **Anybody** (Google Fonts, değişken: genişlik 50–150, ağırlık 100–900) | Başlıklar, sayaç, gezinme, düğmeler | Genişlik ekseni yazıyı tasarımın etkin bir parçası yapar: Geniş kesit (130) gökteki büyük başlıkları ve seçili sekmeyi, dar kesit zemindeki sakin metni taşır. |
| **Literata** (Google Fonts, değişken: optik boyut, ağırlık) | Özet, kart içeriği, açıklamalar, döküm | Uzun okuma için tasarlanmış bir serif; Türkçe desteği güçlü. |

Teknik notlar:
- React Native, Android'de değişken font eksenlerini `Text` bileşeninde güvenilir biçimde desteklemez. Bu yüzden `fonttools varLib.instancer` ile **statik kesitler** üret: Anybody için genişlik 75, 100, 130 ile ağırlık 400, 600, 800; Literata için 400, 400 italik ve 600. Script `scripts/make-fonts.py` dosyasına yazılır.
- Genişlik **animasyonu yapılmaz.** Seçili sekmede dar ve geniş statik kesit arasında 180 ms'lik çapraz geçiş yeterlidir. (Skia ile sürekli genişlik animasyonu yüksek risk ve düşük getiri olduğu için plandan çıkarıldı.) Kayıt sayacı nefes almaz; sesle nefes alan şey güneş halesidir.
- **Türkçe glif kontrolü:** `dev/showroom` ekranında "ĞğŞşİıÇçÖöÜü — Işığın İzmir'deki ağır gölgesi" satırı her kesitte gösterilir. Eksik glif çıkarsa Anybody yerine Bricolage Grotesque (genişlik ekseni 75–100) kullanılır.
- Sayaçta eşit genişlikli rakam: `fontVariant: ['tabular-nums']`. Font desteklemiyorsa her rakam sabit genişlikli bir kutuya yerleştirilir.

**Tip ölçeği** (klasik ölçek, dp): 12, 14, 16, 18, 21, 24, 36, 48, 72

| Stil | Aile | Boyut / satır yüksekliği | Not |
|---|---|---|---|
| `display` | Anybody 130 / 800 | 48 / 52 | Oturum başlığı (gök şeridinde). |
| `timer` | Anybody 130 / 600 | 72 / 72 | Kayıt sayacı, eşit genişlikli rakam. |
| `title` | Anybody 100 / 600 | 24 / 30 | |
| `ui` | Anybody 100 / 400 | 16 / 22 | Düğme ve gezinme. |
| `cardFront` | Literata 400 | 24 / 34 | |
| `body` | Literata 400 | 17 / 27 | Serif için daha geniş satır aralığı. |
| `caption` | Literata 400 italik | 14 / 21 | |

Satır uzunluğu en fazla ~70 karakter (`maxWidth` ile sınırlanır). Metin sola yaslıdır. Ortalanmış metin yalnızca kart ön yüzünde ve tek satırlık boş durum mesajlarında kullanılır.

### 7.5 Biçim ve köşe dili

| Nesne | Yer | Biçim |
|---|---|---|
| Güneş (kayıt), işaret, gök düğmeleri | Gök | Tam daire veya hap biçimi. |
| Kart levhası | Zemin | Köşe yarıçapı 6 dp, gölge yok. Üst kenarında 10 dp'lik saat göğü şeridi bulunur ("her kart geldiği göğü hatırlar"). |
| Arşiv katmanı | Zemin | Köşesiz yatay katman. Kalınlık oturum süresiyle orantılı (en az 56 dp). |
| Alt sayfa (bottom sheet) | Zemin | Yalnızca üst köşeler 28 dp. |

Gölge yerine **ışık** kullanılır: Levhaların üst kenarında `night.rim` tonunda 1 dp'lik ince bir aydınlık bulunur, sanki ufuktan gelen ışık vuruyormuş gibi.

### 7.6 Hareket

`src/design/motion.ts` içinde merkezî olarak tanımlanır.

| Hareket | Tetikleyici | Tanım |
|---|---|---|
| **Ufuk geçişi** | Sekme değiştirme | Ufuk yüksekliği yay (spring) ile yeni değere gider (`damping: 18, stiffness: 140`). Kayıt %68, Arşiv %45, Çalış %18. Gök içeriği ufukla birlikte sıkışır. |
| **Güneş halesi** | Kayıt sürerken | Hale yarıçapı ses seviyesini izler (100 ms yumuşatma). Renk `lamp`. |
| **İşaret** | İşaret koy | Güneşten küçük bir halka kopar ve gökte sabit bir noktaya yerleşir: gündüz göğünde bir yıldız. Kayıt boyunca bütün işaretler gökte görünür. |
| **Not** | Not kaydedildi | Alt sayfa kapanırken gökte, işaret yıldızından biçimce ayrılan küçük bir yatay çizgi (tire) belirir. Notlar da işaretler gibi gökte kalır. |
| **Yoğuşma** (tek orkestra anı) | İşleme tamamlandı | Bulutlar 600 ms'de koyulaşır. Kart sayısı kadar damla (en fazla 24) farklı gecikmelerle ufuktan geçer. Zemine değen damla, kart levhasına dönüşür. Toplam en fazla 2,2 saniye; dokunulursa hemen atlanır. Oturum başına yalnızca bir kez oynar. |
| **Kart çevirme** | Dokunma | `rotateY` 0→180°, perspektif 1200, 380 ms yay. Arka yüz yarı yolda görünür olur. |
| **Kart derecelendirme** | Kaydırma | Sola Tekrar, aşağı Zor, sağa İyi, yukarı Kolay. Eşik 96 dp. Kart, el hızıyla atılır. |
| **Bulut akışı** | Ortam | Yalnızca Kayıt ekranında ve yalnızca ekran odaktayken, 90 saniyede ekranın 1/5'i kadar. |

**Azaltılmış hareket:** `AccessibilityInfo.isReduceMotionEnabled()` açıksa ufuk geçişi 150 ms'lik çapraz geçişe, yoğuşma basit bir belirmeye döner; bulutlar durur.

Yasak: her bölüme "aşağıdan kayarak belirme", her öğeye ayrı giriş animasyonu, iskelet (skeleton) parıltısı. Yüklenme durumu için ufuk çizgisinde ilerleyen ince bir ışık kullanılır.

### 7.7 Dokunsal geri bildirim (`expo-haptics`)

| Olay | Titreşim |
|---|---|
| Kaydı başlat / bitir | `ImpactFeedbackStyle.Medium` |
| İşaret koy | `ImpactFeedbackStyle.Rigid` |
| Kart çevir | `ImpactFeedbackStyle.Light` |
| Doğru cevap | `NotificationFeedbackType.Success` |
| Yanlış cevap | `ImpactFeedbackStyle.Heavy` |
| Hata | `NotificationFeedbackType.Error` |

Ayarlardan kapatılabilir.

### 7.8 İkonlar ve uygulama simgesi

- Kendi geometrik ikon setimiz (SVG, 1,75 dp çizgi). İkonlar eylemleri ve nesneleri gösterir: güneş (kayıt), yıldız (işaret), kısa yatay çizgi (not), dikdörtgen içinde ufuk çizgisi (tahtayı çek), damla (kart), üst üste katmanlar (oturum). Ana gezinmede ikon yoktur, yalnızca kelimeler vardır (§8). Ayarlar gibi yardımcı ekranlarda `lucide-react-native` kullanılabilir.
- **Uygulama simgesi:** Yatay olarak ikiye bölünmüş bir daire; üst yarı `sky.zenith`, alt yarı `night.base`, ufuk çizgisinin tam üstünde tek bir `dew` damlası. Adaptive icon için ön ve arka plan katmanları ayrı. `scripts/make-icons.mjs` SVG'den bütün boyutları üretir (`sharp` ile).
- **Açılış ekranı (splash):** Gök ve gece, ufuk ortada. Uygulama açılınca ufuk Kayıt ekranındaki yerine kayar; açılış ile ilk ekran tek bir hareket gibi bağlanır.

### 7.9 Metin yazımı

- Eylem adları akış boyunca aynı kalır: "Kaydı başlat" düğmesinin sonucu "Kayıt başladı" olur, "Kaydı bitir" düğmesinin sonucu "Kayıt bitti" olur.
- Düğmeler ne olacağını söyler: "Tahtayı çek", "İşaret koy", "Testi başlat", "Kartları çalış". "Gönder" ya da "Tamam" gibi belirsiz düğmeler kullanılmaz.
- İşleme aşamaları düz ve somuttur: "Ses yazıya dökülüyor (12/18 parça)", "Tanımlar ayıklanıyor", "Kartlar hazırlanıyor", "Kaynaklar kontrol ediliyor".
- **Hata mesajları** ne olduğunu ve ne yapılacağını söyler, özür dilemez. Örnek: "Sunucuya ulaşılamadı. Kayıt telefonda duruyor; bağlantı gelince kendiliğinden yüklenecek."
- **Boş durumlar** eyleme davet eder. Örnek: "Bu derste henüz kayıt yok. İlk dersi kaydet."
- Bütün metinler cümle düzeninde yazılır; büyük harfli etiket kullanılmaz.

### 7.10 Yasak listesi

Bu listedeki her öğe, tasarım incelemesinde (Faz 8) tek tek kontrol edilir.

- Mor-mavi degrade, neon siberpunk parıltısı, her yere yayılmış buzlu cam (glassmorphism).
- "AI" anlamında kullanılan pırıltı ikonları, arayüzde emoji.
- Inter, Roboto veya sistem fontunun varsayılan haliyle bırakılması.
- Aynı köşe yarıçaplı, aynı gri gölgeli, birbirinin kopyası kartlardan oluşan ızgaralar.
- Başlıkların üstünde büyük harfli, harf aralığı açılmış etiketler.
- "A · B · C" biçiminde orta noktayla birleştirilmiş meta satırları.
- Düğme metinlerine eklenen "→".
- Küçük veri etiketleri için monospace font.
- Başlıkta tek bir kelimeyi farklı renk veya italikle vurgulamak.
- İçerik gerçekten bir sıra değilse 01 / 02 / 03 numaralandırması.
- İskelet parıltısıyla yükleme, hazır (stock) illüstrasyon, anlamı olmayan 3B damlalar.
- Siyah yerine `#0B0B0B` / `#111` gibi tonlanmış siyahlar. Gece her zaman lacivert (`night.*`) tonundadır.

### 7.11 Erişilebilirlik

- Bütün dokunma hedefleri en az 48×48 dp.
- **Her hareketin bir düğme karşılığı vardır.** Kart kaydırmanın yerine dört derece düğmesi kullanılabilir; ufuk gezinmesi normal sekme düğmeleridir.
- TalkBack: Bütün ikon düğmelerinde `accessibilityLabel`. Kart çevirme durumu "Ön yüz" / "Arka yüz" olarak okunur.
- Sistem font ölçeklemesi (%200'e kadar) düzeni bozmaz. Uzun metin kart içinde kaydırılabilir.
- Renk tek başına bilgi taşımaz. Doğru ve yanlış cevaplar renge ek olarak bir ikon ve metinle de belirtilir.

### 7.12 Performans bütçesi

- Orta seviye bir Android telefonda 60 fps (gök shader'ı, ufuk geçişi ve kart çevirme sırasında).
- Gök, Skia ile çizilen bir doğrusal gradyan ve 2–3 bulut yolundan oluşur. Gürültü tabanlı bir shader yalnızca Faz 8'de, performans bütçesi izin verirse eklenir (en fazla 2 oktav, yarım çözünürlük). Ekran odakta değilken gök animasyonu durur.
- Soğuk açılış orta seviye bir telefonda 2,5 saniyenin altında. Hermes açık. Uzun listelerde `FlashList` (`@shopify/flash-list`).
- Düşük sınıf cihazlarda (§6.9) hedef: kart çevirme ve kaydırma 60 fps, gök ve bulutlar statik.
- Kayıt sırasında arayüz kapalıysa (ekran kilitli) hiçbir animasyon çalışmaz; yalnızca kayıt servisi çalışır.

---

## 8. Ekranlar

Ana gezinme üç hedefe sahiptir: **Kayıt**, **Çalış**, **Arşiv**. Alt kenarda (gece bölgesinde) üç düz kelime olarak görünür. Seçili kelime geniş kesite (wdth 130) çapraz geçişle geçer ve altında 2 dp'lik `dew` çizgisi belirir. Simge yoktur.

### 8.1 Eşleştirme (ilk açılış)

Gök tam ekran, ufuk ekranın çok altındadır. Başlık "Telefonu sunucuna bağla". Altında iki eylem bulunur: "QR kodu tara" (kamera açılır, `expo-camera` barkod tarama) ve "Adresi elle gir". Başarılı eşleştirmeden sonra ufuk yükselir ve Kayıt ekranına geçilir. Sonraki adımlar sırasıyla bildirim izni, pil kısıtlaması açıklaması ve kayıt izni hatırlatmasıdır; her biri tek ekranda tek cümleyle anlatılır.

### 8.2 Kayıt (boşta)

```
┌──────────────────────────────┐
│                         ⚙    │  gök (sky.zenith → sky.horizon)
│      ~~~          ~~~~       │  bulutlar (ağır akış)
│                              │
│             ( O )            │  güneş = Kaydı başlat
│          Kaydı başlat        │
│                              │
│   Veri Yapıları   ▾          │  ders seçici (Anybody, gök üstünde)
│ ──────────────────────────── │  ufuk (%68)
│   [Ders]  Toplantı           │  mod seçimi
│   Tahtayı çek     İçe aktar  │
│   Not yaz                    │
│                              │
│   Kayıt    Çalış    Arşiv    │  gezinme
└──────────────────────────────┘
```

- Güneşe dokunmak kaydı başlatır; güneş gök ortasına yükselir ve aktif kayıt ekranı (modal) açılır.
- Ders seçici önce ders programındaki o saatin dersini (S10), yoksa son kullanılan dersi seçer. "Yeni ders" seçeneği alt sayfada açılır.
- "Not yaz", yalnızca nottan oluşan bir oturum açar (akış F).

### 8.3 Aktif kayıt

```
┌──────────────────────────────┐
│     *       –    *           │  işaretler = yıldızlar, notlar = tireler
│                              │
│          ((( O )))           │  güneş + lamp halesi (sesle nefes alır)
│                              │
│           00:37:12           │  timer (Anybody 130, eşit genişlikli rakam)
│ (İşaret koy)(Tahta)(Not ekle)│  gök düğmeleri (yuvarlak)
│ ──────────────────────────── │  ufuk (%62)
│  ▭ Yığında son giren ilk...  │  canlı mod: taslak kartlar zemine düşer
│  ▭ Kuyruk FIFO çalışır...    │
│   Duraklat        Kaydı bitir│
└──────────────────────────────┘
```

- **Not ekle:** Zemin renginde bir alt sayfa açılır; tek bir çok satırlı metin alanı ve "Notu kaydet" düğmesi vardır. Notun zamanı alt sayfanın **açıldığı** andır (yazarken geçen süre zaman damgasını kaydırmaz). Kayıt hiç durmaz. Klavye açıkken bile güneş ve sayaç görünür kalır.
- "Kaydı bitir" yanlışlıkla basılmasın diye 600 ms basılı tutma ister (basılı tutarken ufuk çizgisinde bir ilerleme ışığı dolar). Erişilebilirlik modunda onay penceresi açılır.
- Canlı mod kapalıysa zeminde yalnızca segment ve yükleme durumu görünür: "4 parça yüklendi, 1 parça bekliyor".
- Ekran kilidi açılınca bu ekran doğrudan görünür. Bildirimdeki "Duraklat" ve "Bitir" eylemleri de çalışır.

### 8.4 İşleme

Gök bulutlu; aşamalar zeminde düz bir liste halinde ilerler (bu gerçekten bir sıra olduğu için tamamlananlar işaretlenir). Kartlar hazır olunca **yoğuşma** animasyonu oynar ve otomatik olarak Oturum ekranına geçilir. İşleme uzun sürecekse "Bitince haber ver" seçeneği yerel bildirim kurar.

### 8.5 Oturum

```
┌──────────────────────────────┐
│ ← Veri Yapıları              │  üst %22: oturumun saat göğü (ör. Şafak)
│   Yığın ve kuyruk            │  display
│   12 Aralık, 87 dk, 32 kart  │
│ ──────────────────────────── │  ufuk
│ Özet  Tanımlar  Kartlar  Te… │  yatay kayan sekmeler (… Test, Döküm, Sor)
│                              │
│ Bugün yığın (LIFO) ve kuyruk │  Literata body
│ (FIFO) yapıları, dizi ve     │
│ bağlı liste ile uygulamaları │
│ karşılaştırıldı. ...         │
│                              │
│ 1  Yığın tanımı       00:04 ▷│  bölümler (gerçek sıra)
│ 2  Dizi ile uygulama  00:21 ▷│  ▷ = Kaynağı dinle
│        [Testi başlat]        │
└──────────────────────────────┘
```

- **Özet:** TL;DR, bölümler (zaman damgası ve dinleme kontrolüyle), anahtar noktalar. Toplantı modunda Kararlar, Aksiyonlar ve Açık sorular bölümleri eklenir.
- **Tanımlar:** Terim (Anybody 600) ve tanım (Literata). Önem derecesi 3 olan tanımların solunda `lamp` renkli ince bir çizgi bulunur.
- **Kartlar:** Levha listesi. Uzun basınca Düzenle, Sil ve "Yeniden yaz: daha basit / daha zor". `needs_review` kartlarda "Kontrol et" notu.
- **Test:** Soru sayısı ve son deneme sonucu; "Testi başlat".
- **Döküm:** Zaman damgalı tam metin. Bir satıra dokunmak o andan itibaren sesi çalar. Tahta notları ve kullanıcının kendi notları ilgili yerde gömülü görünür; kullanıcı notları Literata italik ve solunda ince bir `dew` çizgisiyle ayrılır.
- **Sor (S11):** Altta tek bir soru alanı, üstte önceki sorular ve cevaplar. Cevaptaki her atıf dokunulabilir; dokununca o an çalar veya dökümde o satıra gidilir.
- **Kaynağı dinle (S2):** `source_ids` içindeki ilk segmentin başlangıcından 2 saniye önce başlar, 15 saniye çalar. Telefondaki segment dosyaları ve `offset_ms` değerleri kullanılır; internet gerekmez.

### 8.6 Çalış

```
┌──────────────────────────────┐
│  ─────────o───────────────   │  ince gök şeridi (%18); güneş = ilerleme
│ ──────────────────────────── │  ufuk
│                              │
│   ┌──────────────────────┐   │
│   │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│   │  kartın saat göğü şeridi
│   │                      │   │
│   │  Yığında hangi uçtan │   │  cardFront (Literata 24)
│   │  ekleme ve çıkarma   │   │
│   │      yapılır?        │   │
│   │                      │   │
│   │  Veri Yapıları       │   │  caption
│   └──────────────────────┘   │
│  Tekrar   Zor    İyi   Kolay │  derece düğmeleri
│  10 dk    1 g    3 g   8 g   │  FSRS önizleme aralıkları
│   Kayıt    Çalış    Arşiv    │
└──────────────────────────────┘
```

- Güneş, gök şeridinde soldan sağa ilerleyerek bugünkü tekrarın ne kadarının bittiğini gösterir.
- Derece düğmeleri yalnızca kart çevrildikten sonra etkinleşir.
- Bitiş ekranı: kaç kart çalışıldı, doğru oranı, yarın kaç kart var. Kutlama efekti yoktur; ufuk sakin biçimde yükselir.
- Boş durum: "Bugünlük tekrar yok. Yeni bir ders kaydet ya da bir testi çöz."

### 8.7 Ders sayfası ve Hafıza haritası

- **Hafıza haritası (Could):** Dersin her kartı zeminde bir nokta olarak çizilir. Noktanın opaklığı, kartın bugünkü hatırlanma olasılığıdır (FSRS retrievability). Soluk noktalar "buharlaşmak üzere" olan bilgilerdir. Bir bölgeye dokunmak o kartlarla kısa bir tekrar başlatır. Bu bir süs değil, gerçek veri görselleştirmesidir; çizim kuralları için `dataviz` ilkelerini uygula.
- Altında oturum listesi, "Karma test oluştur" (S5), "Derse sor" (S11, bütün ders kapsamında) ve "Ders saatleri" (S10: haftalık program, hatırlatma açık/kapalı) bulunur.

### 8.8 Mini test

- Bir ekranda bir soru: soru metni Literata 21, seçenekler zeminde köşeli levhalar.
- Cevap verilince doğru seçenek `dew` kenarlı ve onay ikonuyla, seçilen yanlış seçenek `lamp` kenarlı ve çarpı ikonuyla gösterilir. Altında açıklama ve "Kaynağı dinle" belirir.
- Sonuç ekranı: puan, soru bazında özet ve "Yanlışları karta çevir" (S4).

### 8.9 Arşiv

- Üstte arama alanı ve ders filtresi (yatay kaydırılan ders adları).
- Oturumlar **katmanlar** halinde listelenir: en yeni en üstte. Her katmanın kalınlığı oturum süresiyle orantılıdır, sol kenarında oturumun saat göğü rengi bulunur. Katmanda başlık, tarih ve kart sayısı ayrı satırlarda yazar.
- İşlenmekte olan veya hata almış oturumlar katmanın sağında durum metniyle görünür ("Yükleme bekliyor", "Tekrar dene").

### 8.10 Ayarlar

Düz bir liste: Sunucu (adres, bağlantı durumu, eşleştirmeyi kaldır), Diller (arayüz, kart dili modu), Ders programı, Tekrar geçmişi yedeği (son yedek zamanı, "Şimdi yedekle", "Geri yükle"), Kart yoğunluğu, Hedef hatırlama oranı, Günlük yeni kart sınırı, Hatırlatma saati, Toplantıda kart ve test üret, Canlı mod, Ses saklama süresi (telefonda), Azaltılmış hareket, Titreşim, Maliyet (bu ay), Dışa aktar (Anki TSV, Markdown), Hakkında.

### 8.11 Tasarım vitrini (`dev/showroom`)

Yalnızca geliştirme sürümünde açılır. Bütün renk token'larını, tip ölçeğini (Türkçe glif satırıyla), gök, ufuk, güneş ve levha bileşenlerini, ufuk geçişlerini ve yoğuşma animasyonunu tek ekranda gösterir. Faz 3'ün kabul kriteri bu ekrandır.

---

## 9. APK üretimi ve telefona kurulum

### 9.1 Ön koşullar

- Node.js 20 LTS veya üstü (`ts-fsrs` Node 20 ister).
- **Yerel derleme için:** JDK 17 ve Android SDK (Android Studio ile kurulur). `ANDROID_HOME` ortam değişkeni ayarlı olmalı.
- **Bulutta derleme için:** Ücretsiz bir Expo hesabı (`eas-cli`).

### 9.2 Yol A: EAS Build (en kolayı, indirme bağlantısı verir)

`apps/mobile/eas.json`:

```json
{
  "cli": { "appVersionSource": "local" },
  "build": {
    "development": { "developmentClient": true, "distribution": "internal", "android": { "buildType": "apk" } },
    "preview":     { "distribution": "internal", "android": { "buildType": "apk" } },
    "production":  { "android": { "buildType": "apk" } }
  }
}
```

```bash
npm i -g eas-cli
eas login
cd apps/mobile
eas build -p android --profile preview
```

Derleme bitince bir bağlantı ve QR kodu verilir. Telefonda bağlantıyı açıp APK'yı indir ve kur. EAS imzalama anahtarını kendisi oluşturup saklar.

### 9.3 Yol B: Yerel derleme (hesap gerekmez)

```bash
cd apps/mobile
npx expo prebuild -p android --clean

# imzalama anahtarı (bir kez; dosyayı ve şifreyi güvenli yerde yedekle)
keytool -genkeypair -v -storetype PKCS12 -keystore retain-release.keystore \
  -alias retain -keyalg RSA -keysize 2048 -validity 10000

cd android
./gradlew assembleRelease          # Windows: gradlew.bat assembleRelease
# çıktı: android/app/build/outputs/apk/release/app-release.apk
```

- `prebuild --clean` komutu `android/` klasörünü yeniden üretir. Bu yüzden imzalama ayarlarını elle değil, **yerel bir config plugin** (`plugins/withReleaseSigning.js`) ile ekle. Plugin, keystore yolunu ve şifreleri ortam değişkenlerinden (`RETAIN_KEYSTORE_PATH`, `RETAIN_KEYSTORE_PASSWORD`, `RETAIN_KEY_ALIAS`, `RETAIN_KEY_PASSWORD`) okusun.
- Varsayılan APK **evrenseldir** (bütün mimariler, §6.9); her Android telefona kurulabilir. Yalnızca 64 bit telefonlar (S24 dahil) için daha küçük bir APK istenirse ayrı bir profilde `reactNativeArchitectures=arm64-v8a` kullanılır (config plugin veya `expo-build-properties` ile).
- macOS veya Linux'ta `eas build -p android --profile preview --local` de kullanılabilir.

### 9.4 Telefona kurulum

1. APK'yı telefona indir (EAS bağlantısı) ya da kopyala (USB, Drive). Bilgisayar bağlıysa `adb install -r app-release.apk` de olur.
2. Dosyaya dokun. Android "Bilinmeyen uygulamaları yükle" iznini isterse, APK'yı açan uygulama için (Chrome, Dosyalar) izni ver.
3. Play Protect uyarı gösterirse "Yine de yükle"yi seç (kendi imzaladığın uygulama olduğu için).
4. İlk açılışta sunucu QR kodunu tara (§10.3).

### 9.5 Sürüm ve güncelleme

- Her yeni APK'da `app.config.ts` içindeki `version` (ör. `0.4.0`) ve `android.versionCode` (tam sayı, her seferinde +1) artırılır.
- **Aynı imzalama anahtarıyla** imzalanan yeni APK, eskisinin üzerine kurulur ve veriler korunur. Anahtar kaybolursa uygulamayı silip yeniden kurmak gerekir; tekrar geçmişi ancak sunucudaki yedekten (S12) geri gelir. `docs/USER_GUIDE.md` keystore yedeğini açıkça anlatır.

---

## 10. Sunucuyu çalıştırma ve telefondan erişim

### 10.1 Yerelde çalıştırma

```bash
cd infra
cp .env.example .env        # anahtarları doldur
docker compose up -d --build
docker compose exec api alembic upgrade head
docker compose exec api python -m app.cli pair --name "Telefonum"
```

`docker-compose.yml` servisleri: `db` (postgres, kalıcı volume), `api` (uvicorn, port 8000), `worker` (`python -m app.worker`), isteğe bağlı `caddy`. `api` ve `worker` aynı imajı kullanır; imajda ffmpeg kuruludur.

### 10.2 Telefonun sunucuya ulaşması

Telefon kampüste, sunucu evdeki bilgisayarda olabilir. Android 9 ve sonrası şifresiz HTTP trafiğini varsayılan olarak engeller; bu yüzden **HTTPS** gerekir. Üç seçenek var (en kolaydan zora). Faz 9'da yalnızca kullanıcının seçtiği yol uçtan uca test edilir; diğerleri rehberde kısa notlar olarak kalır.

| Seçenek | Nasıl | Artısı |
|---|---|---|
| **Tailscale** (önerilen) | Bilgisayara ve telefona Tailscale kur, aynı hesaba bağla. Bilgisayarda `tailscale serve` ile 8000 portunu HTTPS olarak yayınla (güncel sözdizimi için `tailscale serve --help`). Adres `https://<makine>.<tailnet>.ts.net` biçiminde olur. | Ücretsiz, internete açık değil, geçerli sertifika. |
| **Cloudflare Tunnel** | `cloudflared tunnel` ile kendi alan adına HTTPS tünel. | Herkese açık bir adres; Tailscale uygulaması gerekmez. |
| **VPS + Caddy** | Küçük bir sunucuda `docker compose up`. `Caddyfile`: `retain.alanadin.com { reverse_proxy api:8000 }` (Let's Encrypt otomatik). | Bilgisayarın açık kalması gerekmez. |

Geliştirme sırasında aynı Wi-Fi'da `http://192.168.x.x:8000` kullanmak için şifresiz HTTP **yalnızca `development` profilinde** açılır (`expo-build-properties` ile `usesCleartextTraffic`). Sürüm APK'sında asla açılmaz.

### 10.3 Eşleştirme

`pair` komutu `PUBLIC_BASE_URL` değerini ve yeni token'ı içeren bir QR kodu basar. Telefonda Eşleştirme ekranından taranır. Sonrasında `GET /v1/me` çağrısı başarılı olmalıdır.

### 10.4 Yedek

`python -m app.cli backup` komutu `pg_dump` çıktısını ve depolama dizinini tarih damgalı bir arşive yazar. Belgede haftalık zamanlama için hem cron (Linux/macOS) hem Görev Zamanlayıcı (Windows) örneği bulunur.

---

## 11. Ortam değişkenleri

`infra/.env.example`:

```dotenv
# Genel
APP_ENV=development                 # development | production
LOG_LEVEL=INFO
PUBLIC_BASE_URL=https://retain.example.ts.net

# Veritabanı ve depolama
DATABASE_URL=postgresql+psycopg://retain:retain@db:5432/retain
STORAGE_DIR=/data/storage
AUDIO_RETENTION_DAYS=7              # 0 = işlem bitince sunucudaki sesi sil

# Dil modeli
LLM_PROVIDER=gemini                 # gemini | anthropic | fake (ADR-003)
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
LLM_MODEL_SMART=gemini-4-hydrogen   # anthropic için: claude-sonnet-5-5
LLM_MODEL_FAST=gemini-4-hydrogen    # anthropic için: claude-haiku-5-5
LLM_MODEL_VISION=gemini-4-hydrogen  # anthropic için: claude-sonnet-5-5
LLM_LONG_CONTEXT_TOKENS=150000      # aşılırsa uyarıyla işlenir (§5.12)

# Yazıya dökme
STT_PROVIDER=groq                   # groq | gemini | fake (testler); ADR-002
GROQ_API_KEY=
GROQ_STT_MODEL=whisper-large-v3     # daha ucuz/hızlı: whisper-large-v3-turbo (ADR-002)

# Sınırlar ve maliyet
MAX_SESSION_MINUTES=240
MONTHLY_BUDGET_USD=10                # 0: sınır yok
# PRICING_FILE=                      # varsayılan services/api/pricing.toml (Docker'da /app/pricing.toml)
WORKER_CONCURRENCY=2
MAX_SEGMENT_MB=50
MAX_IMPORT_MB=500
MAX_IMAGE_MB=15
MAX_NOTE_CHARS=10000
```

Mobil tarafta gizli değer yoktur. İsteğe bağlı olarak `EXPO_PUBLIC_DEFAULT_SERVER_URL` eşleştirme ekranında elle giriş alanını önceden doldurur.

### 11.1 API anahtarlarını alma

**Önemli:** Claude Pro, Gemini Advanced / Google AI Pro gibi **tüketici abonelikleri API erişimi içermez.** Uygulamanın sunucusu, abonelikten ayrı olan geliştirici API'lerini kullanır. (Claude'un Max, Ultra ve Team planları her ay belirli bir API kredisi içerir; bu krediler aşağıdaki Anthropic konsolundan alınır.)

| Anahtar | Nereden | Ücret | Not |
|---|---|---|---|
| `GROQ_API_KEY` (zorunlu) | console.groq.com → giriş → API Keys → Create API Key | Ücretsiz katman var (kart gerekmez; dakikalık/günlük sınırlarla). Ücretli: `whisper-large-v3` saatte ~0,11 $, `turbo` ~0,04 $. | Ücretsiz katmanda dosya sınırı 25 MB; 5 dakikalık segmentler (~2 MB) buna rahatça sığar. |
| `GEMINI_API_KEY` (`gemini` için) | aistudio.google.com → Get API key → Create API key (Google hesabıyla) | Ücretsiz katman var, süresi dolmaz; sınırlar proje başınadır ve AI Studio'da görünür. | Gemini aboneliğin bu anahtara ek kota vermez. Ücretsiz katmanda içerik ürün geliştirmede kullanılabilir; şartları oku. |
| `ANTHROPIC_API_KEY` (`anthropic` için) | platform.claude.com → Billing'den kredi yükle (en az 5 $) → API Keys → Create Key | Ücretsiz katman yok. Tahmini maliyet §5.1. | `MONTHLY_BUDGET_USD` ile aylık üst sınır koy; konsolda da harcama sınırı tanımlanabilir. |

Anahtarlar yalnızca sunucudaki `infra/.env` dosyasına yazılır; hiçbir zaman APK'ya, repoya veya sohbet/ekran görüntüsüne girmez. Sızdığından şüphelenirsen ilgili konsoldan iptal edip yenisini oluştur.

---

## 12. Test ve kalite kapıları

### 12.1 Backend

- `pytest` ve `httpx.AsyncClient`. Testlerde **sahte sağlayıcılar** (`FakeSTT`, `FakeLLM`) `tests/fixtures/` altındaki kayıtlı yanıtları döndürür; normal test koşusunda ağa çıkılmaz.
- Uçtan uca hat testi: sahte sağlayıcılarla `pair → session → segment yükle → finalize → ready` akışı ve bütün çıktıların şemaya uygunluğu. Aynı test içe aktarılan tek dosya, yalnızca fotoğraf ve yalnızca not oturumları için de koşar.
- İdempotentlik testleri: aynı segmentin iki kez yüklenmesi, aynı işin iki kez çalışması.
- Kuyruk testleri: çökmüş işin geri alınması, tekrar deneme ve geri çekilme.
- `@pytest.mark.live` testleri gerçek sağlayıcılarla `samples/` klasöründeki örnek kayıtlarla çalışır (bkz. `samples/README.md`); yalnızca elle tetiklenir. Bu kayıtlar telif hakkı sahibine aittir, repoya girmez.
- `scripts/eval_cards.py`: kaynağa bağlılık oranı, tekrar oranı, kart uzunluğu dağılımı, Bloom dağılımı ve işaret karşılama oranını raporlar.

### 12.2 Mobil

- Jest: rotasyon karar fonksiyonu (sahte saat ve sahte seviye dizileriyle), yükleme durum makinesi, senkron birleştirme, FSRS adaptörü, saat göğü seçimi, Türkçe büyük/küçük harf yardımcıları.
- React Native Testing Library: kritik bileşenlerin erişilebilirlik etiketleri.
- Maestro E2E (Android emülatöründe): elle adres girerek eşleştirme, içe aktarılan kısa bir ses dosyasıyla oturum oluşturma, kart çalışma, test çözme.
- **Fiziksel cihaz kontrol listesi** (`docs/DEVICE_TESTS.md`, birincil cihaz Samsung Galaxy S24; tam matris §6.9): ekran kapalıyken 30, 60 ve 90 dakikalık kayıt; kayıt sırasında uçak modu açıp kapama; kayıt sırasında uygulamayı son uygulamalardan kaydırarak kapatma; telefon araması; pil tasarruf modu; kayıt sırasında not yazarken segment rotasyonu.

### 12.3 Her faz sonunda geçmesi gerekenler

```bash
# backend
uv run ruff check . && uv run ruff format --check . && uv run pyright && uv run pytest
# mobil
npx tsc --noEmit && npx eslint . && npx jest && npx expo-doctor
# sözleşme
./scripts/gen-api-types.sh && git diff --exit-code apps/mobile/src/api/schema.d.ts
```

---

## 13. Yol haritası

Fazlar, görevler, kabul kriterleri ve karar noktaları **[Milestones.md](Milestones.md)** dosyasındadır; tekrar etmemek için burada yalnızca özet bulunur.

| Faz | Ad | Bitince kullanıcı ne görür |
|---|---|---|
| 0 | Keşif ve risk avı | Telefonunda kurulu ilk APK; 30 dakikalık ekran kapalı kayıt sonucu; Türkçe örnek kaydın dökümü ve ilk kartlar (ADR-001, ADR-002). |
| 1 | Backend çekirdeği | `docker compose up` ile ayağa kalkan sunucu; sahte hatla `ready` olan oturum. |
| 2 | AI hattı | Gerçek ses veya nottan şemaya uygun, kaynağa bağlı özet, kart ve test. |
| 3 | Tasarım sistemi ve mobil temel | Vitrin ekranı, ufuk geçişi, QR ile eşleştirme. |
| 4 | Yürüyen iskelet | İçe aktarılan gerçek bir ders kaydının özeti ve kartları telefonda. |
| 5 | Yakalama | Ekran kapalı kayıt, işaret, tahta, not, toplantı modu, arşiv, ders programı. |
| 6 | Çalışma ve test | FSRS ile çalışma, mini test, yanlışlardan kart, hatırlatma. |
| 7 | Zenginleştirme | Kaynağı dinle, kart düzenleme, canlı mod, Derse sor, karma sınav, arama, dışa aktarma. |
| 8 | Cila, erişilebilirlik, performans | Yoğuşma anı, TalkBack, 60 fps, tasarım incelemesi. |
| 9 | Sürüm ve dağıtım | İmzalı APK, HTTPS sunucu, tekrar geçmişi yedeği, `USER_GUIDE.md`. |

---

## 14. Riskler ve önlemler

| Risk | Etki | Önlem |
|---|---|---|
| Arka planda kayıt veya rotasyon bazı Android sürümlerinde ya da üreticilerde kesiliyor | Uygulama işe yaramaz | Faz 0'da gerçek cihazda test; Plan B (yerel modül, `setNextOutputFile`); pil kısıtlaması rehberi; kayıt bildirimi sürekli görünür. |
| Türkçe teknik terimlerde yazıya dökme hatası | Yanlış kartlar | `whisper-large-v3` varsayılanı, ders sözlüğü ipucu, düşük güvenli segment işareti, kaynağa bağlılık doğrulaması. |
| Modelin uydurma bilgi üretmesi | Yanlış öğrenme | Kaynak kimliği zorunlu, `verify` aşaması, "Kontrol et" işareti, kaynağı dinle. |
| Maliyetin kontrolsüz artması | Sürpriz fatura | Bütçe koruması, hızlı model ile ara adımlar, prompt önbelleği, maliyet ekranı. |
| Kampüs Wi-Fi'ının zayıf olması | Gecikme | 5 dakikalık segmentler, kalıcı kuyruk, mobil veri seçeneği. |
| Bir üreticinin pil yönetiminin kaydı öldürmesi (S24 dışındaki telefonlar) | Kayıt kesilir | Üreticiye özel onboarding adımı (§6.9), kayıt bildiriminin sürekli görünmesi, kesinti olursa kullanıcıya boşluğun gösterilmesi, Plan B. |
| Ücretsiz API katmanlarının sınırları (`gemini`, Groq) | İşleme gecikir | Kuyruk `retry-after`'a uyar, kullanıcıya “Sıra bekliyor” gösterilir; gerekirse ücretli katmana veya `anthropic`'e geçiş tek bir ortam değişkeniyle. |
| İmzalama anahtarının kaybolması | Güncelleme yapılamaz | Rehberde yedekleme adımı; EAS kullanılıyorsa anahtar EAS'te. |
| Değişken font eksenlerinin React Native'de desteklenmemesi | Tipografi fikri zayıflar | Statik kesitler ve Skia ile animasyon, yedek font planı (§7.4). |
| Kişisel veri ve izin | Hukuki ve etik sorun | Onboarding hatırlatması, sunucuda ses saklama süresi, paylaşım yok. |
| İçe aktarılan uzun dosyaların yükleme sınırını aşması | İçe aktarma çalışmaz | Ayrı `/import` uç noktası ve `MAX_IMPORT_MB`; bölme sunucuda ffmpeg ile (§4.5). |
| Kullanıcının değeri çok geç görmesi | Motivasyon kaybı, yanlış yöne giden emek | Faz 4 "yürüyen iskelet": kayıt motoru bitmeden içe aktarılan gerçek bir dersle uçtan uca akış. |

---

## 15. Kullanıcıdan istenecekler

Ajan, ilgili faza gelince kullanıcıdan bunları istemelidir:

1. **API anahtarları** (Faz 0): Groq (`GROQ_API_KEY`, zorunlu) ve dil modeli için `GEMINI_API_KEY` (ücretsiz) ve/veya `ANTHROPIC_API_KEY` (kredi gerekir). Nasıl alınacağı §11.1'de.
2. **Örnek ses kaydı** (Faz 0): *Temin edildi:* Necati Çelik, "Temel Fizik 1 (Ders 1): Boyut Analizi" (54 dk) `samples/` altında; 4 dakikalık kesit ve telefon biçiminde (mono, 48 kbps) tam kopya hazır. Faz 5'te kullanıcının kendi telefonuyla aldığı gerçek bir kayıt ayrıca istenir (gerçek sınıf gürültüsü ve uzaklık için).
3. **Fiziksel cihaz testleri** (Faz 0, 5, 8): APK'yı kurmak, ekran kapalı uzun kayıt yapmak ve sonucu bildirmek. Telefon modeli ve Android sürümü.
4. **Sunucu yeri** (Faz 9; tercihen Faz 4'ten önce): Evdeki bilgisayar mı (Tailscale), yoksa VPS mi.
5. **Derleme yolu** (Faz 0): EAS hesabı açmak mı, yoksa yerel Android SDK kurmak mı. Bilgisayarın işletim sistemi.
6. **Android paket adı** (Faz 0): *Karar verildi:* görünen ad **Retain**, paket adı **`com.retain.app`** (§6.9). Telefon: **Samsung Galaxy S24, Android 14, One UI 6.1**; hedef bütün Android telefonlar.
7. **Ders programı** (Faz 5): Bu dönemin ders adları ve saatleri (isteğe bağlı).

---

## 16. Sonrası için fikirler

Plandan bilinçli olarak çıkarılanlar (gerekirse geri gelir):
- OpenAI ve yerel `faster-whisper` yazıya dökme sağlayıcıları (arayüz hazır).
- Çok uzun kayıtlar için map-reduce özetleme (§5.12).
- Gürültü tabanlı gök shader'ı ve sürekli font genişliği animasyonu (§7.4, §7.12).
- Cloudflare Tunnel ve VPS + Caddy yollarının uçtan uca test edilmesi (§10.2).

Yeni fikirler:
- Konuşmacı ayrımı (toplantılar için diarization).
- Ders slaytlarını (PDF) içe aktarıp transkriptle birleştirmek.
- Açık uçlu sorular ve modelle puanlama.
- Bir dersin bütün oturumlarından otomatik "dönem sonu özeti".
- İkinci cihaz (tekrar geçmişi yedeği S12 bunun ilk adımı).
- iOS sürümü (kod tabanı zaten Expo).
- Wear OS saatinden "İşaret koy".
- Ana ekran widget'ı ve Hızlı Ayarlar kutucuğu: tek dokunuşla kaydı başlat.
- Yalnızca nottan oluşan oturumlarda sesli not (konuşarak not alma, aynı hatla yazıya dökülür).
