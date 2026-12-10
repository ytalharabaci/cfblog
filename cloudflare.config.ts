import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './packages/worker/src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'cfblog',
    compatibilityDate: '2026-11-01',
    entrypoint,
    // Access yalnızca kendi alan adını korur; workers.dev adresi açık kalmamalı.
    workersDev: false,
    previewUrls: false,
    assets: {
      // Public sayfalar Worker çalıştırmaz; kota dolsa bile site açık kalır.
      runWorkerFirst: ['/api/*', '/admin/api/*'],
      notFoundHandling: '404-page',
    },
    triggers: [
      // Zamanı gelen yazılar · saatlik istatistik özeti.
      triggers.scheduled({ schedule: '*/5 * * * *' }),
      triggers.scheduled({ schedule: '0 * * * *' }),
    ],
    env: {
      DB: bindings.d1({ name: 'cfblog' }),
      // Dışarıya kapalı: yayın kayıtları, Worker paketi, temalar.
      BUCKET: bindings.r2({ name: 'cfblog' }),
      // Görseller; kendi alan adından herkese açık sunulur.
      MEDIA: bindings.r2({ name: 'cfblog-media' }),
      ANALYTICS: bindings.analyticsEngineDataset({ name: 'cfblog_hits' }),
      MAILER: bindings.sendEmail(),
      // Kurulum aracı yazar. Tanımlı değilse yönetim API'si kilitli kalır.
      TEAM_DOMAIN: bindings.secret(),
      POLICY_AUD: bindings.secret(),
      OWNER_EMAIL: bindings.secret(),
      // Yayınlama için. Token yalnızca "Workers Scripts: Edit" iznine sahip olmalıdır.
      CF_API_TOKEN: bindings.secret(),
      CF_ACCOUNT_ID: bindings.secret(),
      CF_SCRIPT_NAME: bindings.secret(),
      // Yorum ve beğeni. Tanımlı değilse kapalıdır.
      SITE_SALT: bindings.secret(),
      TURNSTILE_SECRET: bindings.secret(),
      // İstatistik. Token yalnızca "Account Analytics: Read" iznine sahip olmalıdır.
      CF_ANALYTICS_TOKEN: bindings.secret(),
      // Bildirimlerin gönderen adresi.
      MAIL_FROM: bindings.secret(),
    },
  },
});
