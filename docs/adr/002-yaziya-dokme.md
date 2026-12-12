# ADR-002: Yazıya dökme modeli

- **Tarih:** 2026-12-13
- **Durum:** önerildi (kullanıcının kör değerlendirmesi, Milestones 0.15, bekleniyor)

## Bağlam

`scripts/spike_stt.py` ile `samples/` altındaki Türkçe fizik dersi (Necati Çelik, Temel Fizik 1, Ders 1) üç modelle yazıya döküldü. Önce 4 dakikalık kesit, sonra 54 dakikalık tamamı (telefon biçiminde, 20 MB, tek istek).

| Model | 4 dk: süre | 54 dk: süre | 54 dk: kelime | Gözlem |
|---|---|---|---|---|
| Groq `whisper-large-v3` + terim ipucu (`prompt`) | 2,2 s | 21,7 s | 3 870 | **İpucu metni dökümün içine 11 kez sızdı**, sözlerin ~%22'si kayboldu. |
| Groq `whisper-large-v3` (ipucusuz) | 2,1 s | 14,1 s | 4 971 | İyi. Tahtaya yazarken yavaş dikte edilen cümlelerde bozulma ("Fransa bir m muhafaza edilen silindir platin iridium Ala k"). Tekrar döngüsü yok. |
| Groq `whisper-large-v3-turbo` | 1,3 s | 9,3 s | 4 988 | large-v3 ile neredeyse aynı; aynı yerde aynı bozulma. |
| Gemini `gemini-transcribe-1` (kelime zaman damgası, `custom_vocabulary`) | 133 s | **503 hatası** ("high demand") | – | 4 dk'da en doğru metin ("platin iridyum alaşımının kütlesidir"); ancak 60 kat yavaş ve uzun dosyada hizmet geri çevirdi. |

Maliyet: `whisper-large-v3` saatte 0,111 $ (54 dk ≈ 0,10 $), `turbo` saatte 0,04 $. Groq ücretsiz katmanı bu testlerin hepsini karşıladı. Gemini Transcribe ücretsiz katmanı günde 300 istek.

## Karar

1. **Varsayılan:** Groq `whisper-large-v3`, **`prompt` parametresi olmadan**, segment düzeyinde zaman damgasıyla. Hızlı (54 dk'lık ders 14 s), ucuz, bu testlerde güvenilir.
2. **Whisper'a terim ipucu verilmez.** README S9 "ders sözlüğü" Whisper'ın `prompt`'u yerine (a) `consolidate`/`cards` prompt'larına bağlam olarak ve (b) isteğe bağlı Gemini Transcribe'da `custom_vocabulary` olarak kullanılır.
3. **İkinci sağlayıcı:** `STTProvider` arayüzüne Faz 2'de `gemini` adaptörü (`gemini-transcribe-1`) eklenir; `STT_PROVIDER=gemini` ile seçilir, ayrıca Groq başarısız olursa yedek olarak denenir. Gemini 503 verirse iş kuyrukta geri çekilmeyle tekrar dener.
4. Tahtaya yazarken söylenen bozuk cümlelerin zararı tahta fotoğrafı (§5.9), düşük güven işareti ve `verify` aşamasıyla sınırlanır.

## Sonuçlar

- Bir önceki planın "tek gerçek STT sağlayıcısı" kararı yumuşadı: iki adaptör, tek arayüz. Gerekçe ölçüm: Gemini daha doğru ama şu an yavaş ve kararsız; Groq hızlı ve kararlı.
- Kullanıcı Milestones 0.15'te iki dökümü kör okuyup Gemini'yi açıkça üstün bulursa ve 503'ler Faz 2'de sürmezse varsayılan `gemini` olur; bu ADR güncellenir.
- Telefon segmentleri 5 dakikalık olsa da Groq 20 MB'lık tek dosyayı da işledi; ücretsiz katmandaki 25 MB sınırına kadar içe aktarılan dosyalar bölünmeden de gönderilebilir (yine de §4.5'teki bölme korunur, çünkü 128 kbps'lik 54 dk ≈ 50 MB).
