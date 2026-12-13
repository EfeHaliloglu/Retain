import { capitalizeTr, foldTr, lowerTr, upperTr } from './case';

test('i/İ ve ı/I', () => {
  expect(upperTr('istanbul ılık')).toBe('İSTANBUL ILIK');
  expect(lowerTr('İSTANBUL ILIK')).toBe('istanbul ılık');
  expect(upperTr('çğöşü')).toBe('ÇĞÖŞÜ');
  expect(lowerTr('ÇĞÖŞÜ')).toBe('çğöşü');
});

test('gidiş dönüş', () => {
  const s = 'Işığın İzmir’deki ağır gölgesi';
  expect(lowerTr(upperTr(s))).toBe(lowerTr(s));
});

test('cümle düzeni', () => {
  expect(capitalizeTr('ilk ders')).toBe('İlk ders');
  expect(capitalizeTr('ışık')).toBe('Işık');
  expect(capitalizeTr('')).toBe('');
});

test('arama katlaması', () => {
  expect(foldTr('IŞIK')).toBe(foldTr('ışık'));
  expect(foldTr('İzmir')).toBe(foldTr('izmir'));
  expect(foldTr('çay')).not.toBe(foldTr('cay'));
});
