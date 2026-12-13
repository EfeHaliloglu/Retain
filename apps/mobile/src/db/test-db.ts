/**
 * Yalnızca Jest: gerçek SQLite (Node'un `node:sqlite`'ı) üstünde, migration'ları uygulanmış bir
 * Drizzle veritabanı. Uygulama kodu `expo-sqlite` sürücüsüyle aynı sorguları çalıştırır.
 */
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drizzle } from 'drizzle-orm/sqlite-proxy';

import * as schema from './schema';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest ortamında yerleşik modül
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const DIR = join(__dirname, '..', '..', 'drizzle');

type Param = null | number | bigint | string | Uint8Array;

export function createTestDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  for (const f of readdirSync(DIR)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    for (const stmt of readFileSync(join(DIR, f), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) raw.exec(stmt);
    }
  }
  const db = drizzle(
    async (query, params, method) => {
      const stmt = raw.prepare(query);
      const args = params as Param[];
      if (method === 'run') {
        stmt.run(...args);
        return { rows: [] };
      }
      stmt.setReturnArrays(true);
      if (method === 'get') return { rows: (stmt.get(...args) as unknown[] | undefined) ?? [] };
      return { rows: stmt.all(...args) as unknown as unknown[][] };
    },
    { schema },
  );
  return { db, raw };
}
