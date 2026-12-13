/**
 * Tahta notları için küçük Markdown okuyucu (README §5.9): başlık (`#`), madde (`-`, `*`, `1.`)
 * ve kalın (`**…**`). LaTeX (`$…$`) olduğu gibi kalır; formül çizimi Faz 8'de.
 */
export type Span = { text: string; bold: boolean };
export type MdLine = { kind: 'heading' | 'item' | 'text'; marker: string | null; spans: Span[] };

export function inlineSpans(text: string): Span[] {
  const parts = text.split('**');
  // Kapanmayan `**` düz metin sayılır.
  if (parts.length % 2 === 0) return text ? [{ text, bold: false }] : [];
  return parts.map((p, i) => ({ text: p, bold: i % 2 === 1 })).filter((s) => s.text);
}

export function parseMarkdown(md: string): MdLine[] {
  const out: MdLine[] = [];
  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ kind: 'heading', marker: null, spans: inlineSpans(heading[1]) });
      continue;
    }
    const item = /^([-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      const marker = /^\d/.test(item[1]) ? item[1] : '•';
      out.push({ kind: 'item', marker, spans: inlineSpans(item[2]) });
      continue;
    }
    out.push({ kind: 'text', marker: null, spans: inlineSpans(line) });
  }
  return out;
}
