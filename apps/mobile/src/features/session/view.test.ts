import {
  archiveStatus,
  buildTimeline,
  layerHeight,
  matchesQuery,
  readChapters,
  readMeeting,
  readSourced,
  sourceStartMs,
} from './view';

test('arşiv durumu: yükleme önce gelir', () => {
  expect(archiveStatus('ready', { kind: 'done' })).toEqual({ kind: 'ready' });
  expect(archiveStatus('partial', { kind: 'done' })).toEqual({ kind: 'ready' });
  expect(archiveStatus('uploading', { kind: 'waiting', error: null })).toEqual({
    kind: 'waiting',
  });
  expect(archiveStatus('uploading', { kind: 'uploading', done: 1, total: 3 }, 0.4)).toEqual({
    kind: 'uploading',
    progress: 0.4,
  });
  expect(archiveStatus('uploading', { kind: 'failed', error: '415' })).toEqual({
    kind: 'retry',
  });
  expect(archiveStatus('transcribing', { kind: 'done' })).toEqual({
    kind: 'processing',
  });
  expect(archiveStatus('failed', { kind: 'done' })).toEqual({ kind: 'failed' });
});

test('kaynak kimliğinden zaman', () => {
  const starts = [0, 4000, 9000];
  expect(sourceStartMs('s000', starts)).toBe(0);
  expect(sourceStartMs('s002', starts)).toBe(9000);
  expect(sourceStartMs('s009', starts)).toBeNull();
  expect(sourceStartMs('b01', starts)).toBeNull();
});

test('özet JSON bozuk alanlarda düşmez', () => {
  expect(readChapters([{ title: 'Tork', summary: 'x', start_id: 's001', end_id: 's004' }, { title: 3 }])).toEqual([
    { title: 'Tork', summary: 'x', startId: 's001' },
  ]);
  expect(readSourced([{ text: 'Nokta', source_ids: ['s001', 2] }, {}])).toEqual([
    { text: 'Nokta', sourceIds: ['s001'] },
  ]);
});

describe('buildTimeline', () => {
  const seg = (idx: number, startMs: number) => ({ idx, startMs, text: `c${idx}` });
  test('notlar zamanlarına göre cümlelerin arasına girer, zamansızlar başa', () => {
    const out = buildTimeline(
      [seg(0, 0), seg(1, 10_000), seg(2, 20_000)],
      [
        { id: 'a', atMs: 12_000, text: 'vizede çıkacak' },
        { id: 'z', atMs: null, text: 'genel not' },
      ],
      [{ id: 'p', atMs: 25_000, contentMd: 'F=ma', uncertain: false }],
    );
    expect(out.map((e) => e.key)).toEqual(['nz', 's0', 's1', 'na', 's2', 'bp']);
  });
  test('döküm yoksa yalnızca notlar ve tahta notları', () => {
    const out = buildTimeline(
      [],
      [{ id: 'n', atMs: null, text: 'x' }],
      [{ id: 'b', atMs: null, contentMd: 'y', uncertain: true }],
    );
    expect(out.map((e) => e.kind)).toEqual(['board', 'note']);
  });
});

describe('readMeeting', () => {
  test('boş toplantı özeti null döner', () => {
    expect(readMeeting(null)).toBeNull();
    expect(readMeeting({ decisions: [], action_items: [], open_questions: [] })).toBeNull();
  });
  test('aksiyonlar sahip ve tarihle okunur', () => {
    const m = readMeeting({
      decisions: [{ text: 'Sürüm cuma çıkar', source_ids: ['s001'] }],
      action_items: [{ task: 'Notları paylaş', owner: 'Ayşe', due: null, source_ids: [] }, { task: '' }],
      open_questions: 'bozuk',
    });
    expect(m?.decisions).toHaveLength(1);
    expect(m?.actions).toEqual([{ task: 'Notları paylaş', owner: 'Ayşe', due: null }]);
    expect(m?.openQuestions).toEqual([]);
  });
});

test('katman kalınlığı süreyle orantılı ve sınırlı', () => {
  expect(layerHeight(null)).toBe(56);
  expect(layerHeight(45 * 60_000)).toBe(101);
  expect(layerHeight(4 * 3600_000)).toBe(200);
});

test('arama Türkçe harfleri ve birden çok kelimeyi doğru eşler', () => {
  const f = ['İSTATİSTİK ders 3', 'Fizik 1', 'Kütle ve ağırlık'];
  expect(matchesQuery(f, 'istatistik')).toBe(true);
  expect(matchesQuery(f, 'fizik kütle')).toBe(true);
  expect(matchesQuery(f, 'kimya')).toBe(false);
  expect(matchesQuery(f, '   ')).toBe(true);
});
