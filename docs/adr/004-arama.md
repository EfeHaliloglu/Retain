# ADR-004: Telefonda tam metin arama

- **Tarih:** 2026-12-16
- **Durum:** kabul edildi

## Bağlam

Faz 7.8: kartlar, tanımlar ve döküm üzerinde arama. Arşiv araması şimdiye kadar yalnızca başlık,
ders adı ve özette JS ile yapılıyordu; SQLite'ın `LIKE`'ı ve `lower()`'ı Türkçe i'leri bilmiyor
(`I` → `i`, `İ` bilinmiyor). 54 dakikalık bir derste ~700 döküm satırı var; birkaç ders sonra JS'te
her tuşta bütün metni taramak yavaşlar.

`expo-sqlite` 58'in Android derlemesi `SQLITE_ENABLE_FTS5` ile geliyor (`expo.sqlite.enableFTS`
`false` yapılmadıkça). Jest'teki `node:sqlite` (Node 26) de FTS5'li. FTS5'in `unicode61` belirteci
büyük/küçük harfi kendi tablosuyla katlıyor: `IŞIK` → `işik`, `ışık` → `ışık`; Türkçe için yanlış.

## Karar

FTS5 kullanılır (`search_fts`, migration 0005). Metin dizine Türkçe kurallarla önceden katlanmış
girer (`foldTr`: `I` → `ı`, `İ` → `i`, gerisi Unicode küçük harf; aksanlar korunur) ve asıl yazımı
gösterim için ayrı, dizinlenmemiş sütunda durur. Sorgu aynı katlamadan geçer; her kelime önek
olarak aranır, hepsi geçmeli, sıralama `bm25`. Katlama JS'te olduğu için dizin tetikleyiciyle
tutulamaz: arama ekranı her sorgudan önce `refreshIndex` çağırır, o da oturum başına bir içerik
imzası (oturum, özet, kart sürümleri, kavramlar, döküm satır sayısı) hesaplayıp yalnızca değişen
oturumları yeniden yazar (`search_meta`). `LIKE` yedeği yazılmadı.

## Sonuçlar

- Türkçe büyük/küçük harf doğru; `ç`/`c` gibi aksanlar ayrı kalır (mevcut arşiv aramasıyla aynı).
- İlk aramada bütün oturumlar dizinlenir (bir kerelik); sonra değişmeyen oturum için yalnızca
  imza sorgusu çalışır.
- Dizin yalnızca arama yapılınca tazelenir; arka planda iş yok, senkron yavaşlamaz.
- Kök bulma (stemming) yok: "ışığın" "ışık" ile bulunmaz (ğ/k yumuşaması). Önek araması
  "kütle" → "kütlesi" gibi ekleri yakalar. Gerekirse Türkçe kök bulucu sonra eklenir.
- FTS5'siz bir derleme (ör. `enableFTS=false`) çıkarsa migration 0005 açılışta düşer; o zaman
  `LIKE` yedeği ve bu ADR yeniden ele alınır.
