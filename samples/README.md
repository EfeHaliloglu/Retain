# samples/

Yerel test kayıtları. Bu klasördeki ses dosyaları **git'e girmez** (`.gitignore`) ve hiçbir yerde paylaşılmaz; yalnızca geliştirme sırasında yazıya dökme ve kart üretimini denemek için kullanılır.

| Dosya | İçerik | Kullanım |
|---|---|---|
| `fizik1_ders1_full.m4a` | Necati Çelik, "Temel Fizik 1 (Ders 1): Boyut Analizi", 54:28, YouTube'dan alınan orijinal ses (~50 MB, AAC 128 kbps) | Faz 2 ve Faz 4: `/import` uç noktası (50 MB segment sınırını aşan tek dosya), sunucuda bölme, uçtan uca akış |
| `fizik1_ders1_full_telefon.m4a` | Aynı ders, uygulamanın kayıt biçiminde (AAC, mono, 22 050 Hz, 48 kbps, ~20 MB) | Telefondan gelen segmentleri taklit etmek |
| `fizik1_ders1_sample_4dk.m4a` | 05:00–09:00 arası 4 dakikalık kesit, telefon biçiminde | Faz 0 keşfi (`scripts/spike_stt.py`), `@pytest.mark.live` testleri |

Kaynak: https://www.youtube.com/watch?v=7BvGYUYaqnQ (oynatma listesi: Temel Fizik 1, Necati Çelik)

Notlar:
- Bu kayıt temiz bir stüdyo/ders videosu sesidir. Gerçek sınıfta telefonla alınan kayıt (uzaklık, yankı, öğrenci gürültüsü) daha zordur; Faz 5'te kullanıcının kendi kaydıyla ayrıca test edilir.
- Fizik dersi formül ve birim yoğun olduğu için tahta fotoğrafı ve LaTeX gösterimi (Faz 5, Faz 7) için de iyi bir örnektir; videodan birkaç tahta karesi ekran görüntüsü olarak buraya eklenebilir.
