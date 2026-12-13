import { archiveStatus, readChapters, readSourced, sourceStartMs } from './view';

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
