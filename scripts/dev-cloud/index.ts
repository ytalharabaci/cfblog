import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { Plugin } from 'vite';
import { FakeDeployApi } from './deploy-api.ts';
import { SiteStore } from './site-store.ts';
import { devCloudDir } from './state-dir.ts';

const PORT = 4174;
export const DEV_CLOUD_URL = `http://localhost:${PORT}`;
const OWNER = 'sahip@example.com';
const AUDIENCE = 'dev';
const API_TOKEN = 'dev-token';

/** Worker'ın yerelde kullanacağı ayarlar. Gerçek hesap bilgisi içermez. */
export const devEnvironment = {
  TEAM_DOMAIN: DEV_CLOUD_URL,
  POLICY_AUD: AUDIENCE,
  OWNER_EMAIL: OWNER,
  CF_API_TOKEN: API_TOKEN,
  CF_ACCOUNT_ID: '0'.repeat(32),
  CF_SCRIPT_NAME: 'cfblog',
} as const;

/**
 * Yerel geliştirmede Cloudflare'in yerini tutar: Access girişi, deploy API'si ve yayınlanan
 * site. Worker'daki oturum doğrulaması atlanmaz; istekler gerçekten imzalanır.
 */
export function devCloud(): Plugin {
  return {
    name: 'cfblog:dev-cloud',
    async configureServer(vite) {
      const keys = await generateKeyPair('RS256');
      const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'dev', alg: 'RS256', use: 'sig' };
      const sign = () =>
        new SignJWT({ email: OWNER })
          .setProtectedHeader({ alg: 'RS256', kid: 'dev' })
          .setIssuedAt()
          .setIssuer(DEV_CLOUD_URL)
          .setAudience(AUDIENCE)
          .setExpirationTime('10m')
          .sign(keys.privateKey);

      // Access gibi davranır: oturumu isteğe ekler.
      vite.middlewares.use('/admin/api', (req, _res, next) => {
        sign().then((token) => {
          setHeader(req, 'cf-access-jwt-assertion', token);
          next();
        }, next);
      });

      const store = new SiteStore(devCloudDir);
      const api = new FakeDeployApi(store, API_TOKEN);
      const server = createServer((req, res) => {
        route(req, res).catch((error: unknown) => {
          vite.config.logger.error(String(error));
          res.writeHead(500).end();
        });
      });

      async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const url = new URL(req.url ?? '/', DEV_CLOUD_URL);
        if (url.pathname === '/cdn-cgi/access/certs') {
          await send(res, Response.json({ keys: [jwk] }));
        } else if (url.pathname.startsWith('/accounts/')) {
          await send(res, await api.handle(toRequest(req, url)));
        } else if (url.pathname.startsWith('/media/')) {
          const origin = vite.resolvedUrls?.local[0] ?? 'http://localhost:5173/';
          await send(res, await fetch(`${origin}admin/api/media/files${url.pathname}`));
        } else {
          const { status, headers, body } = store.serve(decodeURIComponent(url.pathname));
          res.writeHead(status, headers).end(body);
        }
      }

      server.listen(PORT, 'localhost');
      vite.httpServer?.once('close', () => server.close());
      vite.httpServer?.once('listening', () =>
        vite.config.logger.info(`\n  Panel: /admin/ · Yayınlanan site: ${DEV_CLOUD_URL}\n`),
      );
    },
  };
}

function setHeader(req: IncomingMessage, name: string, value: string): void {
  req.headers[name] = value;
  req.rawHeaders.push(name, value);
}

function toRequest(req: IncomingMessage, url: URL): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(name, value);
  }
  return new Request(url, {
    method: req.method ?? 'GET',
    headers,
    body: Readable.toWeb(req) as ReadableStream<Uint8Array>,
    duplex: 'half',
  } as RequestInit);
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  const body = Buffer.from(await response.arrayBuffer());
  const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
  res.writeHead(response.status, { 'Content-Type': type }).end(body);
}
