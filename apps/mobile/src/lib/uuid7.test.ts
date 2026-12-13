/// <reference types="node" />
import { randomBytes } from 'node:crypto';

import { resetUuid7State, setRandomSource, uuid7, uuid7Time } from './uuid7';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(n) }));

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  resetUuid7State();
  setRandomSource((n) => new Uint8Array(randomBytes(n)));
});

test('biçim, sürüm ve varyant', () => {
  for (let i = 0; i < 200; i++) expect(uuid7()).toMatch(V7);
});

test('zaman damgası geri okunur', () => {
  const ms = Date.UTC(2026, 11, 13, 9, 30);
  expect(uuid7Time(uuid7(ms))).toBe(ms);
});

test('aynı milisaniyede ve saat geri gidince de kesin artan', () => {
  const ids = [];
  for (let i = 0; i < 5000; i++) ids.push(uuid7(1_700_000_000_000)); // 4096 sayacı aşar
  ids.push(uuid7(1_600_000_000_000)); // saat geri gitti
  ids.push(uuid7(1_800_000_000_000));
  const sorted = [...ids].sort();
  expect(sorted).toEqual(ids);
  expect(new Set(ids).size).toBe(ids.length);
});
