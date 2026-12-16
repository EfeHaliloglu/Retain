# İlerleme günlüğü

En yeni kayıt en üstte. Her faz sonunda: ne yapıldı, ne test edildi, açık kalanlar.

> **Kaldığımız yer (2026-12-13 akşamı).** Faz 2, 3 ve 4'ün işleri bitti; hiçbiri etiketlenmedi.
> Son push `81adbd6`; sonrası (`273e745` … `c610dd9`) yerelde.
> - **Faz 3:** S24'te QR ile eşleştirme geçti (QR dosyası silindi). Ufuk geçişinde 60 fps ölçümü bekliyor.
> - **Faz 4:** S24'te senkron ve okuma geçti (gerçek sağlayıcılarla işlenmiş ders: özet, 27 kart, döküm).
>   Telefondan yeni bir kaydı içe aktarıp gerçek sağlayıcılarla işletmek AI kredisi/kotası bekliyor.
> - **Faz 5:** kayıtsız kısımlar başladı (tahta fotoğrafı, yalnızca not, dökümde notlar, toplantı modu;
>   emülatörde Maestro ile geçti). Kayıt motoru (5.1) ADR-001'i, o da S24'teki 30 dk'lık ekran
>   kapalı kayıt testini (0.10) bekliyor. Asıl sunucu 0002 migration'ıyla güncellendi.
> - **S24 için yeni APK gerekli:** Faz 5 iki yerel modül ekledi (`expo-image-picker`,
>   `expo-image-manipulator`); eski APK'da "Not yaz" çalışır ama fotoğraf ekleme çalışmaz.
> - **Faz 2:** AI kredisi/kotası bekliyor (`scripts/eval_cards.py --strict`, canlı test); ölçümden
>   sonra `live-test-v2` cihazı iptal edilecek.
> - Sıra: S24 denemeleri → `faz-3` ve `faz-4` etiketleri + push → Faz 2 ölçümü → Faz 5.
> - Uçtan uca test: `apps/mobile/scripts/e2e.sh` (ayrı sahte sağlayıcılı sunucu; asıl veritabanına
>   asla sahte worker bağlanmaz).

## Faz 9: Sürüm ve dağıtım (kod işleri bitti, sunucu yeri & rehber testi açık)

### 2026-12-16

- **9.1 İmzalama:** `apps/mobile/plugins/withReleaseSigning.js` config plugin'i eklendi
  (`RETAIN_KEYSTORE_*` ortam değişkenleri varsa `android/app/build.gradle`'a `release` imzalama
  ekler; yoksa dokunmaz). `app.config.ts`'te varsayılan sürüm evrensel APK, `RETAIN_ARCH=arm64`
  ile yalnızca `arm64-v8a` profili.
- **9.2 Sürüm ve CHANGELOG:** `CHANGELOG.md` oluşturuldu (`0.1.0`, `versionCode: 1`).
- **9.3 Tekrar geçmişi yedeği (S12):** sunucuda `GET/PUT /v1/backup/review-state`
  (`services/api/app/api/v1/backup.py`, atomik `STORAGE_DIR/backups/review-state.json`, max 20 MB),
  OpenAPI sözleşmesi (`schema.d.ts`) güncellendi. Telefonda `features/backup/review-state.ts`
  (`schema_version` denetimi, atomik geri yükleme, 24 saatte bir `background.ts` otomatik yedeği) ve
  Ayarlar → Tekrar geçmişi yedeği ("Şimdi yedekle" / "Yedekten geri yükle").
- **9.4 Sunucu yedeği ve temizlik:** `python -m app.cli backup` (`pg_dump` + `storage.tar.gz`) ve
  `python -m app.cli cleanup` (`AUDIO_RETENTION_DAYS`, `--dry-run`, yalnızca eski ses dosyalarını
  siler, tahta fotoğrafları ve yedekler kalır).
