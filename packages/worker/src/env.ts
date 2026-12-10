import type { Mailer } from './adapters/email-notifier.ts';

export interface WorkerEnv {
  readonly DB: D1Database;
  /** Dışarıya kapalı. */
  readonly BUCKET: R2Bucket;
  /** Görseller; herkese açık. */
  readonly MEDIA: R2Bucket;
  readonly ANALYTICS?: AnalyticsEngineDataset;
  readonly MAILER?: Mailer;
  // Secret'lar kurulum bitmeden tanımlı olmayabilir.
  readonly TEAM_DOMAIN?: string;
  readonly POLICY_AUD?: string;
  /** Yönetim paneline girebilen tek kişinin e-postası. */
  readonly OWNER_EMAIL?: string;
  readonly CF_API_TOKEN?: string;
  readonly CF_ACCOUNT_ID?: string;
  readonly CF_SCRIPT_NAME?: string;
  /** Yorum ve beğeni için; biri eksikse bu özellikler kapalıdır. */
  readonly SITE_SALT?: string;
  readonly TURNSTILE_SECRET?: string;
  /** İstatistik okumak için, yalnızca "Account Analytics: Read" izinli token. */
  readonly CF_ANALYTICS_TOKEN?: string;
  /** Bildirimlerin gönderen adresi. */
  readonly MAIL_FROM?: string;
  /** Yalnızca yerel geliştirmede, Cloudflare API'sinin taklidi için. */
  readonly CF_API_URL?: string;
}
