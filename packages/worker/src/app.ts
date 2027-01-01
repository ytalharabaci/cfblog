import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { migrate } from './adapters/migrations.ts';
import { type KeySetProvider, remoteKeySet, verifyAccessToken } from './auth/access-jwt.ts';
import { createContainer, createInteractions } from './container.ts';
import type { AppEnv, VisitorEnv } from './http/context.ts';
import { handleError, handleNotFound } from './http/errors.ts';
import { sameOriginWrites } from './http/same-origin.ts';
import { commentRoutes } from './routes/comments.ts';
import { deployRoutes } from './routes/deploy.ts';
import { mediaRoutes } from './routes/media.ts';
import { packageRoutes } from './routes/packages.ts';
import { postRoutes } from './routes/posts.ts';
import { siteRoutes } from './routes/site.ts';
import { statsRoutes } from './routes/stats.ts';
import { termRoutes } from './routes/terms.ts';
import { visitorRoutes } from './routes/visitor.ts';
import { webhookRoutes } from './routes/webhooks.ts';

const MAX_VISITOR_BODY = 64 * 1024;

export interface AppOptions {
  readonly keySetFor?: KeySetProvider;
}

export function createApp({ keySetFor = remoteKeySet }: AppOptions = {}) {
  // Şema denetimi Worker örneği başına bir kez yapılır; başarısızsa sonraki istek yeniden dener.
  let schemaReady = false;
  const ensureSchema = async (db: D1Database) => {
    if (schemaReady) return;
    await migrate(db);
    schemaReady = true;
  };

  const admin = new Hono<AppEnv>()
    .use(sameOriginWrites)
    .use(async (c, next) => {
      // Kimlik önce doğrulanır; yetkisiz istek veritabanına hiç ulaşmaz.
      const token = c.req.header('Cf-Access-Jwt-Assertion');
      const email = await verifyAccessToken(token, c.env, keySetFor);
      await ensureSchema(c.env.DB);
      c.set(
        'container',
        createContainer(c.env, (task) => c.executionCtx.waitUntil(task)),
      );
      c.set('email', email);
      await next();
      c.header('Cache-Control', 'no-store');
    })
    .get('/me', (c) => c.json({ email: c.var.email }))
    .route('/posts', postRoutes)
    .route('/terms', termRoutes)
    .route('/media', mediaRoutes)
    .route('/site', siteRoutes)
    .route('/deploy', deployRoutes)
    .route('/comments', commentRoutes)
    .route('/packages', packageRoutes)
    .route('/webhooks', webhookRoutes)
    .route('/stats', statsRoutes);

  const visitor = new Hono<VisitorEnv>()
    .use(sameOriginWrites)
    .use(bodyLimit({ maxSize: MAX_VISITOR_BODY }))
    .use(async (c, next) => {
      await ensureSchema(c.env.DB);
      c.set(
        'interactions',
        createInteractions(c.env, (task) => c.executionCtx.waitUntil(task)),
      );
      await next();
      c.header('Cache-Control', 'no-store');
    })
    .route('/', visitorRoutes);

  return new Hono<AppEnv>()
    .use(async (c, next) => {
      await next();
      c.header('X-Content-Type-Options', 'nosniff');
      // Panel uçlarına eklenmez: yalıtılmış önizleme çerçevesi başka bir kaynak sayılır.
      if (c.req.path.startsWith('/api/')) c.header('Cross-Origin-Resource-Policy', 'same-origin');
    })
    .route('/admin/api', admin)
    .route('/api', visitor)
    .notFound(handleNotFound)
    .onError(handleError);
}
