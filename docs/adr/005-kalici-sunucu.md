# ADR-005: Kalıcı sunucu yolu (ücretsiz uzak VPS + Caddy)

- **Durum:** Kabul edildi (2026-12-16)
- **Aşama:** Faz 9

## Bağlam

Retain tek kullanıcılı kişisel bir araçtır, ancak telefonun kampüs Wi-Fi'ından ve mobil veriden
7/24 `https://` üzerinden sunucuya ulaşması gerekir (sürüm APK'sı şifresiz HTTP kabul etmez).
Kullanıcı ev bilgisayarını sürekli açık bırakmak istemiyor ve barındırma için ücretsiz bir uzak
sunucu istiyor.

## Seçenekler

1. **Ev bilgisayarı + Tailscale `serve`:** Ücretsiz ve kolay, ancak bilgisayar kapalıyken yükleme
   ve işleme durur. Kullanıcının isteğine uymuyor.
2. **Oracle Cloud Infrastructure (OCI) Always Free Ampere A1 (ARM64) + Docker Compose + Caddy:**
   Süresiz ücretsiz katman (en çok 4 OCPU, 24 GB RAM, 200 GB disk). PostgreSQL, FastAPI, worker ve
   `ffmpeg` aynı makinede rahatça çalışır; Caddy ücretsiz Let's Encrypt sertifikasını otomatik alır
   ve yeniler. Ücretsiz alan adı için DuckDNS (`*.duckdns.org`) yeterlidir.
3. **Ücretsiz PaaS (Render / Koyeb + Neon Postgres):** Uyku modu (cold start), sınırlı geçici disk
   (ses dosyaları yeniden başlatmada silinir) ve ayrı worker kısıtları nedeniyle Retain'in kalıcı
   ses işleme kuyruğuna uygun değil.
4. **Google Cloud `e2-micro` Always Free:** Yalnızca 1 GB RAM; PostgreSQL + `ffmpeg` + Python
   worker aynı anda bellek sınırına dayanır.

## Karar

Varsayılan kalıcı sunucu yolu **OCI Always Free (Ubuntu 24.04) + Docker Compose + Caddy** olarak
seçildi (`infra/docker-compose.prod.yml`, `infra/Caddyfile`).

**Canlı kurulum notu (2026-12-17):** `eu-frankfurt-1` bölgesinde 3 AD'nin tamamında `A1.Flex`
kapasitesi dolu olduğu için yine Always Free olan **`VM.Standard.E2.1.Micro`** (1/8 OCPU, 1 GB RAM)
+ **2 GB swap** üzerinde kurulum yapıldı. Ücretsiz alan adı için hesap gerektirmeyen
**`92-5-3-200.sslip.io`** ile Caddy otomatik Let's Encrypt HTTPS sertifikası alır (istenirse ileride
DuckDNS veya özel alan adına tek satırla geçilebilir).

## Sonuçlar

- Aylık barındırma maliyeti **0 \$** (yalnızca AI API kullanımı ücretsiz kota dışına çıkarsa maliyet
  oluşur; `MONTHLY_BUDGET_USD` ile sınırlıdır).
- `api` servisi doğrudan internete açılmaz; yalnızca Caddy (80/443) üzerinden HTTPS ile erişilir.
- `Caddyfile` 512 MB gövde sınırına izin verir, böylece uzun ders kayıtlarının içe aktarımı
  (`/import`) kesilmez.
- 1 GB RAM yeterli: yazıya dökme ve dil modeli bulut API'lerinde çalışır, sunucuda yalnızca
  PostgreSQL, FastAPI, worker ve `ffmpeg` var (ölçüm 2026-12-17: ~380 MB kullanılan, ~340 MB swap).
  Uzun kayıtlarda `ffmpeg` 1/8 OCPU ile yavaş olabilir; A1.Flex kapasitesi açılınca oraya taşınır.
- Gece veritabanı yedeği `infra/cron.example`'daki `pg_dump` satırlarıyla alınır (uygulama koduna
  bağlı değil); 9.4 yazılınca `app.cli backup/cleanup`'a geçilecek.
- Aynı `docker-compose.prod.yml` herhangi bir Linux VPS'te birebir çalışır; alternatif yollar
  (ev bilgisayarı + Tailscale) 9.6'da `docs/USER_GUIDE.md`'ye kısa not olarak girecek.