- **9.5 Kalıcı sunucu kurulumu (ADR-005, canlı):** Oracle Cloud `eu-frankfurt-1` bölgesinde
  Always Free `VM.Standard.E2.1.Micro` (Ubuntu 24.04, 1 GB RAM + 2 GB swap) oluşturuldu; VCN +
  host `iptables` 80/443 açıldı, Docker 29.10.2 kuruldu, `/opt/Retain` klonlandı, otomatik gece
  `cli backup` (03:30) ve `cli cleanup` (04:00) cron'u eklendi. Adres: `https://92-5-3-200.sslip.io`
  (Caddy otomatik Let's Encrypt HTTPS). SSH anahtarı yerelde `%USERPROFILE%\.ssh\retain-oci.key`.
  EAS `preview` APK (`arm64-v8a`) bulutta derleniyor (`7c942eb`).
- **9.6 Kullanım kılavuzu:** `docs/USER_GUIDE.md` baştan sona Türkçe tamamlandı (ücretsiz VPS,
  DuckDNS, API anahtarları, eşleştirme, EAS/yerel imzalama + keystore yedeği, S24 kurulum & pil
  ayarı, güncelleme, günlük yedek ve geri yükleme).
- **Doğrulama:** backend pytest 115/115 + ruff temiz; mobil jest 43/43 suite (204/204 test),
  `tsc --noEmit` ve `expo lint` 0 hata / 0 uyarı.
- **Açık (canlı kurulum & cihaz testleri):** kullanıcının `USER_GUIDE.md` ile VPS + APK kurulumunu
  denemesi (9.7) ve fiziksel S24 cihaz testleri (Faz 0.10 / ADR-001 → 5.1 kayıt motoru + 7.3 Canlı
  mod, Faz 8 cihaz ölçümleri).

## Faz 8: Cila, erişilebilirlik, performans (sürüyor)

### 2026-12-16

- **8.6 Uygulama simgesi ve açılış ekranı:** `apps/mobile/scripts/make-icons.mjs` (`sharp`) eklendi;
  README §7.8'e göre gök/gece bölünmüş daire + `dew` damlası SVG'sinden `icon.png`, Android adaptive
  katmanları (`background`, `foreground`, `monochrome`), `splash-icon.png` ve `favicon.png` üretildi.
  `app.config.ts` güncellendi.
- **8.8 Tasarım incelemesi:** `docs/design-review.md` yazıldı; README §7.10 yasak listesinin 12
  maddesi, 23 WCAG AA kontrast çifti (`npm run check:contrast`) ve gök shader kararı (gradyan kalır)
  doğrulandı. Cihaz ekran görüntüleri ve 8.4/8.4b/8.5 cihaz ölçümleri emülatör/S24 bekliyor.
- **8.1 Yoğuşma (kod bitti):** `design/condensation.ts` (deterministik damla planı, en fazla 24 damla,
  toplam ≤ 2 200 ms), `design/components/condensation.tsx` (600 ms bulut koyulaşması, `dew` damlaları
  ufuktan düşüp levhaya dönüşür, dokununca hemen atlanır, azaltılmış harekette 150 ms basit belirme),
  `features/session/condensation-seen.ts` (`sync_meta`'da `condensed:<id>` ile oturum başına tek
  sefer). `SessionScreen`'de `Processing → ready` geçişine bağlandı. jest 4 yeni test.
- **8.2 Dokunsal geri bildirim & azaltılmış hareket:** `export-actions.tsx` ve `ask/index.tsx` hata
  yollarına `haptic('error')` eklendi; bütün animasyonlar `useReducedMotion()` ile uyumlu.
- **8.3 TalkBack & uzun kart kaydırma:** `FlipCard` artık kart yüzünü `"Ön yüz"` / `"Arka yüz"` olarak
  `accessibilityLiveRegion="polite"` ile okur; uzun kart metni `ScrollView` içinde kaydırılabilir
  (%200 font ölçeğine hazırlık).
- **8.7 Metin incelemesi:** `i18n/i18n.test.ts`'e README §7.9 ve §7.10 otomatik denetimi eklendi
  (emoji, özür, belirsiz "Tamam"/"Gönder" düğmeleri, orta nokta, düğmede ok — tüm `tr` ve `en`
  metinleri 0 ihlal).
- **Doğrulama:** jest 42/42 suite (201/201 test), `tsc --noEmit` ve `expo lint` 0 hata / 0 uyarı.

## Faz 7: Zenginleştirme (sürüyor)

### 2026-12-16

- **7.10 LaTeX gösterimi (kod bitti):** `react-native-webview` (yeni yerel modül; yeni APK gerekir) ve
  yerel `katex` paketi eklendi. `features/math/latex.ts` (`hasLatex`, `splitMath`, `renderLatexHtml`):
  CDN'siz, `katex.renderToString(..., { output: 'mathml' })` ile yerel MathML çıktısı, para tutarları
  (`$100`) formül sanılmaz, düz metin HTML kaçışlanır. `design/components/math-text.tsx`: yalnızca
  formül varsa (ya da `displayOnly`) WebView yükler, düz metinde yerel `Body`/`CardFront`/`Question`
  döner. Oturum Özet Formüller, Oturum Kartlar, Çalış kart yüzleri ve Mini test soru/açıklamasına
  bağlandı. jest 6 yeni test (toplam 196/196), tsc ve eslint temiz.
- **7.1 Kaynağı dinle (S2, kod bitti):** `features/audio` (`clip.ts`, `source.ts`, `player.ts`) ve
  `screens/shared/listen-button.tsx`. İlk kaynak döküm parçasının (`sNNN`, tahta/not atlanır) 2 sn
  öncesinden başlayıp 15 sn çalar; telefondaki `recordings` parçaları ve `offset_ms` kullanılır
  (içe aktarılan tek dosya ve çok parçalı kayıt), internetsiz. Tekil `expo-audio` çaları (yeni kesit
  öncekini durdurur, süre dolunca ya da bitince serbest kalır). Çalış kart arka yüzü, Mini test
  açıklaması, Oturum (Özet bölümleri, Kartlar, Döküm satırına dokununca çalma) ve Derse sor
  atıflarına bağlandı. Yeni yerel modül yok; `icons.tsx`'e `play`/`stop` eklendi. jest 14 yeni test.
- **7.12 Hafıza haritası (Could, kod bitti):** `features/study/memory-map.ts` ve
  `screens/course/memory-map.tsx` (Skia `Canvas`/`Circle`, yeni yerel modül yok). Dersin kartları
  kronolojik ızgarada nokta; opaklık FSRS `retrievability`, `R < 0.7` solanlar (`lamp`), yeni
  kartlar boş halka. Bir bölgeye dokunmak çevredeki en zayıf kartlarla (en çok 10) `/study?cards=`
  üzerinden vadeden bağımsız kısa tekrar başlatır; TalkBack için "Solanları çalış" düğmesi var.
  jest 7 yeni test (toplam 190/190), tsc ve eslint temiz (0 uyarı).
- **7.9 Dışa aktarma (kod bitti, `1878afa`):** `features/export`: Anki TSV (Anki 2.1.55+ dosya
  başlıkları: `#guid` kart kimliği, yeniden aktarınca kopya yerine güncelleme; yerleşik not türleri
  "Basic", "Basic (and reversed card)", "Cloze"; deste `Retain::<ders>`, etiket `retain <oturum>`;
  alanlar HTML, satır sonu `<br>`, tırnaklı alan CSV kuralıyla) ve Markdown (ders → oturum: TL;DR,
  bölümler, ana noktalar, toplantı çıktıları, tanımlar, formüller, kartlar). Yalnızca `active` ve
  `needs_review` kartlar; içeriksiz oturum yok. Dosya önbelleğe `.txt`/`.md` yazılır, paylaşım menüsü
  açılır. Ayarlar → Dışa aktar (bütün dersler) ve ders sayfasının sonunda (o ders). jest 8 yeni test.
  **Açık:** emülatörde paylaşım denemesi ve dosyanın gerçek Anki'ye aktarılması (kabul kriteri).
- **7.6 Çift dilli kartlar ve 7.7 Ders sözlüğü (kod bitti, `fb28d87`, alt ajan; birleştirme `f932f59`):**
  - 7.6: migration yok (`sessions.card_lang_mode` 0001'den beri var). Ayar artık test üretimine de
    gidiyor; `cards.v2.md`, `quiz.v2.md` (çift dilde terim kaynak dilde, gerisi Türkçe). Telefonda
    Ayarlar → Diller (Kaynak dil / Türkçe / Çift dilli), `study_outputs` ile aynı yoldan oturuma
    yazılıp yüklemede gönderiliyor (önceden hep `same` gidiyordu).
  - 7.7: `common.py` `course_glossary()`: dersin sözlüğü + dersin diğer oturumlarının kavramları
    (önem, sonra yenilik sırası; büyük/küçük harf yok sayılarak tekil; en çok 1 000). Özet, kart ve
    test görev bloğuna gider (önbellekli döküm bloğuna değil); `consolidate.v2.md`: sözlük yalnızca
    yazım ve bağlam için, kaynak değil. Groq hiç almaz (ADR-002); Gemini `custom_vocabulary`.
    Düzeltilen hata: sözlük yalnızca `ctx.stt.name == "gemini"` iken gidiyordu, varsayılan
    Groq→Gemini yedeğinde Gemini'ye hiç gitmiyordu. `tests/test_glossary.py` (11 test).
  - Sapmalar: sözlük "önceki" değil dersin bütün diğer oturumlarından; öğrenilen terimler
    `courses.glossary`'ye yazılmıyor (telefondan gelenle çakışmasın); arayüz dili ayarı eklenmedi;
    "Yeniden yaz" kart dilini kullanmıyor; v2 istemleri gerçek modelle ölçülmedi.
- **7.8 Tam metin arama (bitti, `4eac119`, ADR-004):** FTS5 (`search_fts`, migration 0005; Drizzle
  şemasında değil). Metin `foldTr` ile katlanıp dizinlenir (unicode61 Türkçe i'leri yanlış katlıyor),
  asıl yazım ayrı sütunda; kelimeler önek, hepsi geçmeli, `bm25`. Dizin tetikleyiciyle değil: arama
  öncesi `refreshIndex` oturum içerik imzası değişen oturumları yeniden yazar. Arşivde arama artık
  kartlar, tanımlar, döküm, başlık ve özette; eşleşmeler (Kart / Tanım / Döküm mm:ss / Oturum) arama
  kutusunun altında, döküm eşleşmesi dökümü o anda açar, kart eşleşmesi kart düzenlemeyi.
  Kök bulma yok ("ışığın" ≠ "ışık"). jest 6 yeni test.
- **7.11 Maliyet ekranı (kod bitti, `00778a3`, alt ajan; birleştirme `ea32113`):** mevcut `GET /v1/usage`
  genişletildi (yalnızca ekleme): `by_session` (en pahalı önce), `by_stage` (iş türü; kuyruk dışı
  çağrılar `direct`), `unattributed_usd`. Telefonda `/usage` ekranı (bu ay, bütçe/kalan, oturum ve aşama
  listesi), Ayarlar'da "Maliyet (bu ay)" satırı. Bütçe aşımı önceden uygulamada hiç görünmüyordu:
  arşivin üstünde ve bütçe bekleyen oturumun işleniyor görünümünde uyarı (dokununca `/usage`).
  Notlar: ay sunucunun UTC ayı; arşiv uyarısı 5 dk'da bir ya da ekran yeniden açılınca yenilenir.
- **Doğrulama (birleşik):** jest 169/169, tsc ve lint temiz; pytest 111 geçti, ruff temiz.
- **Asıl sunucu (8000)** 7.6/7.7/7.11 değişiklikleriyle yeniden derlendi (migration yok), sağlıklı.
- **Telefon migration'ı 0005** (arama dizini) yeni APK gerektirmez; JS ile gelir.
- **Emülatör:** bu oturumda `retain37` açılmadı (önce 10 dk `offline`, soğuk açılışta sessizce kapandı,
  sonra iki kez GPU başlatmasında, AMD Vulkan, 130 MB bellekte takıldı; `-gpu swiftshader_indirect` de uygulanmadı). `ask-and-exam` e2e, dışa aktarma, arama ve maliyet ekranının emülatörde denenmesi bu yüzden yapılmadı.

### 2026-12-14

- **7.2 Kart düzenleme (bitti, `132408c`):** sunucuda `PATCH/DELETE /v1/cards/{id}` (`base_version`,
  409'da gövdede `current`), `POST /v1/cards/{id}/rewrite` (kaydetmeyen öneri, `rewrite.v1`, hızlı
  model, bütçe denetimi). Telefonda `outbox` (kart başına tek satır `card:<id>`), senkrondan önce
  gönderim, 409'da "Benimkini tut / Sunucudakini al". `/card/[id]` ekranı; oturumda karta basılı tut.
  e2e `edit-card` geçti (yeniden yazma, uçak modunda düzenleme, silme). Tam e2e 6/6 geçti.
- **7.4 Derse sor (kod bitti, e2e yarım):** sunucuda `POST /v1/ask` (`ask.v1`, oturum: tam blok; ders:
  özet + kavram + rapidfuzz pencereleri, kimlikler `2:s014`), bağlamda olmayan atıf silinir, atıfsız
  cevap "Bu kayıtlarda geçmiyor." olur. pytest 98 geçti. Telefonda `/ask?session=|course=`,
  `ask_history`, atıf düğmesi `/session/[id]?at=ms` ile dökümü o satırda açar. Emülatörde oturuma
  soru ve cevap çalıştı (ekran görüntüsü). **Kalan:** `.maestro/ask-and-exam.yaml`'da beklenen atıf
  `00:14` → `00:22`, satır "SI birim…" → "Bir kilogram, platin iridyum.*" olarak düzeltilip akış
  baştan koşulmalı (karma sınav ve ders kapsamı adımları henüz koşmadı).
- **7.5 Karma sınav (kod bitti, e2e bekliyor):** karar: sunucuda yapay zekâyla yeni soru üretilmiyor;
  telefonda seçili oturumların doğrulanmış sorularından (`features/quiz/exam.ts`: her oturumdan en az
  bir, önce yanlışlar sonra hiç çözülmemişler). Ders sayfasında oturum ve soru sayısı seçimi.
  `POST /v1/courses/{id}/exam` yazılmadı (README §4.2'den sapma; gerekirse sonra).
- jest 149/149, tsc ve lint temiz. 7.4–7.5 commit'lendi (aşağıdaki "wip" commit'i).
- **Açık:** asıl sunucu (8000) yeni uçlarla (`cards`, `ask`) yeniden derlenmedi:
  `docker compose -f infra/docker-compose.yml up -d --build api worker`. Emülatör ve e2e yığını
  açık kalmış olabilir (`adb emu kill`, `docker compose -p retain-e2e -f infra/docker-compose.e2e.yml down -v`).
- Sıradaki: 7.9 dışa aktarma (Anki TSV, Markdown), 7.6, 7.7, 7.8, 7.11.

## Faz 6: Çalışma ve test (işler bitti, kabul ölçümleri açık)

### 2026-12-13

- **FSRS (6.1):** kurulu `ts-fsrs` 6.0.1 varsayılanı FSRS-7 ve `Card` biçimi değişti (`dueAt`,
  `stabilityFast`, `learningStep`…). Eski sütunlar (0000'daki FSRS-6 alanları) bırakıldı:
  `card_state.fsrs` kartı JSON tutar, sorgu için `due/state/reps/lapses/last_review` ayrı
  (migration 0003–0004; tablolar boştu, veri kaybı yok). Zamanlayıcı eşzamanlı kurulur
  (`DefaultScheduler` modeli dinamik `import` ile yükleyip async döner); `allowModelOverride: false`
  ile yeni kartta klasik öğrenme adımları; bulanıklık açık ve kart kimliğiyle tohumlu.
- **Kuyruk (6.2):** gün 04:00'te döner; öğrenmedekiler vade anında, tekrardakiler gün içinde;
  yeni kart sınırı (varsayılan 20, bugün görülenler `review_logs.state=0`'dan sayılır); yanlıştan gelen
  kart sınır dolsa da gösterilir ve yeni kartların başına geçer. Başka kart kalmayınca 20 dk içinde
  vadesi gelecek öğrenme kartı erken gelir.
- **Çalış (6.3):** `/study` (bütün dersler), `?course=`, `?session=`. Kart dokununca `rotateY` 380 ms;
  çevrildikten sonra dört düğme (altında FSRS aralığı) ya da kaydırma (sol Tekrar, aşağı Zor, sağ İyi,
  yukarı Kolay; Gesture Handler 3 `usePanGesture`, UI iş parçacığında). Güneş ilerlemeyi gösterir;
  bitişte ufuk %45'e iner, özet gökte (çalışılan, hatırlama, yarın). Boşluk kartı `{{c1::…}}`
  sözdizimini ön yüzde "[…]", arka yüzde vurgulu cevap olarak gösterir; Oturum ekranının Kartlar
  sekmesi de ham sözdizimini gösteriyordu, düzeldi.
- **Test (6.4–6.5):** `/quiz?session=` ve karma test `?course=` (en çok 15 soru, karışık). Boşlukta
  büyük/küçük harf, Türkçe i'ler ve noktalama yok sayılır, kısa yazım hatası kabul. Sunucuda
  `POST /v1/quiz/mistakes-to-cards`: yapay zekâ çağırmaz (soru → ön yüz, doğru cevap → arka yüz,
  açıklama → ek), kart kimliği soru kimliğinden UUIDv5, tekrar istek kopya üretmez. Dönen kartlar
  senkronu beklemeden yerel veritabanına yazılır.
- **Ders sayfası (6.6):** `/course/[id]`: oturum ve kart sayısı, bugün, öğrenilen, ortalama hatırlama
  (FSRS retrievability), "Bu dersi çalış", "Karma test oluştur", ders saatleri, oturumlar. Arşivde ders
  filtresi seçiliyken "Dersi aç".
- **Bildirimler (6.7):** Ayarlar → Bildirimler; izin yalnızca açarken istenir. Günlük hatırlatma, kart
  bekleyen günlere (önümüzdeki 7 gün) tek seferlik bildirim olarak kurulur; plan açılışta, ön plana
  dönüşte, ayar ve ilgili tablolar değişince yenilenir. Ders başlangıcı haftalık. Android esnek
  alarmı geciktirir: emülatörde 23:29'a kurulan ders bildirimi izinsiz 23:30:45'te geldi; Android'in
  penceresi günler sonrası için saatlere çıkabilir. `USE_EXACT_ALARM` (13+, kendiliğinden verilir) ve
  `SCHEDULE_EXACT_ALARM` (12) eklendi; aynı deneme izinle 23:33:00.026'da geldi (pencere 0).
- **Ayarlar:** hedef hatırlama oranı (%85/%90/%95), günlük yeni kart (10/20/30/50).
- **Doğrulama:** jest 140/140 (FSRS, kuyruk, depo, boşluk kartı, cevap denetimi, bildirim planı),
  tsc ve lint temiz; pytest 89 geçti, ruff temiz. Emülatörde Maestro `study-and-quiz` ilk koşuda
  geçti (çevirme, düğme, kaydırma, boşluk kartı, öğrenme adımı tekrarı, test, yanlışı karta çevirme).
  Ekran görüntüleri gözden geçirildi; gece göğünde başlık metni koyu kalıyordu, göğün metin rengine
  bağlandı.
- **Asıl sunucu:** api ve worker yeniden derlendi (migration yok); yeni uç yayında.
- **M1–M13 (README §1.4) durumu:**

  | Kod | Durum |
  |---|---|
  | M1 Arka planda kayıt | Yok: kayıt motoru (5.1) S24'teki 30 dk testini (0.10) bekliyor. |
  | M2 İşaret koy | Sunucu ve yükleme kuyruğu hazır; kayıt ekranındaki düğme kayıt motorunu bekliyor. |
  | M3 Tahta fotoğrafı | Bağımsız fotoğraf çalışıyor (e2e `board-to-cards`); kayıt sırasında zaman damgalı olanı bekliyor. |
  | M4 Ses ve fotoğraf içe aktarma | Çalışıyor (e2e `import-to-cards`, `board-to-cards`; S24'te gerçek sağlayıcıyla ders işlendi). |
  | M5 Döküm, özet, bölümler, tanımlar | Çalışıyor (S24'te 54 dk'lık gerçek ders). |
  | M6 Kartlar (temel, boşluk, ters) | Çalışıyor; boşluk kartı yüzleri bu turda düzeldi. Kaynak bağlantısı ("Kaynağı dinle") kayıt motoruyla. |
  | M7 Mini test | Çalışıyor (e2e `study-and-quiz`): çoktan seçmeli, doğru/yanlış, boşluk; her soruda açıklama. |
  | M8 FSRS ve çalışma ekranı | Çalışıyor (e2e `study-and-quiz`); 60 fps ölçümü S24'te. |
  | M9 Ders, arşiv, arama | Çalışıyor (e2e `schedule-and-search`; ders sayfası). |
  | M10 Ders ve toplantı modu | Çalışıyor (toplantıda kararlar, aksiyonlar, açık sorular). |
  | M11 Çevrimdışı öncelik | Çalışma ve test telefondaki veriden; yükleme kuyruğu bağlantı gelince sürer. Kayıt tarafı M1'i bekliyor. |
  | M12 QR eşleştirme | Çalışıyor (S24'te geçti). |
  | M13 Hızlı not | Kayıtsız not oturumu çalışıyor (e2e `note-to-cards`); kayıt sırasındaki not M1'i bekliyor. |

- **Açık (kabul):** 50 kartlık destede 60 fps ölçümü (S24); yeniden başlatınca durumun korunması
  S24'te elle; bildirimlerin seçilen saatte gelmesi S24'te; M1–M13 madde madde kontrolü (M1, M2, M13'ün
  kayıt sırasındaki kısmı kayıt motorunu bekliyor).

## Faz 5: Yakalama (sürüyor)

### 2026-12-13

- **Kuyruk:** `image`, `notes`, `bookmarks` görevleri. Not ve işaret listesi oturum başına tek
  görev, her değişiklikte sürümü (`seq`) artar; yükleme sürerken not eklenirse görev bitince yeniden
  sıraya girer (testli). Senkron, telefonda bekleyen (`upload_state != uploaded`) notu ezmez.
- **Ekranlar:** "Not yaz" ve "Tahtayı çek" tek bileşen (`screens/quiet`): 1–10 fotoğraf, kamera
  ya da Android fotoğraf seçicisi (izin gerekmez); uzun kenar 2000 px, JPEG 0,8
  (`features/upload/photos.ts`). Ders ve mod seçimi İçe aktar ile ortak (`screens/shared`).
  Kayıt ekranı (5.3) gelene kadar girişler Arşiv'de.
- **Oturum paketi:** döküm ve tahta notları `package_seq != change_seq` olunca yeniden alınır
  (eskiden yalnızca döküm boşsa alınıyordu; yalnızca not oturumunda her senkronda istek gidiyordu).
  Dökümde kullanıcı notu (lamba kenarı) ve tahta notu (çiy kenarı, küçük Markdown) zamanına göre
  gömülü; zamansızlar başta.
- **Toplantı modu:** Özet'te Kararlar, Aksiyonlar, Açık sorular. Sunucuda `sessions.study_outputs`
  (alembic 0002): verilmezse derste açık, toplantıda kapalı; kapalıyken cards/quiz/verify koşmaz ve
  durum ekranında görünmez. Telefonda Ayarlar → "Toplantıda kart ve test üret". README §5.8'deki
  ayrı `meeting.v1.md` yerine mevcut `consolidate.v1.md`'nin mod kuralı kullanılıyor (aynı çıktı
  şeması; ayrı istem gerekirse eval'le karar verilir).
- **Doğrulama:** jest 103/103, pytest 87, ruff temiz, expo-doctor 20/20. Emülatörde (Android 17)
  Maestro: `note-to-cards`, `board-to-cards` (3200 px fotoğraf sunucuya 2000×1250 ulaştı),
  `import-to-cards` geçti.
- **Arşiv (5.12):** köşesiz katmanlar (kalınlık 56 dp + dakika başına 1 dp, en çok 200), sol kenarda
  saat göğü; arama başlık, ders adı ve özette, kelime kelime ve Türkçe harf kurallarıyla (LIKE yerine
  JS: SQLite'ın LIKE'ı İ/ı'yı bilmiyor); yatay ders filtresi (yalnızca oturumu olan dersler, Derssiz).
- **Ders programı (5.13):** Ayarlar → Ders programı. Saat alanı `09:30`, `0930`, `9.30` kabul eder;
  aynı günde çakışan ve ters saat reddedilir. Yeni oturum ekranları o saatin dersini (15 dk önceden;
  süren ders başlayacak olana üstün) yoksa son kullanılan dersi seçili açar. Bildirim Faz 6'da.
- **E2E:** `schedule-and-search` akışı (e2e.sh şu anı kapsayan saati ve günü verir). Tam koşuda
  `note-to-cards` bir kez düştü: önceki akışın dersi "son kullanılan" olarak seçilmiş, sunucu aynı
  dersteki kartın tekrarını atmıştı (doğru davranış); akış artık açıkça "Derssiz" seçiyor.
  jest 111/111; dört akış geçiyor.

## Faz 4: Yürüyen iskelet (sürüyor)

### 2026-12-13

**Yapıldı**
- **Yükleme kuyruğu (4.3).** Saf TypeScript durum makinesi `features/upload/queue.ts`: `pending → uploading → uploaded | failed`, oturum içinde sıra (`session → import/segment → finalize`), en çok 2 eşzamanlı, geri çekilme 2 s → 5 dk, geçici/kalıcı hata ayrımı (5xx, 408, 429 ve ağ hatası kendiliğinden yeniden denenir; diğer 4xx "Tekrar dene"yi bekler). Çalıştırıcı `runner.ts` her geçişi önce SQLite'a (`upload_tasks`, migration `0001`) yazar; açılışta yarım kalanı baştan alır. Ağ tarafı `transport.ts`: JSON çağrılar openapi-fetch, ses `File.upload` (yerel çok parçalı yükleme, ilerleme bildirir, dosya JS belleğine girmez). Bağlantı `expo-network` ile izlenir; sunucu LAN'da olabileceği için yalnızca `isConnected`'a bakılır (`isInternetReachable` internetsiz Wi-Fi'da yanlışlıkla "çevrimdışı" der).
- **İçe aktarma (4.1, 4.2).** Ders seçici (liste, "Derssiz", "Yeni ders"; aynı adda ders varsa yenisi açılmaz). `expo-document-picker` ile ses seçilir, `Paths.document/imports` altına taşınır, SHA-256 parça parça (`@noble/hashes`, 1 MB) alınır; bütün dosya belleğe alınmaz. Telefonda açılan ders sunucuya ilk oturumuyla gider (`POST /v1/courses` kimlikle idempotent).
- **Senkron (4.5).** `pull.ts` imleçten sonraki bütün sayfaları alır, `apply.ts` birlikte ve tek işlemde yazar: sayfalar `change_seq` sırasıyla geldiği için bir kart oturumundan önceki sayfada gelebiliyor; bu yüzden önce toplanıp ebeveynden çocuğa yazılıyor. Yerel düzenlemesi bekleyen kart ezilmez; silinen kartın tekrar durumu çöp kutusuna (`deleted_at`) gider. Döküm senkron akışında yok; hazır oturumun dökümü paketten bir kez çekilir. Tetikleyiciler: açılış, ön plana gelme, bağlantının gelmesi, işlemenin bitmesi, arşivde aşağı çekme.
- **Ekranlar (4.4, 4.6, 4.7).** Arşiv açılış ekranı oldu (geliştirici menüsü `dev/menu`'ye taşındı). İşleme: yükleme sırasında ufuk çizgisinde ilerleme ışığı, sonra 2 s'de bir `ETag`'li durum yoklaması (304'te gövde gelmez), aşamaların düz listesi, hata olursa "Tekrar dene" (`finalize` yeniden). Oturum v1: saat göğü başlığı (kayıt saatine göre), yapışkan sekmeler; Özet (TL;DR, bölümler kaynak kimliğinden zaman damgasıyla, anahtar noktalar, formüller), Tanımlar (önem 3'te `lamp` çizgisi), Kartlar, Döküm.
- **Uçtan uca (4.8).** `infra/docker-compose.e2e.yml`: sahte sağlayıcılı ayrı sunucu (8001, kendi veritabanı, anahtar yok); asıl sunucunun kuyruğuna dokunmaz. `apps/mobile/.maestro/import-to-cards.yaml` ve `apps/mobile/scripts/e2e.sh` (sunucuyu kaldırır, dosyayı emülatöre kopyalar, eşleştirme kodunu ekrana yazmadan üretir, Maestro'yu çalıştırır, Maestro'nun kodu içeren hata çıktısını siler).
- Yardımcılar: `db/live.ts` (birden çok tabloyu dinleyen, 80 ms'de toplanan canlı sorgu; Drizzle'ın `useLiveQuery`'si yalnızca ana tabloyu dinliyor ve her satırda yeniden çalışıyor), `db/atomic.ts` (Drizzle'ın `transaction`'ı expo-sqlite'ın eşzamanlı sürücüsünde async geri çağrıyla ilk `await`'ten sonra `commit` ediyor), `design/components/button.tsx` (eşleştirmedeki zemin düğmesi tasarım sistemine taşındı), `fill`/`formatDay`/`formatClock`.

**Test edildi**
- `npx tsc --noEmit`, `npx expo lint`, `npx jest` (94/94; kuyruk, çalıştırıcı, senkron gerçek SQLite üstünde `node:sqlite`), `npx expo-doctor` (20/20).
- Emülatör (Android 17, 16 KB): Maestro akışı geçiyor: elle eşleştirme → yeni ders → 4 dk'lık kesiti içe aktarma → yükleme → sahte işleme → senkron → Özet, Tanımlar, Kartlar ve Döküm görünüyor.
- 54 dk'lık tam ders (52 MB): seçim + özet çıkarma + kuyruğa alma ~40 s (emülatörde). Ağ 2 Mbit/s'ye kısılıp yükleme %4'teyken uygulama zorla kapatıldı; açılınca yükleme kendiliğinden yeniden başladı ve oturum işlendi.
- Wi-Fi ve mobil veri kapalıyken uygulama açıldı: arşiv ve daha önce senkronlanmış oturum (Özet, Döküm) okunuyor; arşivde "sunucuya ulaşılamadı" notu.

**Bulgular**
- Android 17 yerel ağ koruması: React Native'in geliştirme manifest'i `ACCESS_LOCAL_NETWORK` bildiriyor; geliştirme sürümünde LAN'daki sunucuya ulaşmak için bu izin verilmeli (Maestro akışı veriyor). Yayın sürümü bu izni bildirmiyor ve `targetSdk` 36 olduğu için şimdilik etkilenmiyor. **`targetSdk` 37 olduğunda** izin ve eşleştirmeden önce çalışma zamanı isteği eklenmeli (sunucu çoğu zaman LAN'da).
- Sunucu imajı `tests/` klasörünü içermiyor; sahte sağlayıcının hazır yanıtları e2e compose'ta salt okunur bağlanıyor.
- Yükleme bayt düzeyinde kaldığı yerden sürmüyor: yarım kalan dosya baştan gönderilir (sunucu aynı SHA-256'yı tekrar saymaz). Kayıt parçaları ~5 dk olduğu için sorun değil; büyük içe aktarmalarda mobil veride maliyetli olabilir.

**Açık kalanlar**
- Gerçek ders kaydını gerçek sağlayıcılarla içe aktarıp kartları S24'te görmek (Faz 2'deki kredi/kota beklentisine bağlı). Bunun için S24'e yeni geliştirme APK'sı gerekiyor (iki yeni yerel modül: `expo-document-picker`, `expo-network`).
- Faz 3'ün kalan kriterleri (S24'te 60 fps, QR eşleştirme).

## Faz 3: Tasarım sistemi ve mobil temel (sürüyor)

### 2026-12-13

Faz 2 açıkken başlandı (kullanıcı kararı; Faz 3, Faz 2'ye bağlı değil).

**Yapıldı (3.1–3.15)**
- `src/design/tokens.ts`: README §7.3 renkleri, saat gökleri (`skyForHour`), boşluk, köşe, tip ölçeği, ufuk durakları; `night.glow` (levha üst ışığı ve ufuk çizgisi; üstünde metin durmaz).
- Kontrast (`contrast.ts`, `npm run check:contrast`, Jest): bütün metin/zemin çiftleri AA. **Akşam ufku `#C98B7A` → `#9F5541`** (chalk 2,39 → 4,62:1). Ana ekran göğü paletler arasında 45 dk'da yumuşar; ikindi→akşam ve akşam→şafak geçişinin ortasında hiçbir metin rengi 4,5'e ulaşmıyor (en iyisi 4,27). Karar: gök metni iki uca göre `ink`/`chalk` seçilir, geçişte en az 3:1; gökte doğrudan yalnızca büyük metin, küçük metin hap dolgu üstünde. README §7.3 güncellendi.
- Fontlar: `scripts/make-fonts.py` (Google Fonts reposundan OFL kaynak, `fonttools` instancer). Anybody 75/100/130 × 400/600/800, Literata 400/600/400 italik (optik boyut 14). **Türkçe glifler bütün kesitlerde tam**; Bricolage Grotesque'e gerek yok. `tnum` iki ailede de var ama rakamlar varsayılan orantılı: sayaç `fontVariant: ['tabular-nums']` ile; Android'de çalıştığı vitrinde görülecek. Yükleme `useFonts`, her kesit ayrı aile (Android'de özel fontla `fontWeight` güvenilmez).
- `type.ts` ve metin bileşenleri (`Display`, `Timer`, `Title`, `UI`, `CardFront`, `Body`, `BodyStrong`, `Caption`; `tone` ile yüzey rengi).
- Bileşenler: `Sky` (Skia gradyanı ufka kadar uzar, 4 bulut ovali, yalnızca `drift` iken akar), `Horizon` (ilerleme ve bekleme ışığı), `Sun` (hale ses seviyesini 100 ms yumuşatmayla izler), `Slab` (saat göğü şeridi `expo-linear-gradient` ile), `HorizonNavigator` (yay `damping 18, stiffness 140`; sekmede dar/geniş kesit 180 ms çapraz geçiş; azaltılmış harekette 150 ms belirme).
- `motion.ts` (uygulama içi azaltılmış hareket ayarı sistem ayarına ek), `haptics.ts` (§7.7 tablosu, kapatılabilir), SVG ikon seti (1,75 dp).
- Vitrin `dev/showroom` ve `dev/horizon`; Faz 0 kayıt testi `dev/recording-spike`. Geliştirici ekranları `__DEV__` dışında açılmaz.
- ESLint: `src/design` dışında hex renk, `fontFamily`, `fontSize`, sayısal boşluk ve `@/i18n/tr` doğrudan içe aktarma yasak. Faz 0 ekranı tip stillerine geçirildi.
- i18n: `tr.ts`, `en.ts` (aynı anahtarlar derleyiciyle zorunlu), cihaz dili Türkçe değilse İngilizce (`expo-localization`). `src/lib/case.ts`: `i/İ`, `ı/I` elle eşlenir (Hermes'in `toLocaleUpperCase('tr-TR')` desteğine güvenilmedi).
- Drizzle şeması (README §6.2, 18 tablo) ve `drizzle/0000_init.sql`; açılışta `useMigrations`, hata olursa açıklayıcı ekran. **ts-fsrs 6'da `Card.elapsed_days` yok**; `card_state` ve `review_logs` kurulu sürümün alanlarıyla. `card_state` 30 gün çöp kutusu için `deleted_at` taşır.
- API istemcisi: `openapi-fetch` + üretilmiş tipler (sunucudan yeniden üretildi), 20 s zaman aşımı, RFC 9457 → `ApiError`, kalıcı yazılan yanıtlar `zod` ile (şemalar `satisfies z.ZodType<üretilmiş tip>`), React Query (geçici hatada GET iki kez tekrar), `zustand`; `uuid7.ts` (sunucuyla aynı sayaç yöntemi, `expo-crypto`), `logger.ts` (token ve anahtarları maskeler).
- Eşleştirme (§8.1): QR (`expo-camera`) ve elle adres; `GET /v1/me` ile doğrulama; token `expo-secure-store`'da. Şifresiz HTTP yalnızca `development` profilinde (`usesCleartextTraffic` ve uygulama içi denetim aynı bayraktan; `EAS_BUILD_PROFILE=preview` ile `false` olduğu görüldü).
- Ayarlar iskeleti: sunucu adresi ve durumu, eşleştirmeyi kaldır, titreşim, azaltılmış hareket (`expo-sqlite/kv-store` ile kalıcı).
- Cihaz sınıfı: RAM < 3,5 GB ya da PixelRatio ≥ 3,5 ve RAM < 6 GB → düşük; düşük sınıfta gök statik.

**Test edildi**
- `tsc`, `expo lint`, `jest` 60/60, `expo-doctor` 20/20, `check:contrast`.
- Migration Node'un `node:sqlite`'ında gerçek SQLite'ta uygulanıyor (tablolar şemayla aynı, yabancı anahtar ve tekillik çalışıyor).

**EAS geliştirme derlemesi**
- İlk deneme (`961d6902`) Gradle daemon'ı düşerek başarısız oldu: 4 mimari (arm64, armv7, x86, x86_64) için Skia, worklets ve screens'in CMake derlemesi ücretsiz makinenin belleğini aştı. Çözüm: `development` profilinde `expo-build-properties` `buildArchs: ['arm64-v8a']` (yalnızca S24). Sürüm APK'sı evrensel kalır; emülatör testleri için ayrı profil gerekirse x86_64 eklenir.

**Emülatör testleri (2026-12-13)**
- Kurulum: Android SDK `E:\Android\Sdk` (komut satırı araçları, WHPX). AVD'ler: `retain37` (Android 37.2, 16 KB sayfa, 4 GB) ve `retain24` (API 24, 2 GB). Yerel derleme `./gradlew assembleDebug -PreactNativeArchitectures=x86_64`.
- Windows yol sınırı: gesture-handler'ın nesne dosyası 331 karakter; SDK'daki CMake 3.22.1'in ninja 1.10'u uzun yolu açamıyor (`LongPathsEnabled` açık olsa da). CMake 4.1.2 Skia'nın `cmake_minimum_required(3.4.1)` satırını reddettiği için, yalnızca ninja 1.12.1'e geçildi (eski dosya `ninja.exe.orig`). Yalnızca bu makinenin SDK'sı; repo değişmedi.
- EAS geliştirme derlemesi ikinci denemede ücretsiz planın 45 dakika sınırına takılıp iptal oldu. Telefon APK'sı yerelde arm64 olarak derleniyor.
- Geçti: açılış (API 24 ve 16 KB), elle eşleştirme gerçek sunucuya (`GET /v1/me` 200), ayarlar, vitrin, ufuk geçişi, Türkçe arayüz (uygulama dili `cmd locale set-app-locales` ile), Türkçe glifler, düşük sınıfta statik gök (2 GB'ta 4 s arayla piksel farkı 0).
- Bulunan ve düzeltilen hatalar (`1f107d0` ve sonrası):
  - Anybody geniş 800'de uzun kelime ortadan bölünüyordu ("Design sh / owroom"): `Display` bölünme olursa küçülür; gökteki başlıklar `shrink` ile ufkun üstüne sığar.
  - Sayaç 72 sp'de telefona sığmıyordu ("01:24:0 / 7"): tek satır, sığana kadar küçülür.
  - %200 yazıda satırların üstü/altı kesiliyordu: Android 14+ ölçeği doğrusal değil (17 sp yazı ×2, 27 sp satır yüksekliği daha az). Büyük yazı ayarında sabit `lineHeight` bırakılır.
  - Sekme adları kırpılıyordu ("Rec…"): sığana kadar küçülür.
  - `Link asChild` Pressable'ın stil fonksiyonunu düşürüyordu (vitrindeki bağlantı görünmüyordu, geliştirici menüsü düğmeleri dolgusuzdu): `router.push`; ESLint kuralı eklendi.
  - Eşleştirmede klavye kod alanını ve "Bağlan"ı örtüyordu: klavye açılınca ufuk çalışma durağına çıkar, zemin kayar.
  - İngilizcede yüzde "%35" yazıyordu: `formatPercent`.
- Ölçülmedi: emülatörde ufuk geçişi kare süresi ortanca 17 ms, %90'lık 21 ms (GPU öykünmesi ve debug derleme; kabul ölçütü değil, telefonda ölçülecek).

**Açık (kabul kriterleri)**
- QR'ı kamerayla okutmak (S24).
- Ufuk geçişi telefonda 60 fps (Perf Monitor).
- Yoğuşma animasyonu vitrinde yok (README §8.11 sayıyor; Milestones 8.1'de yazılacak).

## Faz 2: AI hattı (sürüyor)

### 2026-12-13

**Yapıldı**
- Ses: `app/audio/ffmpeg.py` (ffmpeg yoksa `imageio-ffmpeg`). `split`, içe aktarılan dosyayı ~5 dakikalık 16 kHz mono FLAC parçalara böler; kesme noktası ±45 s penceredeki en yakın sessizliğin (`silencedetect` -35 dB, 0,5 s) ortası, son parça kısa kalacaksa öncekine katılır. `normalize` telefondan gelen parçayı FLAC'a çevirir.
- Sağlayıcılar: `GroqSTT` (httpx, `verbose_json`, `prompt` yok), `GeminiSTT` (`gemini-transcribe-1`, `custom_vocabulary`, kelime zaman damgalarından cümle segmentleri), `FallbackSTT` (Groq geçici hata/kotada Gemini'ye düşer; hatalı istekte düşmez). `GeminiLLM` (Interactions API, şemalı yanıt), `AnthropicLLM` (`output_config.format` json_schema, transkript bloğunda `cache_control`, reddetmede sunucu tarafı yedek model). HTTP durumları ortak sınıflandırılır: 429/503/529 → `RetryLater` (hak düşmez, `retry-after`), 408/5xx → tekrar dene, diğer 4xx → kalıcı.
- `verify`: kaynak metne atıf satırlarının ±2 segment bağlamı eklendi (`verify.v2`); `rapidfuzz.token_set_ratio > 90` ile tekrar ayıklama (oturum içi ve aynı dersin diğer oturumlarındaki kartlar).
- 90 dakikayı aşan kayıtta kart ve test, bölüm gruplarıyla (~45 dk'lık) birkaç çağrıda üretilir.
- `regenerate` işi ve `POST /v1/sessions/{id}/regenerate` (`summary|cards|quiz`, isteğe bağlı talimat; kullanıcının düzenlediği kartlar korunur). Aşamaların sildiği kart, soru ve kavramlar artık tombstone bırakıyor (telefonda eski kayıt kalmasın).
- Maliyet: `pricing.toml`, `usage_events.cost_usd_estimate`, `MONTHLY_BUDGET_USD` koruması (AI işleri `budget_exceeded` ile bekler, hak düşmez; worker açılışta bekleyenleri hemen dener), `GET /v1/usage`, `python -m app.cli budget`.
- `scripts/eval_cards.py` (bağlılık, atıf geçerliliği, tekrar, uzunluk, Bloom, işaret ve önemli not karşılama, doğru cevap konumu) ve `tests/test_live.py` (`-m live`).

**Canlı uçtan uca (Docker, Groq + Gemini)**
- 4 dk örnek: ~1 dk'da `ready`; 56 transkript satırı, 3 bölüm, 3 kavram, 8 kart, 8 soru.
- 54 dk tam ders (`/import`, tek dosya, 50 MB): 2,5 dk'da `ready`; 11 parça, 808 transkript satırı, 12 kavram, 27 kart, 12 soru.

**Canlı denemenin yakaladığı hatalar**
- `strict_schema()` JSON Schema'nın `title` anahtarını atarken adı `title` olan alanları da siliyordu; Gemini özet ve bölümlerde başlık döndürmüyor, doğrulama düşüyordu. Birim testi bu hatayı doğrular haldeydi; düzeltildi.
- Gemini istemcisinde istek zaman aşımı yoktu (takılan çağrı worker'ı süresiz bekletebilirdi); 5 dk eklendi.
- Doğrulayıcı yalnızca atıf satırlarını gördüğü için konuşma dilinde öznesi önceki cümlede kalan doğru öğeleri `partial` sayıyordu (4 dk örnekte bağlılık %44).

**Test edildi**
- `uv run ruff check .`, `ruff format --check .`, `pyright`: temiz. `uv run pytest`: 82/82 (4 canlı test varsayılan koşuda seçilmez).
- `eval_cards.py`, `verify.v1` ile üretilmiş iki canlı pakette: 4 dk bağlılık %43,8; 54 dk %87,2 (1 tekrar çifti; tekrar ayıklama o çalıştırmadan sonra eklendi). Atıf geçerliliği iki pakette de %100; arka yüz medyanı 7–9 kelime; Bloom hatırlama %50–52, anlama %33–38, uygulama %12–15.

### 2026-12-13 (devam)

**Engel: Gemini ücretsiz katman günlük kotası**
- `verify.v2` ölçümü için iki canlı oturumda `regenerate cards` kuyruğa alındı; Gemini önce 503, sonra 429 döndü: `gemini-4-hydrogen` ücretsiz katmanda **günde 20 istek**, kota doldu ("retry in 23h16m"). Ölçüm yapılamadı; iki iş kuyrukta bekliyor, kota açılınca kendiliğinden koşacak.
- 20 istek/gün ürün için de dar: 54 dk ders ~5–7 LLM çağrısı (özet, kart grupları, test grupları, doğrulama, tahta). Günde 3 ders ancak sığar; ölçüm denemeleri de aynı kotadan yer.

**Düzeltildi (canlıda görüldü)**
- `http.retry_after`: `retry-after` başlığı yoksa bekleme gövdeden okunuyor (`retry in 23h16m38s`, `retryDelay: "34s"`), tavan 24 saat; 1 saati aşan 429 `quota_exhausted`. Önceden iş 60 s'de bir boşuna deneniyordu.
- Gemini SDK'nın kendi yeniden denemesi kapatıldı (`HttpRetryOptions(attempts=1)`): her işte iş parçacığını ~2 dk 503/429 döngüsünde tutuyordu. Canlı doğrulama: kota hatası 0,9 s'de `RetryLater(83573 s)`.
- Test: `test_retry_wait_read_from_body`; pytest 83/83, ruff ve pyright temiz.
- Maliyet (belgelerle karşılaştırıldı, platform.claude.com/docs pricing ve Haiku 5.5 sayfası): önbelleğe yazma artık ayrı sayılıyor (`Usage.cache_write_tokens`, `cache_write_per_mtok`: Opus 5.5 $5, Sonnet 5.5 $2,50, Haiku 5.5 $0,125). Haiku 5.5'in 100k token üstü istem kademesi (`long_prompt_tokens` + `[models."x".long]`: $0,50 / $2,50 / okuma $0,05 / yazma $0,625) eklendi; eşik aşılınca istek bütünüyle yüksek fiyattan. `usage_events.input_tokens` sütunu eskisi gibi yazma dahil (migration yok). Test: `test_cache_write_and_long_prompt_prices`; pytest 84/84.
- Karar (kullanıcı): ölçüm ve Claude canlı testi Anthropic ile, maliyet için **bütün modeller `claude-haiku-5-5`** (akıllı, hızlı, görsel). Haiku 5.5'te sunucu tarafı yedek model yok; adaptör onu zaten düz uç noktadan çağırıyor.
- Anahtar eklendi ama hesapta kredi yok: API "credit balance is too low" (400) döndü. Ölçüm yine yapılamadı.

**Düzeltildi (canlıda görüldü)**
- Kredi/fatura hatası (402 veya fatura ifadeli 4xx) artık `RetryLater(1 saat, billing)`: kredi yüklenince iş kendiliğinden sürer, hak düşmez. Canlıda doğrulandı.
- `ProviderRejected` (geçersiz istek, hatalı anahtar) kuyrukta 5 kez yeniden deneniyordu; artık `StageError` gibi ilk denemede kalıcı başarısız. Testler: `test_billing_errors_wait_instead_of_failing`, `test_rejected_request_fails_without_retry`; pytest 86/86.

**Karar (kullanıcı, 2026-12-13):** Ölçüm şimdilik bir kenara; Faz 2 açık kalırken Faz 3'e geçildi (Faz 3, Faz 2'ye bağlı değil). Anthropic hesabına kredi yüklenince bekleyen iki `regenerate` işi kendiliğinden koşar; sonra `eval_cards.py --strict` ile ölçülüp Faz 2 kapatılacak.

**Kaldığım yer (Faz 2 kapanmadı, `faz-2` etiketi yok)**
- `verify.v2` (bağlam satırları + netleştirilmiş prompt) yazıldı ve birim testi var, ama canlı oranı henüz ölçülmedi. Docker içindeki deneme betiği sonuç vermeden durduruldu (Gemini çağrısı uzun sürdü; o sırada zaman aşımı da yoktu). Önce yapılacak: Docker'ı yeniden derle, iki canlı oturumda (`01a26c41-…` 4 dk, `01a26c50-…` 54 dk) `regenerate cards` veya yeni bir `scripts/live_run.py` koşusu yap, `eval_cards.py --strict` ile bağlılığın %95'e çıkıp çıkmadığına bak.
- %95'e ulaşmazsa sırayla dene: doğrulamayı `LLM_MODEL_FAST` yerine akıllı modelle yap; aynı kararı iki kez sor, uyuşmazsa `partial`; `cards.v1` prompt'una "her kartın bilgisi atıf yaptığı satırlarda tam olsun, özne dahil" kuralını ekle.
- Claude canlı testi: `infra/.env`'e `ANTHROPIC_API_KEY` gerekiyor (kabul kriteri iki sağlayıcıyı da istiyor). Sonra `uv run pytest -m live -s`.
- Kalan kabul kriterleri: işaret ve önemli not karşılama canlıda ölçülmedi (örnek kayıtta işaret yok; `test_live.py` not oturumunda kontrol ediyor). Bütçe aşımı ve doğru cevap konumu dengesi testlerle karşılandı.
- Gemini fiyatları `pricing.toml`'da 0 (ücretsiz katman varsayımı); ücretli katmana geçilirse girilmeli.

**Ortam notları**
- Docker yığını (`db`, `api`, `worker`) çalışır halde bırakıldı; canlı oturumlar oradaki veritabanında. Test cihazları (`docker-test*`, `live-test*`) iptal edildi.
- Canlı deneme: `scripts/live_run.py` (token ortamdan okunur, paket `scripts/out/` altına, git dışı).
- Git Bash'te Docker: `export PATH="/c/Users/USER/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"`; konteyner yollarında `MSYS_NO_PATHCONV=1`. Konteynerde betik çalıştırırken `-e PYTHONPATH=/app`.
- uvicorn boştaki bağlantıyı 5 s'de kapatıyor; istemci tam 5 s'de bir yoklarsa "Server disconnected" alır. Mobil istemci GET'leri tekrar denemeli veya 5 s'den kısa aralıkla yoklamalı.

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
