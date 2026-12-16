/**
 * Tam metin arama (Faz 7.8, ADR-004): kartlar, tanımlar, döküm, oturum başlığı ve özeti FTS5
 * üzerinde. SQLite'ın katlaması Türkçe i'leri bilmediği için metin dizine `foldTr` ile katlanmış
 * girer, sorgu da aynı katlamadan geçer; böylece "IŞIK", "Işık", "ışık" aynı. Her kelime önek
 * olarak aranır ve hepsi geçmeli ("kilo birim" → "kilogram … birimi").
 *
 * Dizin tetikleyiciyle değil JS'ten tutulur (tetikleyici `foldTr`'ı çağıramaz): `refreshIndex`
 * her oturumun içerik imzasını (`search_meta.sig`) hesaplar, değişen oturumu baştan yazar,
 * silinmiş oturumu dizinden çıkarır. Arama ekranı her sorgudan önce çağırır; değişmemiş oturumlar
 * için yalnızca imza sorgusu çalışır.
 */
import { sql } from 'drizzle-orm';

import { atomic } from '@/db/atomic';
import type { AnyDb } from '@/features/sync/apply';
import { foldTr } from '@/lib/case';

export type HitKind = 'session' | 'card' | 'concept' | 'seg';

export type Hit = {
  kind: HitKind;
  /** Kart ya da kavram kimliği; döküm satırında segment sırası; oturumda oturum kimliği. */
  ref: string;
  sessionId: string;
  /** Döküm satırının başlangıcı (ms); diğerlerinde `null`. */
  atMs: number | null;
  /** Eşleşmenin çevresinden kısa, asıl yazımıyla metin. */
  snippet: string;
};

const STUDYABLE = sql`('active', 'needs_review')`;

/**
 * Oturum başına içerik imzası: oturum, özet, kartlar (yerel düzenleme `version`/`updated_at`
 * değiştirir), kavramlar ve döküm (`package_seq` ile gelir, satır sayısı da katılır).
 */
const SIGNATURES = sql`
  select s.id,
    s.change_seq || ':' || coalesce(s.package_seq, '') || ':' || coalesce(s.title, '')
    || ':' || coalesce((select change_seq from summaries where session_id = s.id), '')
    || ':' || (select count(*) || '/' || coalesce(max(updated_at), 0) || '/' || coalesce(sum(version), 0)
               || '/' || coalesce(sum(status in ${STUDYABLE}), 0) from cards where session_id = s.id)
    || ':' || (select count(*) || '/' || coalesce(max(change_seq), 0) from concepts where session_id = s.id)
    || ':' || (select count(*) from transcript_segs where session_id = s.id)
  from sessions s`;

type Row = [body: string, kind: HitKind, ref: string, atMs: number | null];

async function rowsFor(db: AnyDb, sessionId: string): Promise<Row[]> {
  const out: Row[] = [];
  const [session] = await db.values<[string | null, string | null, string | null]>(
    sql`select s.title, m.title, m.tldr from sessions s left join summaries m on m.session_id = s.id
        where s.id = ${sessionId}`,
  );
  if (session) {
    const text = [...new Set(session.filter((x): x is string => !!x?.trim()))].join('\n');
    if (text) out.push([text, 'session', sessionId, null]);
  }
  const cards = await db.values<[string, string, string, string | null]>(
    sql`select id, front, back, extra from cards where session_id = ${sessionId} and status in ${STUDYABLE}`,
  );
  for (const [id, front, back, extra] of cards) {
    out.push([[front, back, extra].filter(Boolean).join('\n'), 'card', id, null]);
  }
  const concepts = await db.values<[string, string, string, string | null]>(
    sql`select id, term, definition, example from concepts where session_id = ${sessionId}`,
  );
  for (const [id, term, def, example] of concepts) {
    out.push([[term, def, example].filter(Boolean).join('\n'), 'concept', id, null]);
  }
  const segs = await db.values<[number, number, string]>(
    sql`select idx, start_ms, text from transcript_segs where session_id = ${sessionId} order by start_ms`,
  );
  for (const [idx, start, text] of segs) out.push([text, 'seg', String(idx), Number(start)]);
  return out;
}

