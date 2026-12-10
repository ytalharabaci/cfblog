import type { DeployKind } from '@cfblog/core';
import { createContext, useContext } from 'react';

export interface Publishing {
  readonly busy: boolean;
  /** Tüm siteyi derleyip yayınlar; hata ekranda gösterilir. Başarılıysa `true`. */
  readonly publish: (kind: DeployKind) => Promise<boolean>;
  /** Zamanlanmış yazıları, zamanı gelince kendiliğinden yayınlanacak hale getirir. */
  readonly prepareSchedule: () => Promise<boolean>;
}

export const PublishContext = createContext<Publishing | null>(null);

export function usePublishing(): Publishing {
  const value = useContext(PublishContext);
  if (!value) throw new Error('PublishProvider eksik.');
  return value;
}
