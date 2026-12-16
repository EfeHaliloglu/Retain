import * as schema from '@/db/schema';
import { createTestDb } from '@/db/test-db';
import type { AnyDb } from '@/features/sync/apply';

import { ankiTsv, fileStem, sessionsMarkdown, type ExportCard, type MarkdownLabels } from './format';
import { loadExportCards, loadExportSessions } from './load';

const T0 = new Date(2026, 11, 10, 9, 0);
const opts = { deckRoot: 'Retain', noCourse: 'Derssiz', tagRoot: 'retain' };
const labels: MarkdownLabels = {
  untitled: 'Adsız oturum',
  noCourse: 'Derssiz',
  chapters: 'Bölümler',
  keyPoints: 'Ana noktalar',
  definitions: 'Tanımlar',
  formulas: 'Formüller',
  decisions: 'Kararlar',
  actions: 'Aksiyonlar',
  openQuestions: 'Açık sorular',
  cards: 'Kartlar',
  example: 'Örnek',
};

const card = (o: Partial<ExportCard>): ExportCard => ({
  id: 'k1',
  type: 'basic',
  front: 'Ön',
  back: 'Arka',
  extra: null,
  courseTitle: 'Fizik 1',
  sessionTitle: 'Ders 1',
  at: T0.getTime(),
  ...o,
});

/** Anki'nin içe aktarıcısının yaptığı gibi: başlıkları atlar, sekmeyle böler, tırnağı çözer. */
function parseTsv(tsv: string): string[][] {
  return tsv
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) =>
      l.split('\t').map((f) => (f.startsWith('"') && f.endsWith('"') ? f.slice(1, -1).replace(/""/g, '"') : f)),
    );
}

describe('Anki TSV', () => {
  test('başlıklar ve temel kart', () => {
    const tsv = ankiTsv([card({})], opts);
    expect(tsv.split('\n').slice(0, 6)).toEqual([
      '#separator:tab',
      '#html:true',
      '#guid column:1',
      '#notetype column:2',
      '#deck column:3',
      '#tags column:6',
    ]);
    expect(parseTsv(tsv)).toEqual([['k1', 'Basic', 'Retain::Fizik 1', 'Ön', 'Arka', 'retain Ders_1']]);
  });

  test('boşluk kartı Cloze olur; cevabı tekrar eden arka yüz Back Extra’ya yazılmaz', () => {
    const [row] = parseTsv(
      ankiTsv([card({ type: 'cloze', front: 'Kütle birimi {{c1::kilogram}}.', back: 'kilogram', extra: 'SI' })], opts),
    );
    expect(row.slice(1, 5)).toEqual(['Cloze', 'Retain::Fizik 1', 'Kütle birimi {{c1::kilogram}}.', 'SI']);
    const [other] = parseTsv(ankiTsv([card({ type: 'cloze', front: 'Boşluksuz', back: 'b' })], opts));
    expect(other[1]).toBe('Basic');
  });

  test('ters kart, HTML kaçışı, satır sonu, sekme ve çift tırnak', () => {
    const [row] = parseTsv(
      ankiTsv(
        [card({ type: 'reverse', front: 'a < b & "c"', back: 'satır 1\nsatır\t2', extra: 'ek', courseTitle: null, sessionTitle: null })],
        opts,
      ),
    );
    expect(row).toEqual([
      'k1',
      'Basic (and reversed card)',
      'Retain::Derssiz',
      'a &lt; b &amp; "c"',
      'satır 1<br>satır 2<br><br>ek',
      'retain',
    ]);
  });

  test('her satırda altı sütun; deste adında :: yok', () => {
    const tsv = ankiTsv([card({ courseTitle: 'A::B', sessionTitle: 'x:y "z"' }), card({ id: 'k2' })], opts);
    const rows = parseTsv(tsv);
    expect(rows.every((r) => r.length === 6)).toBe(true);
    expect(rows[0][2]).toBe('Retain::A:B');
    expect(rows[0][5]).toBe('retain xy_z');
  });
});

test('dosya adı', () => {
  expect(fileStem('Fizik 1: Ölçüm & Birimler')).toBe('Fizik-1-Olcum-Birimler');
  expect(fileStem('???')).toBe('retain');
});

