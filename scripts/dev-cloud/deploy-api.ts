import { hashFile, type SiteManifest, siteManifestSchema } from '@cfblog/core';
import { z } from 'zod';
import type { SiteStore } from './site-store.ts';

const FILES_PER_BUCKET = 20;

const metadataSchema = z.object({
  main_module: z.string(),
  assets: z.object({
    jwt: z.string(),
    config: z.object({ _headers: z.string(), _redirects: z.string() }),
  }),
  bindings: z.array(z.object({ name: z.string(), type: z.literal('inherit') })).min(1),
});
const deploymentSchema = z.object({ versions: z.array(z.object({ version_id: z.string() })) });

/** Cloudflare'in Worker yayınlama API'sinin, panelin kullandığı kadarı. */
export class FakeDeployApi {
  readonly #sessions = new Map<string, { manifest: SiteManifest; missing: Set<string> }>();
  readonly #versions = new Map<string, () => void>();

  readonly #store: SiteStore;
  readonly #apiToken: string;

  constructor(store: SiteStore, apiToken: string) {
    this.#store = store;
    this.#apiToken = apiToken;
  }

  async handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    const token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    if (pathname.endsWith('/assets/upload')) return this.#upload(request, token);
    if (token !== this.#apiToken) return failure(403, 10000, 'Authentication error');
    if (pathname.endsWith('/assets-upload-session')) return this.#openSession(request);
    if (pathname.endsWith('/versions')) return this.#createVersion(request);
    if (pathname.endsWith('/deployments')) return this.#deploy(request);
    return failure(404, 7003, 'No route');
  }

  async #openSession(request: Request): Promise<Response> {
    const { manifest } = z.object({ manifest: siteManifestSchema }).parse(await request.json());
    const hashes = [...new Set(Object.values(manifest).map(({ hash }) => hash))];
    const missing = hashes.filter((hash) => !this.#store.has(hash));
    const jwt = crypto.randomUUID();
    this.#sessions.set(jwt, { manifest, missing: new Set(missing) });
    const buckets = Array.from({ length: Math.ceil(missing.length / FILES_PER_BUCKET) }, (_, i) =>
      missing.slice(i * FILES_PER_BUCKET, (i + 1) * FILES_PER_BUCKET),
    );
    return success(200, { jwt, buckets });
  }

  async #upload(request: Request, token: string): Promise<Response> {
    const session = this.#sessions.get(token);
    if (!session) return failure(401, 10001, 'Invalid session');
    const form = await request.formData();
    for (const [hash, part] of form) {
      const path = Object.entries(session.manifest).find(([, file]) => file.hash === hash)?.[0];
      const text = typeof part === 'string' ? part : await part.text();
      const bytes = new Uint8Array(Buffer.from(text, 'base64'));
      if (path === undefined || (await hashFile(path, bytes)) !== hash) {
        return failure(400, 10021, 'Hash mismatch');
      }
      this.#store.write(hash, bytes);
      session.missing.delete(hash);
    }
    return session.missing.size === 0 ? success(201, { jwt: token }) : success(202, { jwt: null });
  }

  async #createVersion(request: Request): Promise<Response> {
    const form = await request.formData();
    const raw = form.get('metadata');
    const text = raw instanceof File ? await raw.text() : (raw ?? '');
    const { main_module, assets } = metadataSchema.parse(JSON.parse(text));
    const session = this.#sessions.get(assets.jwt);
    if (!session || session.missing.size > 0) return failure(400, 10022, 'Incomplete upload');
    if (!form.has(main_module)) return failure(400, 10023, 'Missing module');

    const id = crypto.randomUUID();
    const { _headers: headers, _redirects: redirects } = assets.config;
    this.#versions.set(id, () =>
      this.#store.deploy({ manifest: session.manifest, headers, redirects }),
    );
    return success(200, { id });
  }

  async #deploy(request: Request): Promise<Response> {
    const { versions } = deploymentSchema.parse(await request.json());
    const activate = this.#versions.get(versions[0]?.version_id ?? '');
    if (!activate) return failure(404, 10024, 'Unknown version');
    activate();
    return success(200, { id: crypto.randomUUID() });
  }
}

function success(status: number, result: object): Response {
  return Response.json({ success: true, errors: [], result }, { status });
}

function failure(status: number, code: number, message: string): Response {
  return Response.json({ success: false, errors: [{ code, message }] }, { status });
}
