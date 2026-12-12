# Cihaz testleri

Birincil cihaz: **Samsung Galaxy S24, Android 14, One UI 6.1.** Test matrisi README §6.9'dadır. Her test satırına tarih, APK sürümü ve sonuç yazılır.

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
