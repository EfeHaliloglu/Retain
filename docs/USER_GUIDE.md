# Retain kullanım kılavuzu (taslak)

Bu taslak fazlar ilerledikçe tamamlanır.

## APK'yı telefona kurmak (Samsung Galaxy S24)

1. Derleme bağlantısını telefonda aç, APK'yı indir.
2. İndirilenler'den APK'ya dokun. "Bilinmeyen uygulamaları yükle" sorulursa tarayıcıya (ör. Chrome) izin ver: Ayarlar → Uygulamalar → Chrome → Bilinmeyen uygulamaları yükle → İzin ver.
3. Kurulum engellenirse **Otomatik Engelleyici (Auto Blocker)** açıktır: Ayarlar → Güvenlik ve gizlilik → Otomatik Engelleyici → Kapalı. Kurulumdan sonra yeniden açılabilir; güncellemelerde yine kapatmak gerekir.
4. Play Protect uyarı verirse "Yine de yükle"yi seç (uygulama mağazadan gelmediği için).

Geliştirme derlemesi açılınca bir geliştirme sunucusu (Metro) adresi ister; bilgisayardaki `npx expo start --dev-client` komutunun gösterdiği QR'ı tara.

## Pil ayarı (kayıtlar ekran kapalıyken sürsün diye)

Ayarlar → Pil → Arka plan kullanım sınırları → **Hiç uyumayan uygulamalar** → Retain'i ekle. Ayarlar → Uygulamalar → Retain → Pil → **Kısıtlanmamış**.

## Sunucuyla eşleştirme

1. Bilgisayarda: `docker compose -f infra/docker-compose.yml exec api python -m app.cli pair --name "Telefonum" --url http://<bilgisayarın yerel IP'si>:8000`. Komut terminale bir QR basar ve `pair.png` kaydeder.
2. Telefon bilgisayarla aynı Wi-Fi'da olmalı.
3. Uygulamada "QR kodu tara"ya dokun ve QR'ı okut. Kamera yoksa "Adresi elle gir" ile adresi ve kodu yaz.

Şifresiz `http://` adresi yalnızca geliştirme derlemesinde kabul edilir; sürüm APK'sı `https://` ister.
