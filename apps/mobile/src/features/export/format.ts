/**
 * Dışa aktarma biçimleri (Faz 7.9): Anki TSV ve Markdown. Saf işlevler; dosya ve paylaşım
 * `share.ts`'te.
 *
 * Anki TSV (Anki 2.1.55+ dosya başlıklarıyla): sütunlar guid, not türü, deste, alan 1, alan 2,
 * etiketler. Not türleri Anki'nin yerleşik adları: "Basic", "Basic (and reversed card)", "Cloze".
 * Boşluk kartının ön yüzü zaten Anki sözdiziminde (`{{c1::…}}`). `guid` kart kimliği: aynı dosya
 * yeniden aktarılınca kopya yerine güncellenir. Alanlar HTML: `& < >` kaçırılır, satır sonu `<br>`,
 * sekme boşluk olur; çift tırnak içeren alan tırnağa alınır (CSV kuralı).
 */
import { hasCloze } from '@/features/study/faces';
import type { Chapter, Formula, Meeting, Sourced } from '@/features/session/view';

export type ExportCard = {
  id: string;
  type: string;
  front: string;
  back: string;
  extra: string | null;
  courseTitle: string | null;
  sessionTitle: string | null;
  /** Oturumun kayıt zamanı (Unix ms). */
  at: number;
};

const NOTETYPE: Record<string, string> = {
  basic: 'Basic',
  reverse: 'Basic (and reversed card)',
  cloze: 'Cloze',
};

function html(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\t/g, ' ')
    .replace(/\r\n?|\n/g, '<br>');
}

function field(text: string): string {
  return text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Deste ve etiket adlarında Anki'nin ayırıcıları (`::`, boşluk) kullanılmaz. */
function deckPart(name: string): string {
  return name.replace(/::/g, ':').replace(/\s+/g, ' ').trim() || '—';
}

function tag(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[":]/g, '')
    .slice(0, 60);
}

function clozeAnswers(front: string): string[] {
  return [...front.matchAll(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g)].map((m) => m[1]);
}

export type AnkiOptions = { deckRoot: string; noCourse: string; tagRoot: string };

export function ankiTsv(cards: readonly ExportCard[], o: AnkiOptions): string {
  const lines = [
    '#separator:tab',
    '#html:true',
    '#guid column:1',
    '#notetype column:2',
    '#deck column:3',
    '#tags column:6',
  ];
  for (const c of cards) {
    const deck = `${deckPart(o.deckRoot)}::${deckPart(c.courseTitle ?? o.noCourse)}`;
    const tags = [o.tagRoot, c.sessionTitle ? tag(c.sessionTitle) : ''].filter(Boolean).join(' ');
    let notetype = NOTETYPE[c.type] ?? 'Basic';
    let second: string;
    if (notetype === 'Cloze' && hasCloze(c.front)) {
      // Arka yüz cevabın kendisiyse tekrar yazılmaz; Back Extra'ya yalnızca yeni bilgi gider.
      const answers = clozeAnswers(c.front).join(' ').trim();
      const back = c.back.trim() && c.back.trim() !== answers ? c.back : '';
      second = [back, c.extra ?? ''].filter((s) => s.trim()).join('\n\n');
    } else {
      if (notetype === 'Cloze') notetype = 'Basic';
      second = [c.back, c.extra ?? ''].filter((s) => s.trim()).join('\n\n');
    }
    lines.push(
      [c.id, notetype, deck, html(c.front), html(second), tags].map((f) => field(f)).join('\t'),
    );
  }
  return `${lines.join('\n')}\n`;
}

// --- Markdown ---------------------------------------------------------------------------------

export type ExportSession = {
  id: string;
  title: string | null;
  courseTitle: string | null;
  at: number;
  tldr: string | null;
  chapters: Chapter[];
  keyPoints: Sourced[];
  formulas: Formula[];
  meeting: Meeting | null;
  concepts: { term: string; definition: string; example: string | null }[];
  cards: Pick<ExportCard, 'type' | 'front' | 'back' | 'extra'>[];
};

export type MarkdownLabels = {
  untitled: string;
  noCourse: string;
  chapters: string;
  keyPoints: string;
  definitions: string;
  formulas: string;
  decisions: string;
  actions: string;
  openQuestions: string;
  cards: string;
  example: string;
};

function day(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Çok satırlı metni tek satıra indirir (liste maddesi bölünmesin). */
function inline(text: string): string {
  return text.replace(/\r\n?|\n/g, ' ').trim();
}

function cardLine(c: ExportSession['cards'][number]): string[] {
  const front = c.type === 'cloze' ? c.front.replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, '**$1**') : c.front;
  const out = [`- ${inline(front)}`];
  if (c.type !== 'cloze' || !hasCloze(c.front)) out.push(`  - ${inline(c.back)}`);
  if (c.extra?.trim()) out.push(`  - _${inline(c.extra)}_`);
  return out;
}

export function sessionsMarkdown(sessions: readonly ExportSession[], l: MarkdownLabels): string {
  const out: string[] = [];
  let course: string | null | undefined;
  for (const s of sessions) {
    if (s.courseTitle !== course) {
      course = s.courseTitle;
      out.push(`# ${inline(course ?? l.noCourse)}`, '');
    }
    out.push(`## ${inline(s.title ?? l.untitled)}`, '', `_${day(s.at)}_`, '');
    if (s.tldr?.trim()) out.push(`> ${inline(s.tldr)}`, '');
    if (s.chapters.length) {
      out.push(`### ${l.chapters}`, '');
      for (const ch of s.chapters) {
        out.push(`- **${inline(ch.title)}**${ch.summary ? `: ${inline(ch.summary)}` : ''}`);
      }
      out.push('');
    }
    if (s.keyPoints.length) {
      out.push(`### ${l.keyPoints}`, '', ...s.keyPoints.map((k) => `- ${inline(k.text)}`), '');
    }
    if (s.meeting) {
      const m = s.meeting;
      if (m.decisions.length) out.push(`### ${l.decisions}`, '', ...m.decisions.map((d) => `- ${inline(d.text)}`), '');
      if (m.actions.length) {
        out.push(`### ${l.actions}`, '');
        for (const a of m.actions) {
          const meta = [a.owner, a.due].filter(Boolean).join(', ');
          out.push(`- [ ] ${inline(a.task)}${meta ? ` (${meta})` : ''}`);
        }
        out.push('');
      }
      if (m.openQuestions.length) {
        out.push(`### ${l.openQuestions}`, '', ...m.openQuestions.map((q) => `- ${inline(q.text)}`), '');
      }
    }
    if (s.concepts.length) {
      out.push(`### ${l.definitions}`, '');
      for (const c of s.concepts) {
        out.push(`- **${inline(c.term)}**: ${inline(c.definition)}`);
        if (c.example?.trim()) out.push(`  - ${l.example}: ${inline(c.example)}`);
      }
      out.push('');
    }
    if (s.formulas.length) {
      out.push(`### ${l.formulas}`, '');
      for (const f of s.formulas) out.push(`- $${f.latex}$${f.meaning ? `: ${inline(f.meaning)}` : ''}`);
      out.push('');
    }
    if (s.cards.length) out.push(`### ${l.cards}`, '', ...s.cards.flatMap(cardLine), '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

/** Dosya adı: harf, rakam, tire; Türkçe harfler sadeleşir. */
export function fileStem(name: string): string {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', İ: 'I', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', Ö: 'O', Ş: 'S', Ü: 'U' };
  return (
    name
      .replace(/[çğıİöşüÇĞÖŞÜ]/g, (ch) => map[ch])
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'retain'
  );
}
