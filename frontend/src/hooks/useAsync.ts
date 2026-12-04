import { useCallback, useEffect, useRef, useState } from 'react';
import { REFRESH_INTERVAL_MS } from '@/config/app';

export interface AsyncState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  /** true durante refrescos posteriores a la primera carga. */
  refreshing: boolean;
  lastFetchedAt: number | null;
  reload: () => void;
}

/**
 * Carga asíncrona con refresco periódico opcional (consulta del portal,
 * NO frecuencia de muestreo de los sensores). Nunca genera datos nuevos.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], opts: { poll?: boolean | number; enabled?: boolean } = {}): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(opts.enabled !== false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastFetchedAt, setLast] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const first = useRef(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    first.current = true;
    setData(null);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (opts.enabled === false) {
      setLoading(false);
      return;
    }
    let alive = true;
    if (first.current) setLoading(true);
    else setRefreshing(true);
    fnRef
      .current()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
        setLast(Date.now());
      })
      .catch((e: Error) => alive && setError(e))
      .finally(() => {
        if (!alive) return;
        first.current = false;
        setLoading(false);
        setRefreshing(false);
      });
    return () => {
      alive = false;
    };
  }, [...deps, tick, opts.enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!opts.poll || opts.enabled === false) return;
    const ms = typeof opts.poll === 'number' ? opts.poll : REFRESH_INTERVAL_MS;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1);
    }, ms);
    return () => clearInterval(id);
  }, [opts.poll, opts.enabled]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, refreshing, lastFetchedAt, reload };
}
