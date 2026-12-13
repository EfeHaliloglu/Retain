/**
 * Yerel SQLite bağlantısı ve açılışta migration (README §6.2). Bağlantı tektir; ekranlar
 * `db`yi `features/*` üzerinden kullanır. Yabancı anahtarlar SQLite'ta bağlantı başına açılır.
 */
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';

import migrations from '../../drizzle/migrations';
import * as schema from './schema';

export const DB_NAME = 'retain.db';

const sqlite = openDatabaseSync(DB_NAME, { enableChangeListener: true });
sqlite.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;

/** Kök düzende çağrılır: `success` olana kadar uygulama veri ekranı açmaz. */
export function useDatabaseMigrations() {
  return useMigrations(db, migrations);
}
