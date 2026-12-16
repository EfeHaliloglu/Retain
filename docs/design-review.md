# Tasarım İncelemesi (Faz 8.8)

Tarih: 2026-12-16
Kapsam: README §7 (Tasarım dili) — özellikle §7.10 Yasak listesi, §7.3 Kontrast (WCAG AA), §7.6 Hareket, §7.8 İkonlar ve §7.11 Erişilebilirlik.

## 1. README §7.10 Yasak Listesi Kontrolü

| # | Yasak madde | Durum | Kanıt / Doğrulama |
|---|---|---|---|
| 1 | Mor-mavi degrade, neon siberpunk parıltısı, her yere yayılmış buzlu cam | **Temiz** | Tüm renkler `src/design/tokens.ts` üzerinden; ESLint `no-restricted-syntax` kuralı ekranlarda ham hex renk yazımını engeller. |
| 2 | "AI" anlamında pırıltı ikonu, arayüzde emoji | **Temiz** | `src/i18n/i18n.test.ts` tüm `tr` ve `en` metinlerinde `\p{Extended_Pictographic}` taraması yapar (0 ihlal). İkon seti yalnızca geometrik SVG (`src/design/icons.tsx`). |
| 3 | Inter, Roboto veya varsayılan sistem fontu | **Temiz** | Başlık ve arayüz `Anybody` (W75/W100/W130), gövde ve kartlar `Literata` (`assets/fonts/`, `src/design/type.ts`). |
| 4 | Aynı köşe yarıçaplı, gri gölgeli, birbirinin kopyası kart ızgaraları | **Temiz** | Arşiv köşesiz katman (`layerHeight`: süreye orantılı), kart levhaları gölge yerine 1 dp üst ışık (`night.glow`) + 10 dp saat göğü şeridi (`Slab`). |
| 5 | Başlıkların üstünde büyük harfli, harf aralığı açılmış etiketler | **Temiz** | Tüm başlık ve bölüm adları cümle düzeninde (`Title` / `Caption`). |
| 6 | `"A · B · C"` biçiminde orta noktayla birleştirilmiş meta satırları | **Temiz** | `src/i18n/i18n.test.ts` tüm metinlerde `/ · /` arar (0 ihlal). |
| 7 | Düğme metinlerine eklenen `"→"` | **Temiz** | `src/i18n/i18n.test.ts` tüm metinlerde `/→\s*$/` arar (0 ihlal). |
| 8 | Küçük veri etiketleri için monospace font | **Temiz** | Zaman sayaçları dahil bütün veri etiketleri `Anybody` + `tabular-nums` kullanır (`src/design/type.ts`). |
| 9 | Başlıkta tek bir kelimeyi farklı renk veya italikle vurgulamak | **Temiz** | Tüm ekran başlıkları tek biçimli `Display` / `Title`. |
| 10 | Gerçek sıra değilse `01 / 02 / 03` numaralandırması | **Temiz** | Yalnızca Özet → Bölümler ve test sonuç özeti gerçek sırayı (`1, 2, 3`) gösterir. |
| 11 | İskelet (skeleton) parıltısı, hazır illüstrasyon, anlamsız 3B damla | **Temiz** | Yüklenme durumu yalnızca ufuk çizgisinde ilerleyen ince ışık (`Horizon`). |
| 12 | `#0B0B0B` / `#111` gibi tonlanmış siyahlar | **Temiz** | Gece her zaman lacivert (`night.base: #0E1830`, `night.rim: #1A2A4A`, `night.glow: #2E4470`). |

## 2. Kontrast (WCAG AA — `npm run check:contrast`)

23 renk çiftinin tamamı AA (≥ 4,5:1) geçer:
- En düşük çift: `skies.evening.text (#E6EDF5)` / `skies.evening.horizon (#9F5541)` = **4,62:1**
- Ana gece metni: `chalk (#E6EDF5)` / `night.base (#0E1830)` = **14,93:1**
- Etkileşim (`dew`): `dew (#9FE6D8)` / `night.base (#0E1830)` = **12,40:1**
- Dikkat (`lamp`): `lamp (#F3B13F)` / `night.base (#0E1830)` = **9,37:1**

## 3. Uygulama Simgesi, Açılış Ekranı ve Hareket

- **Simge (8.6):** `apps/mobile/scripts/make-icons.mjs` SVG'den `icon.png`, Android adaptive (`background`, `foreground`, `monochrome`), `splash-icon.png` ve `favicon.png` üretir. Üst yarı `sky.zenith → sky.horizon`, alt yarı `night.base`, ufuk çizgisi üstünde tek `dew` damlası.
- **Yoğuşma (8.1):** `design/components/condensation.tsx` işleme bitince oturum başına tek sefer oynar (≤ 2,2 s, ≤ 24 damla, dokununca atlama, azaltılmış harekette 150 ms).
- **Gök shader kararı (Milestones Karar noktaları):** Gök şimdilik **gradyan + 2–3 bulut yolu** olarak kalır (gürültü shader'ı eklenmedi; S24 ve düşük RAM profilinde 60 fps bütçesini korur).

## 4. Açık Kalan Cihaz Görsel Doğrulamaları

Emülatör/S24 cihaz doğrulaması yapıldığında bu belgeye ekran görüntüleri eklenecek:
- [ ] %200 sistem font ölçeklemesi ile bütün ekranların görsel kontrolü (8.4)
- [ ] Cihaz test matrisi (8.4b — `docs/DEVICE_TESTS.md`) ve 60 fps / soğuk açılış < 2,5 s ölçümü (8.5)
