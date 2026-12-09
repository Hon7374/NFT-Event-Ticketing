import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { humanError } from '../lib/errors';
export function useRemote<T>(path: string | null, revision: string | number = 0) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  // Only clear previous data on a new resource or wallet/deployment revision.
  // Periodic refreshes of the same resource retain the last rendered snapshot.
  const previous = useRef<{ path: string | null; revision: string | number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const changedResource = previous.current?.path !== path || previous.current?.revision !== revision;
    previous.current = { path, revision };
    if (changedResource) { setData(null); setLoading(Boolean(path)); }
    setError(null);
    if (path) void api<T>(path, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) setData(value); }).catch(err => { if (!controller.signal.aborted) setError(humanError(err)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, revision, retry]);
  const matches = previous.current?.path === path && previous.current?.revision === revision;
  return { data: matches ? data : null, loading: matches ? loading : Boolean(path), error: matches ? error : null, reload: useCallback(() => setRetry(n => n + 1), []) };
}
