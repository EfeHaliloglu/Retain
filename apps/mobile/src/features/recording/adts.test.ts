import { completeFrames, makeFrame, readHeader } from './adts';

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe('readHeader', () => {
  it('ürettiğimiz çerçevenin başlığını çözer', () => {
    const f = makeFrame(120, 22050, 1);
    expect(readHeader(f, 0)).toEqual({ frameLength: 127, sampleRate: 22050, channels: 1 });
  });
  it('senkron sözcüğü yoksa null döner', () => {
    expect(readHeader(new Uint8Array([0, 1, 2, 3, 4, 5, 6]), 0)).toBeNull();
  });
  it('yarım başlıkta null döner', () => {
    expect(readHeader(makeFrame(10).slice(0, 5), 0)).toBeNull();
  });
});

describe('completeFrames', () => {
  it('tam çerçeveleri sayar ve süreyi hesaplar', () => {
    const buf = concat([makeFrame(100), makeFrame(150), makeFrame(90)]);
    const r = completeFrames(buf);
    expect(r.frames).toBe(3);
    expect(r.bytes).toBe(buf.length);
    expect(r.durationMs).toBeCloseTo((3 * 1024 * 1000) / 22050, 5);
    expect(r.skippedBytes).toBe(0);
  });

  it('yarım kalan son çerçeveyi dahil etmez', () => {
    const a = makeFrame(100);
    const b = makeFrame(100);
    const c = makeFrame(100);
    const buf = concat([a, b, c.slice(0, 50)]);
    const r = completeFrames(buf);
    expect(r.frames).toBe(2);
    expect(r.bytes).toBe(a.length + b.length);
  });

  it('yarım başlığı dahil etmez', () => {
    const a = makeFrame(80);
    const r = completeFrames(concat([a, makeFrame(80).slice(0, 4)]));
    expect(r.frames).toBe(1);
    expect(r.bytes).toBe(a.length);
  });

  it('bozuk baytları atlayıp senkronu yeniden bulur', () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const buf = concat([makeFrame(60), junk, makeFrame(60)]);
    const r = completeFrames(buf);
    expect(r.frames).toBe(2);
    expect(r.skippedBytes).toBe(junk.length);
    expect(r.bytes).toBe(buf.length);
  });

  it('boş tamponda sıfır döner', () => {
    expect(completeFrames(new Uint8Array(0))).toMatchObject({ bytes: 0, frames: 0, durationMs: 0 });
  });

  it('art arda kesimler toplam süreyi korur', () => {
    const frames = Array.from({ length: 50 }, (_, i) => makeFrame(40 + (i % 7) * 13));
    const all = concat(frames);
    // Dosyanın büyüdüğünü taklit et: 3 kesim noktası rastgele baytlarda.
    let consumed = 0;
    let totalFrames = 0;
    for (const end of [333, 1777, all.length]) {
      const r = completeFrames(all.slice(consumed, end));
      consumed += r.bytes;
      totalFrames += r.frames;
    }
    expect(totalFrames).toBe(50);
    expect(consumed).toBe(all.length);
  });
});
