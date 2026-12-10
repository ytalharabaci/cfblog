import { migrate } from './adapters/migrations.ts';
import { createScheduler } from './container.ts';
import type { WorkerEnv } from './env.ts';
import { refreshStats } from './stats.ts';

/** `cloudflare.config.ts` ile aynı olmalı. */
export const HOURLY = '0 * * * *';

export async function runScheduled(
  cron: string,
  env: WorkerEnv,
  defer: (task: Promise<unknown>) => void,
): Promise<void> {
  await migrate(env.DB);
  if (cron === HOURLY) await refreshStats(env);
  else await createScheduler(env, defer).publishDue();
}
