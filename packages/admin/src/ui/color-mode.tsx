import { useSyncExternalStore } from 'react';

/** Sitedeki renk düğmesiyle ortaktır: seçim hem siteyi hem paneli değiştirir. */
const KEY = 'cfblog:theme';

const MODES = [
  { mode: 'system', label: 'Sistem' },
  { mode: 'light', label: 'Açık' },
  { mode: 'dark', label: 'Koyu' },
] as const;
type ColorMode = (typeof MODES)[number]['mode'];

const root = document.documentElement;
const listeners = new Set<() => void>();

export function colorMode(): ColorMode {
  const { theme } = root.dataset;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** Kayıtlı seçimi uygular ve öteki sekmelerdeki değişikliği izler. */
export function restoreColorMode(): void {
  try {
    apply(localStorage.getItem(KEY));
  } catch {
    // Depolama kapalıysa sistem rengi kullanılır.
  }
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === KEY) apply(newValue);
  });
}

export function ColorModePicker() {
  const current = useSyncExternalStore(subscribe, colorMode);
  return (
    <div className="color-mode" role="group" aria-label="Renk">
      {MODES.map(({ mode, label }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={mode === current}
          onClick={() => choose(mode)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function choose(mode: ColorMode): void {
  apply(mode);
  try {
    if (mode === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    // Seçim yalnızca bu sayfada geçerli olur.
  }
}

function apply(mode: string | null): void {
  if (mode === 'light' || mode === 'dark') root.dataset['theme'] = mode;
  else delete root.dataset['theme'];
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
