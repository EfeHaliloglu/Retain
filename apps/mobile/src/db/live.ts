/**
 * Canlı sorgu: verilen tablolardan biri değişince yeniden çalışır. Drizzle'ın `useLiveQuery`'si
 * yalnızca ana tabloyu dinliyor (birleştirmedeki tabloları kaçırıyor) ve her satırda yeniden
 * çalışıyor; senkron yüzlerce satır yazınca bu ekranı boğar. Burada değişiklikler 80 ms
 * içinde toplanıp tek sorguya iner.
 */
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useState } from 'react';

const COALESCE_MS = 80;

export function useLive<T>(tables: readonly string[], run: () => Promise<T>, deps: readonly unknown[], initial: T) {
  const [state, setState] = useState<{
    data: T;
    loaded: boolean;
    error: Error | null;
  }>({
    data: initial,
    loaded: false,
    error: null,
  });
  const key = tables.join(',');

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = () => {
      run().then(
        (data) => alive && setState({ data, loaded: true, error: null }),
        (e: unknown) =>
          alive &&
          setState((s) => ({
            ...s,
            loaded: true,
            error: e instanceof Error ? e : new Error(String(e)),
          })),
      );
    };
    load();
    const watched = new Set(key.split(','));
    const sub = addDatabaseChangeListener(({ tableName }) => {
      if (!watched.has(tableName) || timer) return;
      timer = setTimeout(() => {
        timer = null;
        load();
      }, COALESCE_MS);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
    // `run` her çizimde yeni; yeniden çalışmayı `deps` ve tablo listesi belirler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);

  return state;
}
