# Değişiklik Günlüğü (CHANGELOG)

## [0.1.0] — 2026-12-16

### Eklenenler
- **Sunucu ve AI hattı (Faz 1–2):** FastAPI + PostgreSQL + Alembic çekirdeği, cihaz token eşleştirme (`cli pair`), kalıcı iş kuyruğu (`FOR UPDATE SKIP LOCKED`), Groq/Gemini yazıya dökme (ADR-002), Gemini/Anthropic dil modeli (ADR-003), özet/kavram/kart/mini test üretimi ve kaynağa bağlılık doğrulaması (`verify`), aylık bütçe koruması.
- **Tasarım sistemi ve mobil temel (Faz 3–4):** Gündüz göğü / gece zemini tasarım dili (`Anybody` + `Literata`), WCAG AA kontrast denetimi, ufuk geçişi, QR ile eşleştirme, yerel SQLite/Drizzle veritabanı, çevrimdışı yükleme kuyruğu ve ses içe aktarma.
- **Yakalama ve arşiv (Faz 5):** Tahta fotoğrafı, yalnızca not oturumları, toplantı modu, ders programı, arşiv katmanları.
- **Çalışma ve test (Faz 6):** FSRS aralıklı tekrar, kart çevirme ve 4 yönlü kaydırma, mini test (çoktan seçmeli, doğru/yanlış, boşluk doldurma), yanlışları karta çevirme, ders sayfası ve tam zamanlı bildirimler.
- **Zenginleştirme (Faz 7):** Kaynağı dinle (S2, çevrimdışı 15 sn kesit), kart düzenleme ve AI yeniden yazma (S3), Derse sor (S11), karma sınav (S5), çift dilli kartlar (S8), ders sözlüğü (S9), FTS5 tam metin arama (ADR-004), Anki TSV ve Markdown dışa aktarma, yerel KaTeX ile LaTeX gösterimi, maliyet ekranı (S7), Skia Hafıza haritası.
- **Cila ve erişilebilirlik (Faz 8):** Yoğuşma animasyonu, dokunsal geri bildirim ve azaltılmış hareket uyumu, TalkBack kart yüzü okuma, `scripts/make-icons.mjs` ile uygulama simgesi ve adaptive icon katmanları, tasarım incelemesi (`docs/design-review.md`).
- **Yedekleme ve dağıtım (Faz 9):** Tekrar geçmişi sunucu yedeği (`GET/PUT /v1/backup/review-state`, günlük otomatik yedek), `python -m app.cli backup` ve `cleanup`, yerel sürüm imzalama config plugin'i (`plugins/withReleaseSigning.js`).
