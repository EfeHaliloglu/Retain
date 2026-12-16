import { escapeHtml, hasLatex, renderLatexHtml, splitMath } from './latex';

describe('hasLatex ve splitMath', () => {
  it('düz metinde ve para tutarlarında false döner', () => {
    expect(hasLatex('Düz Türkçe metin: ğşüöçı')).toBe(false);
    expect(hasLatex('Fiyatı $100 veya $25.50 olabilir.')).toBe(false);
    expect(hasLatex('Aylık bütçe $5 ve $10 arası.')).toBe(false);
    expect(hasLatex('')).toBe(false);
  });

  it('satır içi ve blok LaTeX sınırlayıcılarını algılar', () => {
    expect(hasLatex('Enerji $E = mc^2$ ile verilir.')).toBe(true);
    expect(hasLatex('$$\\int_0^1 x^2 \\, dx = \\frac{1}{3}$$')).toBe(true);
    expect(hasLatex('Kuvvet \\(F = ma\\) olarak yazılır.')).toBe(true);
    expect(hasLatex('\\[a^2 + b^2 = c^2\\]')).toBe(true);
  });

  it('metni düz metin ve formül parçalarına doğru böler', () => {
    expect(splitMath('İvme $a = \\frac{dv}{dt}$ ve $$F = ma$$')).toEqual([
      { kind: 'text', value: 'İvme ' },
      { kind: 'inline', latex: 'a = \\frac{dv}{dt}' },
      { kind: 'text', value: ' ve ' },
      { kind: 'display', latex: 'F = ma' },
    ]);
  });
});

describe('renderLatexHtml', () => {
  it('KaTeX MathML çıktısı üretir ve CDN linki içermez', () => {
    const html = renderLatexHtml('E = mc^2', { displayOnly: true });
    expect(html).toContain('<math');
    expect(html).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('<link');
    expect(html).not.toContain('<script src=');
  });

  it('düz metin içindeki HTML karakterlerini kaçışlar', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    const html = renderLatexHtml('<img src=x onerror=1> ve $x^2$');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    expect(html).not.toContain('<img ');
    expect(html).toContain('<math');
  });

  it('bozuk LaTeX ifadesinde hata fırlatmaz', () => {
    expect(() => renderLatexHtml('\\frac{1}{', { displayOnly: true })).not.toThrow();
  });
});
