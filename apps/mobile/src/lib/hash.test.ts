/// <reference types="node" />
import { createHash } from 'node:crypto';

import { HASH_CHUNK, sha256Hex } from './hash';

function reader(data: Uint8Array) {
  let at = 0;
  return (n: number) => {
    const out = data.subarray(at, at + n);
    at += out.length;
    return out;
  };
}

test('parça parça özet, bütünün özetine eşit', async () => {
  const data = new Uint8Array(HASH_CHUNK * 2 + 12345).map((_, i) => (i * 31) % 251);
  const seen: number[] = [];
  const hex = await sha256Hex(reader(data), (b) => seen.push(b));
  expect(hex).toBe(createHash('sha256').update(data).digest('hex'));
  expect(seen).toEqual([HASH_CHUNK, HASH_CHUNK * 2, data.length]);
});

test('boş dosya', async () => {
  expect(await sha256Hex(reader(new Uint8Array(0)))).toBe(
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
});
