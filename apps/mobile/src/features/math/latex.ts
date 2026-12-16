/**
 * Yerel KaTeX formül ayrıştırıcı ve HTML üretici (Faz 7.10).
 *
 * - Ağ bağlantısı veya CDN kullanmaz: `katex.renderToString(..., { output: 'mathml' })` ile
 *   tarayıcının yerel MathML motorunu kullanır (Android WebView Chromium 109+ yerel destekler).
 * - Düz metin parçaları XSS'e karşı kaçışlanır (`escapeHtml`).
 * - Para tutarları (`$100`, `$5 - $10`) formül sanılmaz: satır içi `$...$` için açılış `$`
 *   ardından boşluk gelmemeli, kapanış `$` öncesinde boşluk olmamalı ve yalnızca rakam/para
 *   biçimi olmamalıdır.
 */
import katex from 'katex';

import { color } from '@/design/tokens';

export type MathPart =
  | { kind: 'text'; value: string }
  | { kind: 'inline'; latex: string }
  | { kind: 'display'; latex: string };

// Desteklenen sınırlayıcılar: $$...$$, \[...\], \(...\), ve güvenli $...$
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g;

/** Yalnızca para/sayı gibi görünen parçaları (`100`, `5.50`) satır içi formül sayma. */
function looksLikeCurrency(inner: string): boolean {
  return /^\d[\d.,\s]*$/.test(inner.trim());
}

/** Metni düz metin ve LaTeX parçalarına böler. */
export function splitMath(text: string): MathPart[] {
  if (!text) return [];
  const out: MathPart[] = [];
  let last = 0;
  MATH_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = MATH_RE.exec(text)) !== null) {
    const [full, dd, br, par, single] = m;
    const isSingle = single !== undefined;
    if (isSingle && looksLikeCurrency(single)) continue;

    if (m.index > last) {
      out.push({ kind: 'text', value: text.slice(last, m.index) });
    }
    if (dd !== undefined) {
      out.push({ kind: 'display', latex: dd.trim() });
    } else if (br !== undefined) {
      out.push({ kind: 'display', latex: br.trim() });
    } else if (par !== undefined) {
      out.push({ kind: 'inline', latex: par.trim() });
    } else if (single !== undefined) {
      out.push({ kind: 'inline', latex: single.trim() });
    }
    last = m.index + full.length;
  }

  if (last < text.length) {
    out.push({ kind: 'text', value: text.slice(last) });
  }
  return out;
}

/** Metinde en az bir LaTeX formülü var mı? WebView yalnızca bu `true` ise yüklenir. */
export function hasLatex(text: string): boolean {
  if (!text) return false;
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) return false;
  return splitMath(text).some((p) => p.kind !== 'text');
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOne(latex: string, displayMode: boolean): string {
  return katex.renderToString(latex, {
    output: 'mathml',
    displayMode,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
  });
}

export type RenderHtmlOptions = {
  /** `true` ise metnin tamamı doğrudan blok LaTeX formülü olarak işlenir (ör. Özet → Formüller). */
  displayOnly?: boolean;
  fontSize?: number;
  lineHeight?: number;
  textColor?: string;
  backgroundColor?: string;
  align?: 'left' | 'center';
};

/**
 * WebView için eksiksiz, dış kaynaksız HTML belgesi üretir.
 * İçerik yüksekliği değişince `window.ReactNativeWebView.postMessage` ile yüksekliği (px) bildirir.
 */
export function renderLatexHtml(text: string, opts: RenderHtmlOptions = {}): string {
  const fontSize = opts.fontSize ?? 17;
  const lineHeight = opts.lineHeight ?? Math.round(fontSize * 1.55);
  const textColor = opts.textColor ?? color.chalk;
  const backgroundColor = opts.backgroundColor ?? 'transparent';
  const align = opts.align ?? 'left';

  let body: string;
  if (opts.displayOnly) {
    const cleaned = text.trim().replace(/^\$\$|\$\$$/g, '').replace(/^\\\[|\\\]$/g, '').trim();
    body = `<div class="block">${renderOne(cleaned, true)}</div>`;
  } else {
    body = splitMath(text)
      .map((p) => {
        if (p.kind === 'text') return escapeHtml(p.value).replace(/\n/g, '<br/>');
        if (p.kind === 'display') return `<div class="block">${renderOne(p.latex, true)}</div>`;
        return `<span class="inline">${renderOne(p.latex, false)}</span>`;
      })
      .join('');
  }

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: ${backgroundColor};
    color: ${textColor};
    font-family: Georgia, "Noto Serif", serif;
    font-size: ${fontSize}px;
    line-height: ${lineHeight}px;
    text-align: ${align};
    overflow-x: auto;
    -webkit-text-size-adjust: none;
  }
  #root { padding: 2px 0; }
  .block { margin: 6px 0; overflow-x: auto; text-align: ${align}; }
  .inline { display: inline; }
  math { font-size: 1.05em; color: ${textColor}; }
  .katex-error { color: ${color.lamp}; font-family: monospace; }
</style>
</head>
<body>
<div id="root">${body}</div>
<script>
  (function () {
    function send() {
      var el = document.getElementById('root');
      if (!el || !window.ReactNativeWebView) return;
      var h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) window.ReactNativeWebView.postMessage(String(h));
    }
    send();
    window.addEventListener('load', send);
    if (window.ResizeObserver) {
      new ResizeObserver(send).observe(document.getElementById('root'));
    }
  })();
</script>
</body>
</html>`;
}
