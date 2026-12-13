import { classify } from './device-class';

jest.mock('expo-device', () => ({ totalMemory: null }));

const GiB = 1024 ** 3;

test('README §6.9 sınıflandırması', () => {
  expect(classify(2 * GiB, 2)).toBe('low');
  expect(classify(3 * GiB, 2.75)).toBe('low');
  expect(classify(4 * GiB, 3.5)).toBe('low');
  expect(classify(4 * GiB, 2.75)).toBe('normal');
  expect(classify(8 * GiB, 3.5)).toBe('normal'); // Galaxy S24
  expect(classify(null, 4)).toBe('normal');
});
