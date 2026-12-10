import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import { migrate } from '../src/adapters/migrations.ts';
import { createApp } from '../src/app.ts';

export const TEAM_DOMAIN = 'https://test.cloudflareaccess.com';
export const POLICY_AUD = 'test-aud';
export const OWNER_EMAIL = 'sahip@example.com';
export const db = env.DB;

const keys = await generateKeyPair('RS256');
export const otherKeys = await generateKeyPair('RS256');

export const app = createApp({ keySetFor: () => async () => keys.publicKey });
export const bucket = env.BUCKET;
export const API_TOKEN = 'cok-gizli-token';
export const appEnv = {
  DB: db,
  BUCKET: bucket,
  MEDIA: env.MEDIA,
  TEAM_DOMAIN,
  POLICY_AUD,
  OWNER_EMAIL,
  CF_API_TOKEN: API_TOKEN,
  CF_ACCOUNT_ID: 'a'.repeat(32),
  CF_SCRIPT_NAME: 'cfblog',
  SITE_SALT: 'tuz',
  TURNSTILE_SECRET: 'turnstile-gizli',
};

export interface TokenOptions {
  readonly claims?: JWTPayload;
  readonly issuer?: string;
  readonly audience?: string;
  readonly expiresAt?: number;
  readonly key?: typeof keys.privateKey;
}

export function signToken(email: string, options: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(options.claims ?? { email })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt(now - 60)
    .setIssuer(options.issuer ?? TEAM_DOMAIN)
    .setAudience(options.audience ?? POLICY_AUD)
    .setExpirationTime(options.expiresAt ?? now + 300)
    .sign(options.key ?? keys.privateKey);
}

export async function request(
  path: string,
  init: {
    method?: string;
    token?: string;
    body?: unknown;
    env?: object;
    headers?: Record<string, string>;
  } = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const headers = new Headers(init.headers);
  if (init.token !== undefined) headers.set('Cf-Access-Jwt-Assertion', init.token);
  if (init.body !== undefined) {
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    // Gerçek istekte tarayıcı ekler.
    const text = typeof init.body === 'string' ? init.body : JSON.stringify(init.body);
    headers.set('Content-Length', String(new TextEncoder().encode(text).length));
  }
  const context = createExecutionContext();
  const response = await app.request(
    path,
    {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined && {
        body: typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
      }),
    },
    init.env ?? appEnv,
    context,
  );
  const text = await response.text();
  await waitOnExecutionContext(context);
  let body: unknown = text;
  if (response.headers.get('Content-Type')?.includes('json')) body = JSON.parse(text);
  return { status: response.status, headers: response.headers, body };
}

/** Önceki testin kayıtlarını siler ve şemayı hazırlar. */
export async function resetDatabase(): Promise<void> {
  await migrate(db);
  await db.batch(
    [
      'pending_versions',
      'comments',
      'likes',
      'post_stats',
      'redirects',
      'post_revisions',
      'posts',
      'terms',
      'media',
      'deploys',
      'packages',
      'webhooks',
      'site_settings',
    ].map((table) =>
      db.prepare(
        `DELETE FROM ${table}${table === 'site_settings' ? " WHERE key <> 'schema_version'" : ''}`,
      ),
    ),
  );
}
