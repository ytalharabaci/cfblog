import { useState } from 'react';

const KEY = 'cfblog:post-settings';

/** Yazı ayarlarının açık olup olmadığı; seçim bu tarayıcıda hatırlanır. */
export function useSettingsPanel() {
  const [isOpen, setOpen] = useState(startsOpen);
  const change = (open: boolean) => {
    setOpen(open);
    try {
      localStorage.setItem(KEY, open ? 'open' : 'closed');
    } catch {
      // Depolama kapalıysa seçim yalnızca bu yazıda geçerli olur.
    }
  };
  return [isOpen, change] as const;
}

function startsOpen(): boolean {
  // Dar ekranda ayarlar yazının üstünü örter.
  if (!matchMedia('(min-width: 75rem)').matches) return false;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved !== null) return saved === 'open';
  } catch {
    // Aşağıdaki varsayılan kullanılır.
  }
  return matchMedia('(min-width: 110rem)').matches;
}
