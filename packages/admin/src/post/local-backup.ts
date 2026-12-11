import { postSeriesSchema } from '@cfblog/core';
import { z } from 'zod';
import type { DraftBackup } from './draft-session.ts';

const formSchema = z.object({
  title: z.string(),
  slug: z.string(),
  excerpt: z.string(),
  contentMd: z.string(),
  coverMediaId: z.string().nullable().default(null),
  termIds: z.array(z.string()),
  commentsEnabled: z.boolean().nullable().default(null),
  likesEnabled: z.boolean().nullable().default(null),
  series: postSeriesSchema.nullable().catch(null),
});
const key = (postId: string) => `cfblog:backup:${postId}`;

/** Tarayıcı çökse bile yazılanlar kaybolmasın. Depolama kapalıysa sessizce devre dışıdır. */
export const localBackup: DraftBackup = {
  read(postId) {
    try {
      return formSchema.parse(JSON.parse(localStorage.getItem(key(postId)) ?? 'null'));
    } catch {
      return null;
    }
  },
  write(postId, form) {
    try {
      localStorage.setItem(key(postId), JSON.stringify(form));
    } catch {
      // Kota dolu veya depolama kapalı.
    }
  },
  clear(postId) {
    try {
      localStorage.removeItem(key(postId));
    } catch {
      // Depolama kapalı.
    }
  },
};
