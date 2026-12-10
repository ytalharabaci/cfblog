export interface WorkerEnv {
  readonly DB: D1Database;
  readonly BUCKET: R2Bucket;
  // Secret'lar kurulum bitmeden tanımlı olmayabilir.
  readonly TEAM_DOMAIN?: string;
  readonly POLICY_AUD?: string;
  /** Yönetim paneline girebilen tek kişinin e-postası. */
  readonly OWNER_EMAIL?: string;
  readonly CF_API_TOKEN?: string;
  readonly CF_ACCOUNT_ID?: string;
  readonly CF_SCRIPT_NAME?: string;
  /** Yalnızca yerel geliştirmede, Cloudflare API'sinin taklidi için. */
  readonly CF_API_URL?: string;
}
