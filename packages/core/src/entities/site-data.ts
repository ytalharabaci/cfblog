import { z } from 'zod';
import { mediaSchema } from './media.ts';
import { redirectSchema } from './redirect.ts';
import { siteSettingsSchema } from './settings.ts';
import { termSchema } from './term.ts';

/** Yazılar dışında, derlemenin ihtiyaç duyduğu her şey. */
export const siteDataSchema = z.object({
  settings: siteSettingsSchema,
  terms: z.array(termSchema),
  media: z.array(mediaSchema),
  redirects: z.array(redirectSchema),
});
export type SiteData = z.infer<typeof siteDataSchema>;
