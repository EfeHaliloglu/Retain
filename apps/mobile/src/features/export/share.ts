/**
 * Dışa aktarma dosyasını yazar ve paylaşım menüsünü açar (Faz 7.9). Dosya önbellek klasörüne
 * yazılır; Android eski dosyaları kendisi temizler.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { db } from '@/db/client';
import type { AnyDb } from '@/features/sync/apply';
import { strings } from '@/i18n';

import { ankiTsv, fileStem, sessionsMarkdown } from './format';
import { loadExportCards, loadExportSessions, type ExportScope } from './load';

export type ExportFormat = 'anki' | 'markdown';
export type ExportResult = 'shared' | 'empty' | 'unavailable';

const t = strings.export;

export async function exportAndShare(
  format: ExportFormat,
  scope: ExportScope,
  name: string,
): Promise<ExportResult> {
  const local = db as unknown as AnyDb;
  let content: string;
  if (format === 'anki') {
    const cards = await loadExportCards(local, scope);
    if (!cards.length) return 'empty';
    content = ankiTsv(cards, { deckRoot: 'Retain', noCourse: t.noCourse, tagRoot: 'retain' });
  } else {
    const sessions = await loadExportSessions(local, scope);
    if (!sessions.length) return 'empty';
    content = sessionsMarkdown(sessions, t.md);
  }
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';

  const ext = format === 'anki' ? 'txt' : 'md';
  const file = new File(Paths.cache, `${fileStem(name)}.${ext}`);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await Sharing.shareAsync(file.uri, {
    mimeType: format === 'anki' ? 'text/plain' : 'text/markdown',
    dialogTitle: format === 'anki' ? t.anki : t.markdown,
  });
  return 'shared';
}
