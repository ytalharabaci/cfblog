import { CORE_VERSION, createPackageFiles, hashFile } from '@cfblog/core';
import type {
  AccessApp,
  Bytes,
  CloudflareAccount,
  DeployFiles,
  InstalledWorker,
  Row,
  Zone,
} from '../src/account.ts';
import type { Deps } from '../src/install.ts';
import type { Prompter } from '../src/prompter.ts';
import type { Web } from '../src/web.ts';

export const bytes = (text: string): Bytes => new TextEncoder().encode(text);
export const TEAM = 'takim.cloudflareaccess.com';
export const OWNER = 'sahip@example.com';
export const TOKEN = 'gizli-token-gizli-token-gizli';
const CHANGES = /^(?:create|put|connect|deploy|run)/;

/** Bellekteki Cloudflare hesabı. `failOn` verilen adımda hata verir. */
export class FakeAccount implements CloudflareAccount {
  readonly id = 'a'.repeat(32);
  readonly email = OWNER;
  readonly calls: string[] = [];
  failOn: string | null = null;

  zoneList: Zone[] = [
    { id: 'z1', name: 'example.com' },
    { id: 'z2', name: 'blog.example.com' },
  ];
  dns = new Set<string>();
  installed: InstalledWorker | null = null;
  databaseId: string | null = null;
  tables = new Map<string, Row[]>();
  objects = new Map<string, Map<string, Bytes>>();
  domains = new Map<string, string[]>();
  apps = new Map<string, AccessApp>();
  team: string | null = TEAM;
  emailReady = false;
  deployed: DeployFiles | null = null;
  sql: string[] = [];

  /** Hesabı değiştiren çağrılar. */
  get changes(): readonly string[] {
    return this.calls.filter((name) => CHANGES.test(name));
  }

  #call(name: string): void {
    if (name === this.failOn) throw new Error(`${name} olmadı`);
    this.calls.push(name);
  }

  async zones() {
    return this.zoneList;
  }
  async hasDnsRecord(_zone: Zone, host: string) {
    return this.dns.has(host);
  }
  async worker() {
    return this.installed;
  }
  async findDatabase() {
    return this.databaseId;
  }
  async createDatabase() {
    this.#call('createDatabase');
    return (this.databaseId = 'db');
  }
  async query(_id: string, sql: string): Promise<readonly Row[]> {
    if (sql.includes('sqlite_master')) return [...this.tables.keys()].map((name) => ({ name }));
    if (sql.startsWith('INSERT INTO deploys')) {
      const id = /VALUES \('([^']+)'/.exec(sql)?.[1] ?? '';
      this.tables.get('deploys')?.unshift({ id, status: 'success' });
      return [];
    }
    const table = /FROM (\w+)/.exec(sql)?.[1] ?? '';
    const rows = this.tables.get(table) ?? [];
    if (sql.includes('COUNT(*)')) return [{ n: rows.length }];
    const key = /key = '(\w+)'/.exec(sql)?.[1];
    if (key) return rows.filter((row) => row['key'] === key);
    const [, limit, offset] = /LIMIT (\d+)(?: OFFSET (\d+))?/.exec(sql) ?? [];
    const start = Number(offset ?? 0);
    return rows.slice(start, start + Number(limit ?? 1000));
  }
  async runSql(_id: string, statements: readonly string[]) {
    this.#call('runSql');
    this.sql.push(...statements);
  }
  async buckets() {
    return [...this.objects.keys()];
  }
  async createBucket(name: string) {
    this.#call(`createBucket ${name}`);
    this.objects.set(name, new Map());
  }
  async isBucketEmpty(name: string) {
    return (this.objects.get(name)?.size ?? 0) === 0;
  }
  async getObject(bucket: string, key: string) {
    return this.objects.get(bucket)?.get(key) ?? null;
  }
  async putObject(bucket: string, key: string, content: Bytes) {
    this.#call(`putObject ${key.replace(/[0-9a-f.-]{14,}/, ':id')}`);
    this.objects.get(bucket)?.set(key, content);
  }
  async mediaDomains(bucket: string) {
    return this.domains.get(bucket) ?? [];
  }
  async connectMediaDomain(bucket: string, _zone: Zone, host: string) {
    this.#call('connectMediaDomain');
    this.domains.set(bucket, [host]);
    this.dns.add(host);
  }
  async accessTeam() {
    return this.team;
  }
  async findAccessApp(domain: string) {
    return this.apps.get(domain) ?? null;
  }
  async createAccessApp(domain: string, email: string) {
    this.#call('createAccessApp');
    const app = { audience: 'aud', emails: [email] };
    this.apps.set(domain, app);
    return app;
  }
  async turnstile() {
    return { siteKey: 'site-anahtari', secret: 'turnstile-gizli' };
  }
  async canEmail() {
    return this.emailReady;
  }
  async deploy(files: DeployFiles) {
    this.#call('deploy');
    this.deployed = files;
    const { domains, env } = files.config as { domains: string[]; env: Record<string, object> };
    const secretNames = Object.keys(env).filter((name) => /^[A-Z_]+$/.test(name));
    this.installed = { domains, secretNames };
    for (const host of domains) this.dns.add(host);
  }
}

