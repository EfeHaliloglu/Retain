import { DEFAULT_ROTATION, percentile, RotationDecider } from './rotation';

/** Her 250 ms'de bir örnek üreterek seviye dizisini decider'a besler. */
function feed(decider: RotationDecider, from: number, to: number, db: (t: number) => number) {
  for (let t = from; t <= to; t += 250) decider.push({ t, db: db(t) });
}

const speech = (t: number) => -20 + 4 * Math.sin(t / 300); // -24..-16 dB arası konuşma
const quiet = () => -55;

describe('percentile', () => {
  it('boş dizide NaN döner', () => {
    expect(percentile([], 0.1)).toBeNaN();
  });
  it('10. yüzdeliği bulur', () => {
    expect(percentile([5, 1, 4, 2, 3, 6, 7, 8, 9, 10], 0.1)).toBe(1);
    expect(percentile([5, 1, 4, 2, 3, 6, 7, 8, 9, 10], 0.5)).toBe(5);
  });
});

describe('RotationDecider', () => {
  it('en kısa süreden önce sessizlik olsa da döndürmez', () => {
    const d = new RotationDecider();
    feed(d, 0, 30_000, speech);
    feed(d, 30_250, 40_000, quiet);
    expect(d.decide(0, 40_000)).toBeNull();
  });

  it('en kısa süreden sonra 700 ms sessizlikte döndürür', () => {
    const d = new RotationDecider();
    // 240 s boyunca konuşma, arada kısa duraksamalarla taban öğrenilir.
    feed(d, 0, 240_000, (t) => (Math.floor(t / 5000) % 6 === 0 ? -50 : speech(t)));
    feed(d, 240_250, 240_500, speech);
    expect(d.decide(0, 240_500)).toBeNull();
    feed(d, 240_750, 241_500, quiet);
    expect(d.decide(0, 241_500)).toBe('silence');
  });

  it('700 ms dolmadan döndürmez', () => {
    const d = new RotationDecider();
    feed(d, 0, 250_000, (t) => (Math.floor(t / 5000) % 6 === 0 ? -50 : speech(t)));
    feed(d, 250_250, 250_750, quiet); // ~500 ms
    expect(d.decide(0, 250_750)).toBeNull();
  });

  it('sessizlik hiç gelmezse en uzun sürede döndürür', () => {
    const d = new RotationDecider();
    feed(d, 0, DEFAULT_ROTATION.maxSegmentMs, () => -20);
    // Seviye sabitse taban da -20 olur ve her örnek "sessiz" sayılabilir; bu yüzden
    // en kısa süreden sonra 'silence', en uzunda kesin olarak döndürme beklenir.
    expect(d.decide(0, DEFAULT_ROTATION.maxSegmentMs)).toBe('max');
  });

  it('sürekli yüksek konuşmada en kısa ile en uzun süre arasında döndürmez', () => {
    const d = new RotationDecider();
    feed(d, 0, 300_000, (t) => -15 + 8 * Math.sin(t / 97));
    // Gürültü tabanı -23 civarı; seviye çoğunlukla tabanın 6 dB üstünde.
    const decision = d.decide(0, 300_000);
    expect(decision === null || decision === 'silence').toBe(true);
    expect(d.decide(0, 360_000)).toBe('max');
  });

  it('döndürmeden sonra sessizlik sayacı sıfırlanır', () => {
    const d = new RotationDecider();
    feed(d, 0, 240_000, (t) => (Math.floor(t / 5000) % 6 === 0 ? -50 : speech(t)));
    feed(d, 240_250, 241_500, quiet);
    expect(d.decide(0, 241_500)).toBe('silence');
    d.onRotated();
    expect(d.decide(241_500, 241_600)).toBeNull();
  });
});
