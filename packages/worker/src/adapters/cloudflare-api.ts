import { z } from 'zod';
import type { WorkerEnv } from '../env.ts';

const configSchema = z.object({
  CF_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/),
  // Token başka bir sunucuya gönderilemesin diye yalnızca bu bilgisayar kabul edilir.
  CF_API_URL: z
    .string()
    .regex(/^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/)
    .optional(),
});

/** Cloudflare adresleri; yerel geliştirmede ikisi de taklide gider. Ayar eksikse `null`. */
export function cloudflareUrls(
  env: WorkerEnv,
): { readonly account: string; readonly turnstile: string } | null {
  const config = configSchema.safeParse(env);
  if (!config.success) return null;
  const { CF_ACCOUNT_ID, CF_API_URL } = config.data;
  return {
    account: `${CF_API_URL ?? 'https://api.cloudflare.com/client/v4'}/accounts/${CF_ACCOUNT_ID}`,
    turnstile: `${CF_API_URL ?? 'https://challenges.cloudflare.com'}/turnstile/v0/siteverify`,
  };
}
