import {
  backoffMs,
  failed,
  isBlocked,
  isRetryableStatus,
  nextWake,
  onReconnect,
  pickNext,
  recover,
  retryNow,
  sessionUpload,
  started,
  succeeded,
  type UploadTask,
} from './queue';

let n = 0;
function task(p: Partial<UploadTask> & Pick<UploadTask, 'kind'>): UploadTask {
  n += 1;
  return {
    id: `t${n}`,
    sessionId: 's1',
    seq: 0,
    ref: null,
    state: 'pending',
    attempts: 0,
    nextAt: null,
    lastError: null,
    createdAt: 1000,
    ...p,
  };
}

/** İçe aktarılan tek dosyalı bir oturum. */
function importSession(sessionId = 's1', createdAt = 1000) {
  return [
    task({ kind: 'session', sessionId, createdAt }),
    task({ kind: 'import', sessionId, createdAt }),
    task({ kind: 'finalize', sessionId, createdAt }),
  ];
}

test('geri çekilme 2 s ile başlar, iki katına çıkar, 5 dk ile sınırlıdır', () => {
  expect([0, 1, 2, 3, 4].map(backoffMs)).toEqual([0, 2000, 4000, 8000, 16000]);
  expect(backoffMs(9)).toBe(300_000);
  expect(backoffMs(50)).toBe(300_000);
});

test('sıra: önce oturum, sonra ses, en son finalize', () => {
  let tasks = importSession();
  expect(pickNext(tasks, 0).map((t) => t.kind)).toEqual(['session']);
  tasks = tasks.map((t) => (t.kind === 'session' ? succeeded(t) : t));
  expect(pickNext(tasks, 0).map((t) => t.kind)).toEqual(['import']);
  tasks = tasks.map((t) => (t.kind === 'import' ? succeeded(t) : t));
  expect(pickNext(tasks, 0).map((t) => t.kind)).toEqual(['finalize']);
  expect(isBlocked(tasks[2], tasks)).toBe(false);
});

test('segmentler seq sırasıyla, aynı anda en çok iki', () => {
  const tasks = [
    task({ kind: 'session', state: 'uploaded' }),
    task({ kind: 'segment', seq: 2 }),
    task({ kind: 'segment', seq: 0 }),
    task({ kind: 'segment', seq: 1 }),
    task({ kind: 'finalize' }),
  ];
  expect(pickNext(tasks, 0).map((t) => t.seq)).toEqual([0, 1]);
  const one = tasks.map((t) => (t.kind === 'segment' && t.seq === 0 ? started(t) : t));
  expect(pickNext(one, 0).map((t) => t.seq)).toEqual([1]);
});

test('iki oturum: eski oturum önce, ama ikisi paralel ilerleyebilir', () => {
  const tasks = [...importSession('b', 2000), ...importSession('a', 1000)];
  expect(pickNext(tasks, 0).map((t) => `${t.sessionId}:${t.kind}`)).toEqual(['a:session', 'b:session']);
});

test('geçici hata geri çekilmeyle bekler, sonra yeniden denenir', () => {
  const [s] = importSession();
  const f1 = failed(started(s), 10_000, 'ağ yok', true);
  expect(f1).toMatchObject({
    state: 'failed',
    attempts: 1,
    nextAt: 12_000,
    lastError: 'ağ yok',
  });
  expect(pickNext([f1], 11_999)).toEqual([]);
  expect(nextWake([f1], 11_000)).toBe(12_000);
  expect(pickNext([f1], 12_000)).toHaveLength(1);
  const f2 = failed(started(f1), 12_000, 'ağ yok', true);
  expect(f2.nextAt).toBe(16_000);
});

test('kalıcı hata kendiliğinden denenmez; Tekrar dene ile döner', () => {
  const [s] = importSession();
  const f = failed(started(s), 0, '415 unsupported_media_type', false);
  expect(f.nextAt).toBeNull();
  expect(pickNext([f], 10 ** 12)).toEqual([]);
  expect(nextWake([f], 0)).toBeNull();
  expect(onReconnect(f)).toBe(f);
  const again = retryNow(f, true);
  expect(again).toMatchObject({ state: 'pending', attempts: 0 });
  expect(pickNext([again], 0)).toHaveLength(1);
});

test('bağlantı gelince geri çekilmedeki görev hemen denenir', () => {
  const [s] = importSession();
  const f = failed(started(s), 0, 'ağ yok', true);
  const r = onReconnect(f);
  expect(r.state).toBe('pending');
  expect(pickNext([r], 1)).toHaveLength(1);
});

test('uygulama kapanıp açılınca yarım yükleme baştan alınır', () => {
  const [s, imp] = importSession();
  const tasks = [succeeded(s), started(imp)].map(recover);
  expect(tasks[1].state).toBe('pending');
  expect(pickNext(tasks, 0).map((t) => t.kind)).toEqual(['import']);
  expect(recover(tasks[0])).toBe(tasks[0]);
});

test('oturum yükleme özeti', () => {
  const [s, imp, fin] = importSession();
  expect(sessionUpload([])).toEqual({ kind: 'done' });
  expect(sessionUpload([s, imp, fin])).toEqual({
    kind: 'waiting',
    error: null,
  });
  expect(sessionUpload([succeeded(s), started(imp), fin])).toEqual({
    kind: 'uploading',
    done: 1,
    total: 3,
  });
  expect(sessionUpload([succeeded(s), failed(imp, 0, 'ağ yok', true), fin])).toEqual({
    kind: 'waiting',
    error: 'ağ yok',
  });
  expect(sessionUpload([succeeded(s), failed(imp, 0, 'bozuk', false), fin])).toEqual({
    kind: 'failed',
    error: 'bozuk',
  });
  expect(sessionUpload([s, imp, fin].map(succeeded))).toEqual({ kind: 'done' });
});

test('hangi HTTP durumu yeniden denenir', () => {
  expect([500, 502, 503, 408, 429].every(isRetryableStatus)).toBe(true);
  expect([400, 401, 404, 409, 413, 415, 422].some(isRetryableStatus)).toBe(false);
});
