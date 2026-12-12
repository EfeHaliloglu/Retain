/** Kullanıcıya görünen bütün Türkçe metinler (README §0 kural 7). */
export const tr = {
  spike: {
    title: 'Kayıt testi',
    subtitle: 'Faz 0: ekran kapalıyken uzun kayıt ölçümü',
    strategy: 'Strateji',
    strategyStream: 'Akış (tek dosya, parçalara kesilir)',
    strategyRotate: 'Döndürme (sessizlikte yeni dosya)',
    pace: 'Parça süresi',
    paceFast: 'Hızlı test: 1 dk',
    paceReal: 'Gerçek: 5 dk',
    start: 'Kaydı başlat',
    stop: 'Kaydı bitir',
    elapsed: 'Süre',
    level: 'Seviye',
    segments: 'Parçalar',
    noSegments: 'Henüz parça yok. Kaydı başlat, ekranı kapat, telefonu bir kenara bırak.',
    background: 'arka planda',
    foreground: 'ön planda',
    listen: 'Dinle',
    stopListening: 'Durdur',
    share: 'Sonucu paylaş',
    pastTests: 'Önceki testler',
    shareUnavailable: 'Bu cihazda paylaşım kullanılamıyor.',
    howTo:
      '1. Stratejiyi seç. 2. "Kaydı başlat"a dokun. 3. Ekranı kapat ve 30 dakika bekle. 4. Ekranı aç, "Kaydı bitir"e dokun. 5. "Sonucu paylaş" ile session.json dosyasını gönder.',
  },
} as const;
