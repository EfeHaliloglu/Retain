# Retain Kullanım ve Kurulum Kılavuzu

Bu rehber, Retain sunucusunu ücretsiz bir uzak VPS üzerinde HTTPS ile ayağa kaldırmayı, Android
telefonuna APK kurup eşleştirmeyi, yedek almayı ve sorunsuz güncellemeyi adım adım anlatır.

---

## 1. Ücretsiz Uzak Sunucu Kurulumu (Oracle Cloud Always Free + Caddy)

Retain tek kullanıcılıdır ve **Oracle Cloud Infrastructure (OCI) Always Free Ampere A1** (ARM64)
katmanında aylık **0 \$** maliyetle 7/24 çalışır (ADR-005). Aynı adımlar herhangi bir Ubuntu 24.04
VPS'te de geçerlidir.

### 1.1 Sunucuyu oluşturma

1. Oracle Cloud hesabı aç ve **Compute → Instances → Create Instance** ekranına gir.
2. **Image:** Ubuntu 24.04 (Minimal veya Standard).
3. **Shape:** `VM.Standard.A1.Flex` (Always Free) — **2 OCPU, 12 GB RAM** (veya en çok 4 OCPU / 24 GB RAM) ve 50–100 GB boot volume seç.
4. SSH anahtarını indirip sakla, makineyi oluştur ve **Public IPv4** adresini not et.
5. **Güvenlik duvarı (Ingress Rules):** OCI konsolunda VCN → Subnet → Security List → **Add Ingress Rules** ile `0.0.0.0/0` kaynağından **TCP 80** ve **TCP 443** portlarını aç.

### 1.2 Ücretsiz alan adı (DuckDNS)

Sürüm APK'sı güvenlik gereği yalnızca `https://` adresine bağlanır.

