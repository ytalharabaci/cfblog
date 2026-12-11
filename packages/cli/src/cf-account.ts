import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  type AccessApp,
  type Bytes,
  CliError,
  type CloudflareAccount,
  DATABASE,
  type DeployFiles,
  type InstalledWorker,
  type Row,
  type Turnstile,
  WORKER,
  type Zone,
} from './account.ts';
import { CfError, type CfProcess, withTempFolder, writePrivateFile } from './cf-process.ts';

const zoneSchema = z.object({ id: z.string(), name: z.string(), status: z.string() });
const workerSchema = z.object({
  references: z.object({ domains: z.array(z.object({ hostname: z.string() })) }),
});
const namedSchema = z.array(z.object({ name: z.string() }));
const databaseSchema = z.object({ uuid: z.string(), name: z.string() });
const querySchema = z.array(
  z.object({
    results: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
  }),
);
const accessAppSchema = z.object({
  aud: z.string(),
  domain: z.string().optional(),
  policies: z
    .array(
      z.object({
        decision: z.string(),
        include: z.array(z.record(z.string(), z.unknown())),
      }),
    )
    .default([]),
});
const emailRuleSchema = z.strictObject({ email: z.object({ email: z.string() }) });
const widgetSchema = z.object({ sitekey: z.string(), secret: z.string() });
const widgetListSchema = z.array(
  z.object({ sitekey: z.string(), name: z.string(), domains: z.array(z.string()) }),
);

/** Cloudflare hesabına `cf` komutlarıyla erişir. */
export class CfAccount implements CloudflareAccount {
  readonly id: string;
  readonly email: string;
  readonly #cf: CfProcess;

  constructor(cf: CfProcess, id: string, email: string) {
    this.#cf = cf;
    this.id = id;
    this.email = email;
  }

  async zones(): Promise<readonly Zone[]> {
    const args = ['zones', 'list', '--account-id', this.id, '--per-page', '50'];
    const zones = await this.#cf.json(z.array(zoneSchema), args);
    return zones.filter(({ status }) => status === 'active');
  }

  async hasDnsRecord(zone: Zone, host: string): Promise<boolean> {
    const args = ['dns', 'records', 'list', '--zone', zone.id, '--name-exact', host];
    return (await this.#cf.json(z.array(z.unknown()), args)).length > 0;
  }

  async worker(): Promise<InstalledWorker | null> {
    const worker = await orNull(this.#cf.json(workerSchema, ['workers', 'get', WORKER]));
    if (!worker) return null;
    const secrets = await this.#cf.json(namedSchema, [
      'workers',
      'secrets',
      'list',
      '--worker',
      WORKER,
    ]);
    return {
      domains: worker.references.domains.map(({ hostname }) => hostname),
      secretNames: secrets.map(({ name }) => name),
    };
  }

