import { useCallback, useEffect, useState } from 'react';

type LoadState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly data: T };

/** `load` değişince yeniden yükler; geç gelen eski yanıtı yok sayar. */
export function useLoad<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ source: unknown; state: LoadState<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const finish = (state: LoadState<T>) => {
      if (active) setResult({ source: load, state });
    };
    load().then(
      (data) => finish({ status: 'ready', data }),
      (error: unknown) => finish({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const state: LoadState<T> =
    result?.source === load ? result.state : { status: 'loading' as const };
  return { state, reload };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.';
}
