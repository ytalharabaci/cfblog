import { Hono } from 'hono';
import type { AppEnv } from '../http/context.ts';
import { analyticsReader } from '../stats.ts';

export const statsRoutes = new Hono<AppEnv>().get('/', async (c) => {
  const configured = analyticsReader(c.env) !== null;
  const stats = await c.var.container.system.readStats();
  // Dosya çözülmeden geçirilir.
  return c.body(`{"configured":${configured},"stats":${stats ?? 'null'}}`, 200, {
    'Content-Type': 'application/json',
  });
});
