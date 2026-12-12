# ADR-003: Varsayılan dil modeli sağlayıcısı

- **Tarih:** 2026-12-13
- **Durum:** kabul edildi (geçici; Claude karşılaştırması anahtar gelince yapılacak)

## Bağlam

README §5.1 iki sağlayıcı tanımlar: `anthropic` (Claude, ücretli) ve `gemini` (Google AI Studio, ücretsiz katman). Kullanıcı bir Gemini API anahtarı verdi; Claude API anahtarı yok. Faz 0 keşfinde `gemini-4-hydrogen`, Interactions API ve JSON şemalı yapılandırılmış çıktıyla 4 dakikalık fizik dersi dökümünden:

- 8 kart (12 s): hepsi şemaya uygun, **geçersiz atıf 0**, Bloom dağılımı 4/3/1 (hatırlama/anlama/uygulama), içerik doğru ve Türkçe.
- 4 soru (145 s): şemaya uygun, geçersiz atıf 0, çoktan seçmelilerde tam 4 seçenek.

`strict_schema()` yardımcısı Pydantic şemasındaki `anyOf[X, null]` yapısını `type: [X, "null"]`'a çevirdi ve her nesneye `additionalProperties: false` ekledi; Gemini bunu sorunsuz kabul etti.

## Karar

Varsayılan `LLM_PROVIDER=gemini`, `LLM_MODEL_SMART=gemini-4-hydrogen`. İstekler `store=False` ile gönderilir (Interactions API varsayılan olarak saklar; ücretsiz katmanda 1 gün). `anthropic` adaptörü Faz 2'de aynı arayüzle yazılır ve aynı fixture testlerinden geçer.

## Sonuçlar

- Uygulama ilk aşamada sıfır yapay zekâ maliyetiyle çalışır (Groq ücretsiz katmanı + Gemini ücretsiz katmanı).
- Ücretsiz katmanda gönderilen içerik Google tarafından ürün geliştirmede kullanılabilir; kullanıcı bunu biliyor (README §11.1).
- Test üretimindeki 145 s'lik gecikme ücretsiz katman kuyruğundan olabilir; Faz 2'de ölçülür. Gecikme sorun olursa test üretimi `LLM_MODEL_FAST` ile denenir.
- Kullanıcı bir Claude anahtarı eklerse Milestones 0.14–0.15'teki kör karşılaştırma yapılır ve bu ADR güncellenir.
