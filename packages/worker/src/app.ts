import { Hono } from 'hono';
import { migrate } from './adapters/migrations.ts';
import { type KeySetProvider, remoteKeySet, verifyAccessToken } from './auth/access-jwt.ts';
import { createContainer } from './container.ts';
import type { AppEnv } from './http/context.ts';
import { handleError, handleNotFound } from './http/errors.ts';
import { sameOriginWrites } from './http/same-origin.ts';
import { deployRoutes } from './routes/deploy.ts';
import { mediaRoutes } from './routes/media.ts';
import { postRoutes } from './routes/posts.ts';
import { siteRoutes } from './routes/site.ts';
import { termRoutes } from './routes/terms.ts';

export interface AppOptions {
  readonly keySetFor?: KeySetProvider;
}

export function createApp({ keySetFor = remoteKeySet }: AppOptions = {}) {
  // Şema denetimi Worker örneği başına bir kez yapılır; başarısızsa sonraki istek yeniden dener.
  let schemaReady = false;

  const admin = new Hono<AppEnv>()
    .use(sameOriginWrites)
    .use(async (c, next) => {
      // Kimlik önce doğrulanır; yetkisiz istek veritabanına hiç ulaşmaz.
      const token = c.req.header('Cf-Access-Jwt-Assertion');
      const email = await verifyAccessToken(token, c.env, keySetFor);

      if (!schemaReady) {
        await migrate(c.env.DB);
        schemaReady = true;
      }
      c.set('container', createContainer(c.env));
      c.set('email', email);
      await next();
      c.header('Cache-Control', 'no-store');
    })
    .get('/me', (c) => c.json({ email: c.var.email }))
    .route('/posts', postRoutes)
    .route('/terms', termRoutes)
    .route('/media', mediaRoutes)
    .route('/site', siteRoutes)
    .route('/deploy', deployRoutes);

  return new Hono<AppEnv>()
    .route('/admin/api', admin)
    .notFound(handleNotFound)
    .onError(handleError);
}