describe('veritabanından', () => {
  let db: AnyDb;
  beforeEach(async () => {
    db = createTestDb().db as unknown as AnyDb;
    await db.insert(schema.courses).values([
      { id: 'c1', title: 'Fizik 1', defaultLang: 'tr', glossary: [], archived: false, createdAt: T0, updatedAt: T0 },
      { id: 'c2', title: 'Kimya', defaultLang: 'tr', glossary: [], archived: false, createdAt: T0, updatedAt: T0 },
    ]);
    const session = (id: string, courseId: string | null, day: number) => ({
      id,
      courseId,
      title: id,
      mode: 'lecture',
      sourceLang: 'tr',
      cardLangMode: 'same',
      status: 'ready' as const,
      recordedAt: new Date(2026, 11, day, 9),
      createdAt: T0,
      updatedAt: T0,
    });
    await db
      .insert(schema.sessions)
      .values([session('s2', 'c1', 12), session('s1', 'c1', 10), session('s3', 'c2', 11), session('s4', null, 9), session('s5', 'c1', 13)]);
    await db.insert(schema.summaries).values({
      sessionId: 's1',
      title: 'Ölçme',
      tldr: 'SI birimleri.',
      chapters: [{ title: 'Giriş', summary: 'Neden ölçeriz', start_id: 's000' }],
      keyPoints: [{ text: 'Yedi temel birim', source_ids: ['s001'] }],
      formulas: [{ latex: 'F=ma', meaning: 'Newton' }],
      meeting: null,
      promptVersion: 'consolidate.v1',
    });
    await db.insert(schema.concepts).values({
      id: 'k-c1',
      sessionId: 's1',
      term: 'Kilogram',
      definition: 'Kütle birimi',
      example: null,
      importance: 3,
      sourceIds: [],
    });
    const c = (id: string, sessionId: string, status = 'active') => ({
      id,
      sessionId,
      type: 'basic',
      front: `ön ${id}`,
      back: `arka ${id}`,
      bloom: 'remember',
      origin: 'ai',
      sourceIds: [],
      status,
      version: 1,
      updatedAt: T0,
    });
    await db
      .insert(schema.cards)
      .values([c('k1', 's1'), c('k2', 's2'), c('k3', 's3'), c('k4', 's4'), c('k5', 's1', 'deleted'), c('k6', 's2', 'needs_review')]);
  });

  test('kartlar: ders adı, sonra zaman sırası; dersiz sonda; silinmiş yok', async () => {
    const all = await loadExportCards(db, { kind: 'all' });
    expect(all.map((x) => x.id)).toEqual(['k1', 'k2', 'k6', 'k3', 'k4']);
    expect(all[0]).toMatchObject({ courseTitle: 'Fizik 1', sessionTitle: 's1' });
    const course = await loadExportCards(db, { kind: 'course', id: 'c1' });
    expect(course.map((x) => x.id)).toEqual(['k1', 'k2', 'k6']);
  });

  test('Markdown: özet, tanım, formül ve kartlar; boş oturum yok', async () => {
    const sessions = await loadExportSessions(db, { kind: 'course', id: 'c1' });
    expect(sessions.map((s) => s.id)).toEqual(['s1', 's2']);
    const md = sessionsMarkdown(sessions, labels);
    expect(md).toContain('# Fizik 1\n\n## Ölçme\n\n_2026-12-10_\n\n> SI birimleri.');
    expect(md).toContain('### Bölümler\n\n- **Giriş**: Neden ölçeriz');
    expect(md).toContain('### Tanımlar\n\n- **Kilogram**: Kütle birimi');
    expect(md).toContain('- $F=ma$: Newton');
    expect(md).toContain('### Kartlar\n\n- ön k1\n  - arka k1');
    expect(md).not.toContain('k5');
    const all = sessionsMarkdown(await loadExportSessions(db, { kind: 'all' }), labels);
    expect(all.indexOf('# Kimya')).toBeGreaterThan(all.indexOf('# Fizik 1'));
    expect(all.indexOf('# Derssiz')).toBeGreaterThan(all.indexOf('# Kimya'));
  });

  test('Markdown: boşluk kartında cevap kalın, ayrı arka yüz yok', () => {
    const md = sessionsMarkdown(
      [
        {
          id: 'x',
          title: null,
          courseTitle: null,
          at: T0.getTime(),
          tldr: null,
          chapters: [],
          keyPoints: [],
          formulas: [],
          meeting: null,
          concepts: [],
          cards: [{ type: 'cloze', front: 'Birim {{c1::kg::kütle}}', back: 'kg', extra: null }],
        },
      ],
      labels,
    );
    expect(md).toBe('# Derssiz\n\n## Adsız oturum\n\n_2026-12-10_\n\n### Kartlar\n\n- Birim **kg**\n');
  });
});
