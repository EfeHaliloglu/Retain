import { CLIP_DURATION_MS, CLIP_LEAD_MS, firstSourceMs, resolveClip, type LocalSegment } from './clip';

describe('firstSourceMs', () => {
  const starts = [0, 4_200, 11_500, 35_000];

  it('ilk döküm parçasının başlangıç zamanını döner', () => {
    expect(firstSourceMs(['s002', 's003'], starts)).toBe(11_500);
  });

  it('tahta ve not kimliklerini atlayıp ilk sNNN parçasını bulur', () => {
    expect(firstSourceMs(['b1', 'n2', 's001'], starts)).toBe(4_200);
  });

  it('yalnızca tahta/not veya sınır dışı kimlik varsa null döner', () => {
    expect(firstSourceMs(['b1', 'n1'], starts)).toBeNull();
    expect(firstSourceMs(['s999'], starts)).toBeNull();
    expect(firstSourceMs([], starts)).toBeNull();
  });
});

describe('resolveClip', () => {
  it('tek içe aktarılan dosyada (durationMs=0) 2 sn öncesinden 15 sn çözer', () => {
    const segs: LocalSegment[] = [{ seq: 0, uri: 'file:///imports/s1.m4a', offsetMs: 0, durationMs: 0 }];
    expect(resolveClip(segs, 42_000)).toEqual({
      uri: 'file:///imports/s1.m4a',
      seekMs: 42_000 - CLIP_LEAD_MS,
      durationMs: CLIP_DURATION_MS,
      sessionStartMs: 40_000,
    });
  });

  it('başlangıç 2 saniyeden küçükse 0 ms’ye sabitler', () => {
    const segs: LocalSegment[] = [{ seq: 0, uri: 'file:///a.m4a', offsetMs: 0, durationMs: 0 }];
    expect(resolveClip(segs, 800)).toEqual({
      uri: 'file:///a.m4a',
      seekMs: 0,
      durationMs: CLIP_DURATION_MS,
      sessionStartMs: 0,
    });
  });

  it('çok parçalı kayıtta offsetMs’e göre doğru parçayı ve yerel konumu seçer', () => {
    const segs: LocalSegment[] = [
      { seq: 0, uri: 'file:///seg0.aac', offsetMs: 0, durationMs: 300_000 },
      { seq: 1, uri: 'file:///seg1.aac', offsetMs: 300_000, durationMs: 300_000 },
      { seq: 2, uri: 'file:///seg2.aac', offsetMs: 600_000, durationMs: 180_000 },
    ];
    // 312_000 - 2_000 = 310_000 -> seg1 içinde 10_000 ms
    expect(resolveClip(segs, 312_000)).toEqual({
      uri: 'file:///seg1.aac',
      seekMs: 10_000,
      durationMs: 15_000,
      sessionStartMs: 310_000,
    });
  });

  it('2 sn geri sarınca önceki parçaya geçerse önceki parçayı seçer', () => {
    const segs: LocalSegment[] = [
      { seq: 0, uri: 'file:///seg0.aac', offsetMs: 0, durationMs: 300_000 },
      { seq: 1, uri: 'file:///seg1.aac', offsetMs: 300_000, durationMs: 300_000 },
    ];
    // 301_000 - 2_000 = 299_000 -> seg0'ın son 1 saniyesi
    expect(resolveClip(segs, 301_000)).toEqual({
      uri: 'file:///seg0.aac',
      seekMs: 299_000,
      durationMs: 1_000,
      sessionStartMs: 299_000,
    });
  });

  it('leadMs: 0 ile döküm satırından tam başlangıç anını açar', () => {
    const segs: LocalSegment[] = [{ seq: 0, uri: 'file:///a.m4a', offsetMs: 0, durationMs: 0 }];
    expect(resolveClip(segs, 15_500, { leadMs: 0 })).toEqual({
      uri: 'file:///a.m4a',
      seekMs: 15_500,
      durationMs: 15_000,
      sessionStartMs: 15_500,
    });
  });

  it('boş parça listesi veya negatif hedef için null döner', () => {
    expect(resolveClip([], 10_000)).toBeNull();
    expect(resolveClip([{ seq: 0, uri: 'file:///a.m4a', offsetMs: 0, durationMs: 0 }], -1)).toBeNull();
  });
});
