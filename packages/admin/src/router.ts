import { useSyncExternalStore } from 'react';

/**
 * Adresler `#/posts/…` biçimindedir: statik sunucu bilmediği yolu 404 ile karşılar,
 * `#` sonrası ise sunucuya hiç gitmez.
 */
export function useRoute(): readonly string[] {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

export function navigate(path: string): void {
  location.hash = path;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
