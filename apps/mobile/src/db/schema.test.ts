/// <reference types="node" />
/**
 * Üretilen migration gerçek SQLite'ta (Node `node:sqlite`) uygulanır; şemayla tutarlı mı,
 * yabancı anahtarlar ve varsayılanlar çalışıyor mu bakılır.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getTableName, is, Table } from 'drizzle-orm';

import * as schema from './schema';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest ortamında yerleşik modül
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const DIR = join(__dirname, '..', '..', 'drizzle');

function migrated() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const f of readdirSync(DIR).filter((n: string) => n.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(join(DIR, f), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  }
  return db;
}

test('migration şemadaki bütün tabloları kuruyor', () => {
  const db = migrated();
  const inDb = (db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%'").all() as {
    name: string;
  }[])
    .map((r) => r.name)
    // Arama dizini (migration 0005, ADR-004) Drizzle şemasında değil: FTS5 tablosu ve yardımcıları.
    .filter((n) => !n.startsWith('search_'));
  const inSchema = Object.values(schema as Record<string, unknown>)
    .filter((v): v is Table => is(v, Table))
    .map((t) => getTableName(t));
  expect(new Set(inDb)).toEqual(new Set(inSchema));
  expect(inSchema).toHaveLength(20); // README §6.2 + upload_tasks (Faz 4.3) + board_notes (Faz 5.10)
});

test('oturum silinince içeriği de silinir; ders silinince oturum kalır', () => {
  const db = migrated();
  const now = Date.now();
  db.prepare('insert into courses (id, title, default_lang, created_at, updated_at) values (?,?,?,?,?)').run(
    'c1', 'Fizik 1', 'tr', now, now,
  );
  db.prepare(
    `insert into sessions (id, course_id, mode, source_lang, card_lang_mode, status, created_at, updated_at)
     values ('s1','c1','lecture','tr','source','ready',?,?)`,
  ).run(now, now);
  db.prepare(
    `insert into cards (id, session_id, type, front, back, bloom, origin, source_ids, status, version, updated_at)
     values ('k1','s1','basic','Ön','Arka','remember','ai','["s001"]','active',1,?)`,
  ).run(now);
  const card = db.prepare('select local_edit_pending, change_seq from cards').get() as Record<string, number>;
  expect(card).toEqual({ local_edit_pending: 0, change_seq: 0 });
  expect((db.prepare('select glossary, archived from courses').get() as Record<string, unknown>)).toEqual({
    glossary: '[]',
    archived: 0,
  });

  db.prepare('delete from courses where id = ?').run('c1');
  expect(db.prepare('select course_id from sessions').get()).toEqual({ course_id: null });
  db.prepare('delete from sessions where id = ?').run('s1');
  expect(db.prepare('select count(*) n from cards').get()).toEqual({ n: 0 });
});

test('kayıt parçaları oturum içinde sıra numarasıyla tekil', () => {
  const db = migrated();
  const now = Date.now();
  db.prepare(
    `insert into sessions (id, mode, source_lang, card_lang_mode, status, created_at, updated_at)
     values ('s1','lecture','tr','source','recording',?,?)`,
  ).run(now, now);
  const put = db.prepare(
    `insert into recordings (id, session_id, seq, uri, offset_ms, duration_ms, sha256) values (?, 's1', 0, 'f', 0, 1, 'x')`,
  );
  put.run('r1');
  expect(() => put.run('r2')).toThrow(/UNIQUE/);
  expect(db.prepare('select upload_state, attempts from recordings').get()).toEqual({
    upload_state: 'pending',
    attempts: 0,
  });
});