export class FakePrompter implements Prompter {
  readonly output: string[] = [];
  answers: Record<string, string> = {};
  secrets: string[] = [];
  yes = true;

  say(text: string): void {
    this.output.push(text);
  }
  async ask(question: string, fallback = '') {
    return this.answers[question] ?? fallback;
  }
  async askSecret() {
    return this.secrets.shift() ?? TOKEN;
  }
  async confirm() {
    return this.yes;
  }
}

/** `pages`: yayındaki site. Panel istekleri Access'e yönlenir. */
export class FakeWeb implements Web {
  pages = new Map<string, string>();
  adminStatus = 302;
  tokenStatus = 200;
  #ids = 0;

  async fetch(url: string): Promise<Response> {
    const { pathname, host } = new URL(url);
    if (host === 'api.cloudflare.com') return new Response('{}', { status: this.tokenStatus });
    if (pathname.startsWith('/admin/')) {
      return new Response(null, {
        status: this.adminStatus,
        headers: { Location: `https://${TEAM}/cdn-cgi/access/login` },
      });
    }
    const page = this.pages.get(pathname);
    return new Response(page ?? 'yok', { status: page === undefined ? 404 : 200 });
  }
  async wait() {}
  now = () => new Date('2026-12-10T12:00:00Z');
  newId = () => `00000000-0000-4000-8000-${String(++this.#ids).padStart(12, '0')}`;
  newSalt = () => 'cok-gizli-tuz';
}

const CONFIG = {
  name: 'cfblog',
  compatibilityDate: '2026-11-01',
  assets: { runWorkerFirst: ['/api/*'] },
  env: {
    DB: { type: 'd1' },
    BUCKET: { type: 'r2' },
    MEDIA: { type: 'r2' },
    MAILER: { type: 'send-email' },
    TEAM_DOMAIN: { type: 'secret' },
    POLICY_AUD: { type: 'secret' },
    OWNER_EMAIL: { type: 'secret' },
    CF_API_TOKEN: { type: 'secret' },
    SITE_SALT: { type: 'secret' },
    CF_ANALYTICS_TOKEN: { type: 'secret' },
    MAIL_FROM: { type: 'secret' },
  },
};

export async function setup(worker = 'worker', panel = 'panel') {
  const account = new FakeAccount();
  const prompter = new FakePrompter();
  const web = new FakeWeb();
  prompter.answers = { 'Blogun adresi': 'example.com' };
  const packageFiles = (code: string, html: string) =>
    createPackageFiles({
      version: CORE_VERSION,
      config: CONFIG,
      worker: bytes(code),
      panel: new Map([['/admin/index.html', bytes(html)]]),
      headers: 'ilk başlıklar',
    });
  const deps: Deps = { account, prompter, web, files: await packageFiles(worker, panel) };
  return { account, prompter, web, deps, packageFiles };
}

/** Kurulu ve yayında bir blog. */
export async function publish(account: FakeAccount, web: FakeWeb, pages: Record<string, string>) {
  const id = web.newId();
  const files: Record<string, { hash: string; size: number }> = {
    '/admin/eski.js': { hash: '0'.repeat(32), size: 1 },
  };
  for (const [path, content] of Object.entries(pages)) {
    files[path] = { hash: await hashFile(path, bytes(content)), size: content.length };
    web.pages.set(path.replace(/index\.html$/, '').replace(/\.html$/, ''), content);
  }
  const record = { files, headers: 'H', redirects: 'R' };
  account.objects.get('cfblog')?.set(`system/manifests/${id}.json`, bytes(JSON.stringify(record)));
  account.tables.set('deploys', [{ id, status: 'success' }]);
  account.calls.length = 0;
}
