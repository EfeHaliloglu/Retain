import { formatBytes, formatClock } from './time';

describe('formatClock', () => {
  it('saat, dakika, saniye biçimler', () => {
    expect(formatClock(0)).toBe('00:00:00');
    expect(formatClock(3_723_000)).toBe('01:02:03');
    expect(formatClock(-5)).toBe('00:00:00');
  });
});

describe('formatBytes', () => {
  it('birimleri seçer', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1_572_864)).toBe('1,5 MB');
  });
});
