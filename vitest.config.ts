import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          // Vitest stil dosyalarını boş verir; testler tema stillerini okur.
          css: true,
          include: ['packages/{core,renderer,blocks,admin,cli}/test/**/*.test.ts'],
        },
      },
      {
        plugins: [
          cloudflareTest({
            config: true,
            miniflare: {
              bindings: {
                TEAM_DOMAIN: 'https://test.cloudflareaccess.com',
                POLICY_AUD: 'test-aud',
                OWNER_EMAIL: 'sahip@example.com',
                CF_API_TOKEN: 'test',
                CF_ACCOUNT_ID: 'test',
                CF_SCRIPT_NAME: 'test',
                SITE_SALT: 'test',
                TURNSTILE_SECRET: 'test',
                CF_ANALYTICS_TOKEN: 'test',
                MAIL_FROM: 'blog@example.com',
              },
            },
          }),
        ],
        test: {
          name: 'worker',
          include: ['packages/worker/test/**/*.test.ts'],
        },
      },
    ],
  },
});
