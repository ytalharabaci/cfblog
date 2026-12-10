import type { ReactNode } from 'react';
import { useLoad } from './use-load.ts';

interface LoadViewProps<T> {
  /** Sabit bir işlev olmalıdır; her çizimde değişirse yeniden yüklenir. */
  readonly load: () => Promise<T>;
  readonly children: (data: T, reload: () => void) => ReactNode;
}

export function LoadView<T>({ load, children }: LoadViewProps<T>) {
  const { state, reload } = useLoad(load);
  if (state.status === 'loading') return <p role="status">Yükleniyor…</p>;
  if (state.status === 'error') {
    return (
      <div className="notice notice-error" role="alert">
        <p>{state.message}</p>
        <button type="button" onClick={reload}>
          Tekrar dene
        </button>
      </div>
    );
  }
  return children(state.data, reload);
}
