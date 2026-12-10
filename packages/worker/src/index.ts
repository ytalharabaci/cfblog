import { createApp } from './app.ts';
import type { WorkerEnv } from './env.ts';
import { runScheduled } from './scheduled.ts';

const app = createApp();

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
  scheduled: ({ cron }, env, ctx) => runScheduled(cron, env, (task) => ctx.waitUntil(task)),
} satisfies ExportedHandler<WorkerEnv>;