1. [duckdns.org](https://www.duckdns.org) adresine giriş yap.
2. Yeni bir alt alan adı oluştur (ör. `retain-efe.duckdns.org`) ve IP alanına VPS'inin **Public IPv4** adresini yazıp kaydet.

### 1.3 Sunucuda Docker ve Retain kurulumu

SSH ile sunucuya bağlan:

```bash
ssh -i <anahtar.key> ubuntu@<SUNUCU_IP>
```

Docker'ı kur ve Ubuntu güvenlik duvarında 80/443 portlarını aç:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# OCI Ubuntu imajında iptables varsayılan olarak 80/443'ü kapatabilir:
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true
```

Repoyu indir:

```bash
sudo mkdir -p /opt/Retain && sudo chown $USER:$USER /opt/Retain
git clone https://github.com/EfeHaliloglu/Retain.git /opt/Retain
cd /opt/Retain
```

---

## 2. API Anahtarlarını Alma ve `infra/.env` Hazırlama

API anahtarları **asla APK'ya girmez**; yalnızca sunucudaki `infra/.env` dosyasında durur.

- **Groq (`GROQ_API_KEY`, zorunlu — ses dökümü):** [console.groq.com](https://console.groq.com) → API Keys → Create API Key.
- **Google Gemini (`GEMINI_API_KEY`, varsayılan dil modeli — ücretsiz katman):** [aistudio.google.com/apikey](https://aistudio.google.com/apikey) → Create API Key.
- **Anthropic (`ANTHROPIC_API_KEY`, isteğe bağlı ücretli yedek):** [console.anthropic.com](https://console.anthropic.com).

`infra/.env` dosyasını oluştur:

```bash
cat > /opt/Retain/infra/.env <<'EOF'
APP_ENV=production
RETAIN_DOMAIN=retain-efe.duckdns.org
PUBLIC_BASE_URL=https://retain-efe.duckdns.org

POSTGRES_PASSWORD=BURAYA_GUCLU_BIR_PAROLA_YAZ

STT_PROVIDER=groq
GROQ_API_KEY=gsk_...

LLM_PROVIDER=gemini
GEMINI_API_KEY=AIza...

MONTHLY_BUDGET_USD=10.0
AUDIO_RETENTION_DAYS=7
EOF
chmod 600 /opt/Retain/infra/.env
```

Sunucuyu başlat (Caddy otomatik olarak ücretsiz Let's Encrypt HTTPS sertifikası alır):

```bash
cd /opt/Retain
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml up -d --build
```

Sağlık kontrolü:

```bash
curl -s https://retain-efe.duckdns.org/v1/health
```

`{"status":"ok",...}` dönüyorsa sunucu hazırdır.

> **Alternatif (ev bilgisayarı + Tailscale):** Ev bilgisayarında çalıştırmak istersen
> `docker compose -f infra/docker-compose.yml up -d --build` ardından `tailscale serve --bg 8000`
> ile `https://<bilgisayar>.ts.net` adresi alabilirsin.

---

## 3. Telefonla Eşleştirme

Sunucuda eşleştirme QR kodu üret:

```bash
cd /opt/Retain
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec api \
  python -m app.cli pair --name "Galaxy S24" --show-token
```

1. Telefonda Retain uygulamasını aç.
2. **"QR kodu tara"** ile terminaldeki QR kodunu okut (veya **"Adresi elle gir"** ile `https://retain-efe.duckdns.org` ve verilen token'ı yapıştır).
3. Eşleştirme tamamlandıktan sonra sunucuda oluşan `pair.png` dosyasını sil (gizli token içerir).

Cihaz listesini görmek veya kaybolan bir cihazı iptal etmek için:

```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec api python -m app.cli devices
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec api python -m app.cli revoke <DEVICE_ID>
```

---

## 4. APK Üretme, İmzalama ve Telefona Kurma

### 4.1 APK derleme

- **Yol A — EAS Build (en kolayı, yerel Android SDK gerekmez):**
  ```bash
  cd apps/mobile
  npx eas-cli build --platform android --profile preview
  ```
  Derleme bitince EAS indirme bağlantısı verir. İmzalama anahtarını EAS saklar.
- **Yol B — Yerel sürüm imzalama (`plugins/withReleaseSigning.js`):**
  1. Bir kez keystore oluştur:
     ```bash
     keytool -genkeypair -v -storetype PKCS12 -keystore retain-release.keystore \
       -alias retain -keyalg RSA -keysize 2048 -validity 10000
     ```
  2. **Keystore'u hemen yedekle** (şifre yöneticisi / şifreli bulut). Kaybolursa yeni sürümler eskisinin üzerine kurulamaz.
  3. Ortam değişkenlerini verip derle (varsayılan evrensel APK; yalnızca `arm64-v8a` için `RETAIN_ARCH=arm64` ekle):
     ```bash
     export RETAIN_KEYSTORE_PATH=/tam/yol/retain-release.keystore
     export RETAIN_KEYSTORE_PASSWORD=...
     export RETAIN_KEY_ALIAS=retain
     export RETAIN_KEY_PASSWORD=...
     npx expo prebuild --platform android --clean
     cd android && ./gradlew assembleRelease
     ```

### 4.2 Telefona kurulum (Samsung Galaxy S24 / Android)

1. APK dosyasını telefona indir ve İndirilenler'den dokun.
2. **"Bilinmeyen uygulamaları yükle"** sorulursa tarayıcıya izin ver: Ayarlar → Uygulamalar → Chrome → Bilinmeyen uygulamaları yükle → **İzin ver**.
3. Kurulum engellenirse **Otomatik Engelleyici (Auto Blocker)** açıktır: Ayarlar → Güvenlik ve gizlilik → Otomatik Engelleyici → **Kapalı** (kurulumdan sonra yeniden açılabilir).
4. Play Protect uyarı verirse **"Yine de yükle"**yi seç.

### 4.3 Güncelleme (veri kaybı olmadan)

- Yeni sürüm **aynı keystore** ve daha yüksek `versionCode` (`apps/mobile/app.config.ts`) ile derlendiğinde eski sürümün üzerine doğrudan kurulur; yerel veritabanı ve tekrar geçmişi korunur.

---

## 5. Pil Ayarları (Kayıt ve Hatırlatmalar İçin)

Android üreticilerinin arka plan kısıtlamaları uzun kayıtları ve tam saatli bildirimleri durdurabilir:

- **Samsung (One UI):**
  1. Ayarlar → Pil → Arka plan kullanım sınırları → **Hiç uyumayan uygulamalar** → **Retain**'i ekle.
  2. Ayarlar → Uygulamalar → Retain → Pil → **Kısıtlanmamış**.
- **Diğer Android cihazlar (Xiaomi, Oppo, Pixel vb.):**
  - Uygulama bilgileri → Pil → **Kısıtlanmamış** / **Otomatik başlatmaya izin ver**.

---

## 6. Yedekleme ve Geri Yükleme

### 6.1 Tekrar geçmişi yedeği (telefondan sunucuya)

- Uygulama, FSRS kart çalışma durumunu, tekrar geçmişini, test denemelerini ve ders programını **günde bir kez** kendiliğinden sunucuna yedekler (`PUT /v1/backup/review-state`).
- İstediğin zaman **Ayarlar → Tekrar geçmişi yedeği → Şimdi yedekle** diyebilirsin.
- Uygulamayı silip yeniden kurduğunda (veya yeni telefona geçtiğinde):
  1. Önce sunucunla yeniden eşleştir (dersler, oturumlar ve kartlar sunucudan otomatik iner).
  2. **Ayarlar → Tekrar geçmişi yedeği → Yedekten geri yükle**'ye dokun. Bütün FSRS tekrar geçmişin geri gelir.

### 6.2 Sunucu yedeği ve otomatik temizlik

Sunucuda elle yedek almak ve eski ses dosyalarını temizlemek için:

```bash
cd /opt/Retain
# Veritabanı (pg_dump) + depolama (storage.tar.gz) yedeği:
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec api \
  python -m app.cli backup --out /data/storage/backups/manual

# Saklama süresi (AUDIO_RETENTION_DAYS) dolmuş eski ses dosyalarını temizle:
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml exec api \
  python -m app.cli cleanup
```

Otomatik günlük cron kurulumu için `infra/cron.example` dosyasındaki satırları sunucuda `crontab -e`
içine ekleyebilirsin.
