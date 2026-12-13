import { inlineSpans, parseMarkdown } from './markdown';

test('kalın, başlık ve maddeler', () => {
  const lines = parseMarkdown('# Newton\n**F** = m·a\n- kütle (kg)\n2. ivme\n\n');
  expect(lines.map((l) => l.kind)).toEqual(['heading', 'text', 'item', 'item']);
  expect(lines[1].spans).toEqual([
    { text: 'F', bold: true },
    { text: ' = m·a', bold: false },
  ]);
  expect(lines[2].marker).toBe('•');
  expect(lines[3].marker).toBe('2.');
});

test('kapanmayan ** düz metin kalır, LaTeX dokunulmaz', () => {
  expect(inlineSpans('a ** b')).toEqual([{ text: 'a ** b', bold: false }]);
  expect(inlineSpans('$x^2$')).toEqual([{ text: '$x^2$', bold: false }]);
});