/** Değişen oturumları yeniden dizinler; dönüş: yeniden yazılan oturum sayısı. */
export async function refreshIndex(db: AnyDb): Promise<number> {
  const current = new Map(
    (await db.values<[string, string]>(SIGNATURES)).map(([id, sig]) => [String(id), String(sig)]),
  );
  const stored = new Map(
    (await db.values<[string, string]>(sql`select session_id, sig from search_meta`)).map(([id, sig]) => [
      String(id),
      String(sig),
    ]),
  );
  const stale = [...current].filter(([id, sig]) => stored.get(id) !== sig).map(([id]) => id);
  const gone = [...stored.keys()].filter((id) => !current.has(id));
  if (!stale.length && !gone.length) return 0;

  // Okumalar işlemden önce: expo-sqlite'ta açık işlem sırasında başka sorgu beklemesin.
  const fresh = await Promise.all(stale.map(async (id) => [id, await rowsFor(db, id)] as const));
  await atomic(db, async (tx) => {
    for (const id of [...stale, ...gone]) {
      await tx.run(sql`delete from search_fts where session_id = ${id}`);
      await tx.run(sql`delete from search_meta where session_id = ${id}`);
    }
    for (const [id, rows] of fresh) {
      for (const [raw, kind, ref, atMs] of rows) {
        await tx.run(
          sql`insert into search_fts (body, raw, kind, ref, session_id, at_ms)
              values (${foldTr(raw)}, ${raw}, ${kind}, ${ref}, ${id}, ${atMs})`,
        );
      }
      await tx.run(sql`insert into search_meta (session_id, sig) values (${id}, ${current.get(id)!})`);
    }
  });
  return stale.length;
}

/** Sorgu kelimeleri (katlanmış); FTS5 sözdizimindeki işaretler kelimeyi bölmez, atılır. */
export function queryTerms(query: string): string[] {
  return foldTr(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** `"kelime"*` önekleri, hepsi geçmeli. Kelime yoksa `null`. */
export function ftsQuery(terms: readonly string[]): string | null {
  if (!terms.length) return null;
  return terms.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' ');
}

/** Eşleşen ilk kelimenin çevresinden asıl yazımla kısa parça. */
export function snippet(raw: string, terms: readonly string[], width = 90): string {
  const flat = raw.replace(/\s+/g, ' ').trim();
  const folded = foldTr(flat);
  // `foldTr` uzunluğu korumazsa (nadir harfler) baştan gösterilir.
  const aligned = folded.length === flat.length;
  let at = -1;
  if (aligned) {
    for (const t of terms) {
      const i = folded.search(new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u'));
      if (i >= 0 && (at < 0 || i < at)) at = i === 0 ? 0 : i + 1;
    }
  }
  if (flat.length <= width) return flat;
  const start = at < 0 ? 0 : Math.max(0, Math.min(at - Math.floor(width / 3), flat.length - width));
  const cut = flat.slice(start, start + width);
  return `${start > 0 ? '…' : ''}${cut.trim()}${start + width < flat.length ? '…' : ''}`;
}

export type SearchOptions = { courseId?: string | null; limit?: number };

/**
 * En iyi eşleşmeler (bm25). `courseId`: o ders; `null`: dersiz oturumlar; verilmezse hepsi.
 */
export async function search(db: AnyDb, query: string, o: SearchOptions = {}): Promise<Hit[]> {
  const terms = queryTerms(query);
  const match = ftsQuery(terms);
  if (!match) return [];
  const course =
    o.courseId === undefined
      ? sql``
      : o.courseId === null
        ? sql`and s.course_id is null`
        : sql`and s.course_id = ${o.courseId}`;
  const rows = await db.values<[string, HitKind, string, string, number | null]>(
    sql`select f.raw, f.kind, f.ref, f.session_id, f.at_ms from search_fts f
        join sessions s on s.id = f.session_id
        where search_fts match ${match} ${course}
        order by bm25(search_fts) limit ${o.limit ?? 30}`,
  );
  return rows.map(([raw, kind, ref, sessionId, atMs]) => ({
    kind,
    ref: String(ref),
    sessionId: String(sessionId),
    atMs: atMs === null ? null : Number(atMs),
    snippet: snippet(String(raw), terms),
  }));
}
