import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './packages/worker/src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'cfblog',
    compatibilityDate: '2026-11-01',
    entrypoint,
    assets: {
      // Public sayfalar Worker çalıştırmaz; kota dolsa bile site açık kalır.
      runWorkerFirst: ['/api/*', '/admin/api/*'],
      notFoundHandling: '404-page',
    },
    env: {
      DB: bindings.d1({ name: 'cfblog' }),
      BUCKET: bindings.r2({ name: 'cfblog' }),
      // Kurulum aracı yazar. Tanımlı değilse yönetim API'si kilitli kalır.
      TEAM_DOMAIN: bindings.secret(),
      POLICY_AUD: bindings.secret(),
      OWNER_EMAIL: bindings.secret(),
      // Yayınlama için. Token yalnızca "Workers Scripts: Edit" iznine sahip olmalıdır.
      CF_API_TOKEN: bindings.secret(),
      CF_ACCOUNT_ID: bindings.secret(),
      CF_SCRIPT_NAME: bindings.secret(),
    },
  },
});
