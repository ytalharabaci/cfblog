/** Kurulumun Cloudflare'deki sabit adları. */
export const WORKER = 'cfblog';
export const DATABASE = 'cfblog';
/** Dışarıya kapalı depo. */
export const PRIVATE_BUCKET = 'cfblog';
/** Görsellerin herkese açık deposu. */
export const MEDIA_BUCKET = 'cfblog-media';

export interface Zone {
  readonly id: string;
  readonly name: string;
}

export interface InstalledWorker {
  readonly domains: readonly string[];
  readonly secretNames: readonly string[];
}

export interface AccessApp {
  readonly audience: string;
  /** Yalnızca e-postayla tanımlanmış tek bir izin kuralı varsa e-postalar; yoksa `null`. */
  readonly emails: readonly string[] | null;
}

export interface Turnstile {
  readonly siteKey: string;
  readonly secret: string;
}

export interface DeployFiles {
  readonly config: object;
  readonly worker: Bytes;
  /** Anahtarlar `/` ile başlar. */
  readonly assets: ReadonlyMap<string, Bytes>;
  readonly headers: string;
  readonly redirects: string;
  readonly secrets: Readonly<Record<string, string>>;
}

export type Bytes = Uint8Array<ArrayBuffer>;
export type Row = Readonly<Record<string, string | number | null>>;

/** Kullanıcının Cloudflare hesabı. */
export interface CloudflareAccount {
  readonly id: string;
  /** Girişi yapan kişinin e-postası. */
  readonly email: string;

  zones(): Promise<readonly Zone[]>;
  hasDnsRecord(zone: Zone, host: string): Promise<boolean>;
  worker(): Promise<InstalledWorker | null>;

  findDatabase(): Promise<string | null>;
  createDatabase(): Promise<string>;
  query(databaseId: string, sql: string): Promise<readonly Row[]>;
  /** Uzun SQL'i dosyadan çalıştırır. */
  runSql(databaseId: string, statements: readonly string[]): Promise<void>;

  buckets(): Promise<readonly string[]>;
  createBucket(name: string): Promise<void>;
  isBucketEmpty(name: string): Promise<boolean>;
  getObject(bucket: string, key: string): Promise<Bytes | null>;
  putObject(bucket: string, key: string, bytes: Bytes, contentType: string): Promise<void>;
  mediaDomains(bucket: string): Promise<readonly string[]>;
  connectMediaDomain(bucket: string, zone: Zone, host: string): Promise<void>;

  /** Access'in giriş adresi: `ad.cloudflareaccess.com`. Hiç açılmamışsa `null`. */
  accessTeam(): Promise<string | null>;
  findAccessApp(domain: string): Promise<AccessApp | null>;
  createAccessApp(domain: string, email: string): Promise<AccessApp>;

  turnstile(host: string): Promise<Turnstile>;
  /** Alan adında e-posta yönlendirme açık ve bu adres doğrulanmış mı? */
  canEmail(zone: Zone, address: string): Promise<boolean>;

  deploy(files: DeployFiles): Promise<void>;
}

/** Kullanıcıya gösterilecek, beklenen hata. */
export class CliError extends Error {
  override readonly name = 'CliError';
}