  async findDatabase(): Promise<string | null> {
    const databases = await this.#cf.json(z.array(databaseSchema), [
      'd1',
      'list',
      '--name',
      DATABASE,
    ]);
    // Arama, adı benzeyenleri de getirir.
    return databases.find(({ name }) => name === DATABASE)?.uuid ?? null;
  }

  async createDatabase(): Promise<string> {
    return (await this.#cf.json(databaseSchema, ['d1', 'create', '--name', DATABASE])).uuid;
  }

  async query(databaseId: string, sql: string): Promise<readonly Row[]> {
    const output = await this.#cf.json(querySchema, ['d1', 'query', databaseId, '--sql', sql]);
    return output.at(-1)?.results ?? [];
  }

  /** Komut satırı uzun metni taşıyamaz; migration komutu dosyadan okur. */
  async runSql(databaseId: string, statements: readonly string[]): Promise<void> {
    const table = 'cfblog_restore';
    await withTempFolder(async (folder) => {
      for (const [index, part] of inParts(statements, 400_000).entries()) {
        const name = `${String(index + 1).padStart(4, '0')}_restore.sql`;
        await writePrivateFile(join(folder, name), part.join('\n'));
      }
      await this.#cf.bytes(
        ['d1', 'migrations', 'apply', databaseId, '--dir', folder, '--table', table],
        folder,
      );
    });
    await this.query(databaseId, `DROP TABLE IF EXISTS ${table}`);
  }

  async buckets(): Promise<readonly string[]> {
    const schema = z.object({ buckets: namedSchema });
    try {
      const { buckets } = await this.#cf.json(schema, [
        'r2',
        'buckets',
        'list',
        '--per-page',
        '1000',
      ]);
      return buckets.map(({ name }) => name);
    } catch (error) {
      if (error instanceof CfError && error.code === 10042) {
        throw new CliError(
          `Hesabınızda R2 açık değil. Şu sayfadan ücretsiz planı açıp yeniden deneyin:\nhttps://dash.cloudflare.com/${this.id}/r2`,
        );
      }
      throw error;
    }
  }

  async createBucket(name: string): Promise<void> {
    await this.#cf.bytes(['r2', 'buckets', 'create', '--name', name, '--quiet']);
  }

  async isBucketEmpty(name: string): Promise<boolean> {
    const args = ['r2', 'objects', 'list', '--bucket-name', name, '--per-page', '1'];
    return (await this.#cf.json(z.array(z.unknown()), args)).length === 0;
  }

  getObject(bucket: string, key: string): Promise<Bytes | null> {
    return orNull(this.#cf.bytes(['r2', 'objects', 'get', key, '--bucket-name', bucket]));
  }

  async putObject(bucket: string, key: string, bytes: Bytes, contentType: string): Promise<void> {
    await withTempFolder(async (folder) => {
      const file = join(folder, 'body');
      await writeFile(file, bytes);
      const target = ['r2', 'objects', 'put', key, '--bucket-name', bucket, '--file', file];
      await this.#cf.bytes([...target, '--content-type', contentType, '--quiet'], folder);
    });
  }

  async mediaDomains(bucket: string): Promise<readonly string[]> {
    const schema = z.object({ domains: z.array(z.object({ domain: z.string() })) });
    const args = ['r2', 'buckets', 'domains', 'custom', 'list', '--bucket-name', bucket];
    return (await this.#cf.json(schema, args)).domains.map(({ domain }) => domain);
  }

  async connectMediaDomain(bucket: string, zone: Zone, host: string): Promise<void> {
    const command = ['r2', 'buckets', 'domains', 'custom', 'create', bucket];
    const options = ['--domain', host, '--zone-id', zone.id, '--enabled', '--min-tls', '1.2'];
    await this.#cf.bytes([...command, ...options, '--quiet']);
  }

  async accessTeam(): Promise<string | null> {
    const schema = z.object({ auth_domain: z.string() });
    try {
      return (await this.#cf.json(schema, ['zero-trust', 'organization', 'get'])).auth_domain;
    } catch (error) {
      // Access hiç açılmamış hesapta Cloudflare hata döner.
      if (error instanceof CfError && error.code !== null) return null;
      throw error;
    }
  }

  async findAccessApp(domain: string): Promise<AccessApp | null> {
    const args = ['zero-trust', 'access', 'applications', 'list', '--per-page', '1000'];
    const apps = await this.#cf.json(z.array(z.unknown()), args);
    for (const app of apps) {
      // Alan adı olmayan uygulama türleri de listelenir.
      const parsed = accessAppSchema.safeParse(app).data;
      if (parsed?.domain === domain) return toAccessApp(parsed);
    }
    return null;
  }

  async createAccessApp(domain: string, email: string): Promise<AccessApp> {
    const body = {
      name: 'cfblog yönetim paneli',
      type: 'self_hosted',
      domain,
      session_duration: '24h',
      app_launcher_visible: false,
      http_only_cookie_attribute: true,
      policies: [
        { name: 'Blog sahibi', decision: 'allow', precedence: 1, include: [{ email: { email } }] },
      ],
    };
    const args = ['zero-trust', 'access', 'applications', 'create', '--body', JSON.stringify(body)];
    return toAccessApp(await this.#cf.json(accessAppSchema, args));
  }

  async turnstile(host: string): Promise<Turnstile> {
    const widgets = await this.#cf.json(widgetListSchema, [
      'turnstile',
      'widgets',
      'list',
      '--per-page',
      '1000',
    ]);
    const name = `cfblog ${host}`;
    const existing = widgets.find((widget) => widget.name === name);
    const args = existing
      ? ['get', existing.sitekey]
      : ['create', '--name', name, '--domains', host, '--widget-mode', 'managed'];
    const widget = await this.#cf.json(widgetSchema, ['turnstile', 'widgets', ...args]);
    return { siteKey: widget.sitekey, secret: widget.secret };
  }

  async canEmail(zone: Zone, address: string): Promise<boolean> {
    const settings = await this.#cf.json(z.object({ enabled: z.boolean() }), [
      'email-routing',
      'settings',
      'get',
      '--zone',
      zone.id,
    ]);
    if (!settings.enabled) return false;
    const schema = z.array(z.object({ email: z.string(), verified: z.string().nullish() }));
    const args = ['email-routing', 'addresses', 'list', '--per-page', '50'];
    const addresses = await this.#cf.json(schema, args);
    return addresses.some(
      ({ email, verified }) => email.toLowerCase() === address.toLowerCase() && !!verified,
    );
  }

  async deploy({ config, worker, assets, headers, redirects, secrets }: DeployFiles) {
    await withTempFolder(async (folder) => {
      const output = join(folder, '.cloudflare', 'output', 'v1');
      const target = join(output, 'workers', 'default');
      const write = async (path: string, content: string | Bytes) => {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, content);
      };
      const producer = { name: 'cfblog', version: '1' };
      const build = { producer, buildContext: { isPreview: false, mode: 'production' } };
      await write(join(output, 'config.json'), JSON.stringify(build));
      await write(join(target, 'worker.config.json'), JSON.stringify(config));
      await write(join(target, 'bundle', 'index.js'), worker);
      for (const [path, bytes] of assets) await write(join(target, 'assets', path), bytes);
      await write(join(target, 'assets', '_headers'), headers);
      await write(join(target, 'assets', '_redirects'), redirects);

      // Gizli değerler komut satırında görünmez; dosya klasörle birlikte silinir.
      const secretsFile = join(folder, 'secrets.json');
      await writePrivateFile(secretsFile, JSON.stringify(secrets));
      const hasSecrets = Object.keys(secrets).length > 0;
      // Panelin her yayını Worker'ı API'den günceller; `--force` olmadan `cf` bunu çakışma sayıp durur.
      // Worker'ın bu araçla kurulduğu ve arada yayın yapılmadığı önceden denetlenir.
      await this.#cf.bytes(
        ['deploy', '--prebuilt', '--force', ...(hasSecrets ? ['--secrets-file', secretsFile] : [])],
        folder,
      );
    });
  }
}

function toAccessApp({ aud, policies }: z.infer<typeof accessAppSchema>): AccessApp {
  const [policy, ...others] = policies;
  const isSimple = policy?.decision === 'allow' && others.length === 0;
  const rules = z.array(emailRuleSchema).safeParse(isSimple ? policy.include : null);
  return { audience: aud, emails: rules.data?.map(({ email }) => email.email) ?? null };
}

async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof CfError && error.isNotFound) return null;
    throw error;
  }
}

/** Toplam uzunluğu sınırı aşmayan gruplara böler. */
function inParts(statements: readonly string[], maxLength: number): readonly string[][] {
  const parts: string[][] = [];
  let length = Infinity;
  for (const statement of statements) {
    length += statement.length;
    if (length > maxLength) {
      parts.push([]);
      length = statement.length;
    }
    parts.at(-1)?.push(statement);
  }
  return parts;
}
