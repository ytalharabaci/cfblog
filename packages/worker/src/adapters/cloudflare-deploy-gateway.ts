import {
  type Release,
  UnavailableError,
  UpstreamError,
  type VersionDeployer,
  type VersionUpload,
} from '@cfblog/core';
import { z } from 'zod';
import type { WorkerEnv } from '../env.ts';
import { cloudflareUrls } from './cloudflare-api.ts';

const configSchema = z.object({
  CF_API_TOKEN: z.string().min(1),
  CF_SCRIPT_NAME: z.string().regex(/^[a-z0-9-]+$/),
});
const failureSchema = z.object({
  errors: z.array(z.object({ code: z.number(), message: z.string() })),
});
const versionSchema = z.object({ result: z.object({ id: z.string() }) });

export interface BundleSource {
  readBundle(release: Release): Promise<R2ObjectBody | null>;
}

/** Cloudflare API'sine giden tek yol. Gövdeler çözülmeden akıtılır. */
export class CloudflareDeployGateway implements VersionDeployer {
  readonly #env: WorkerEnv;
  readonly #bundles: BundleSource;

  constructor(env: WorkerEnv, bundles: BundleSource) {
    this.#env = env;
    this.#bundles = bundles;
  }

  openSession(manifest: ReadableStream): Promise<Response> {
    const { scriptUrl, auth } = this.#config();
    return send(`${scriptUrl}/assets-upload-session`, manifest, {
      ...auth,
      'Content-Type': 'application/json',
    });
  }

  uploadFiles(sessionToken: string, contentType: string, body: ReadableStream): Promise<Response> {
    const { workersUrl } = this.#config();
    return send(`${workersUrl}/assets/upload?base64=true`, body, {
      Authorization: `Bearer ${sessionToken}`,
      'Content-Type': contentType,
    });
  }

  async upload(release: Release, upload: VersionUpload): Promise<string> {
    const { scriptUrl, auth } = this.#config();
    const bundle = await this.#bundles.readBundle(release);
    if (!bundle) throw new UnavailableError('Worker paketi depoda yok. Kurulumu yenileyin.');

    const form = streamForm(release, versionMetadata(release, upload), bundle);
    const [response] = await Promise.all([
      send(`${scriptUrl}/versions?bindings_inherit=strict`, form.body, {
        ...auth,
        'Content-Type': form.contentType,
      }),
      form.done,
    ]);
    return versionSchema.parse(await response.json()).result.id;
  }

  async activate(versionId: string): Promise<void> {
    const { scriptUrl, auth } = this.#config();
    const deployed = await send(
      `${scriptUrl}/deployments`,
      JSON.stringify({
        strategy: 'percentage',
        versions: [{ version_id: versionId, percentage: 100 }],
      }),
      { ...auth, 'Content-Type': 'application/json' },
    );
    await deployed.body?.cancel();
  }

  #config() {
    const config = configSchema.safeParse(this.#env);
    const urls = cloudflareUrls(this.#env);
    if (!config.success || !urls) {
      throw new UnavailableError('Yayınlama hazır değil: Cloudflare API bilgileri tanımlanmamış.');
    }
    const { CF_SCRIPT_NAME, CF_API_TOKEN } = config.data;
    const workersUrl = `${urls.account}/workers`;
    return {
      workersUrl,
      scriptUrl: `${workersUrl}/scripts/${CF_SCRIPT_NAME}`,
      auth: { Authorization: `Bearer ${CF_API_TOKEN}` },
    };
  }
}

async function send(
  url: string,
  body: ReadableStream | string,
  headers: Record<string, string>,
): Promise<Response> {
  const response = await fetch(url, { method: 'POST', body, headers });
  if (response.ok) return response;

  const failure = failureSchema.safeParse(await response.json().catch(() => null));
  const details = failure.data?.errors.map(({ code, message }) => `${message} (${code})`);
  throw new UpstreamError(
    `Cloudflare isteği reddetti: ${details?.join(', ') ?? `HTTP ${response.status}`}`,
  );
}

function versionMetadata(release: Release, upload: VersionUpload) {
  return {
    main_module: release.mainModule,
    compatibility_date: release.compatibilityDate,
    assets: {
      jwt: upload.completionToken,
      config: {
        html_handling: 'auto-trailing-slash',
        not_found_handling: '404-page',
        run_worker_first: release.runWorkerFirst,
        _headers: upload.headers,
        _redirects: upload.redirects,
      },
    },
    // Açıkça sayılır: `strict` kipinde eksik bir secret sessizce kaybolmaz, deploy hata verir.
    bindings: release.bindings.map((name) => ({ name, type: 'inherit' })),
  };
}

/** Paket belleğe alınmadan R2'den API'ye akar. */
function streamForm(release: Release, metadata: object, bundle: R2ObjectBody) {
  const boundary = `cfblog-${crypto.randomUUID()}`;
  const encoder = new TextEncoder();
  const part = (name: string, type: string) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"` +
    `${name === 'metadata' ? '' : `; filename="${name}"`}\r\nContent-Type: ${type}\r\n\r\n`;
  const head = encoder.encode(
    `${part('metadata', 'application/json')}${JSON.stringify(metadata)}\r\n` +
      part(release.mainModule, 'application/javascript+module'),
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const { readable, writable } = new FixedLengthStream(head.length + bundle.size + tail.length);

  const write = async (chunk: Uint8Array, close = false) => {
    const writer = writable.getWriter();
    await writer.write(chunk);
    if (close) await writer.close();
    else writer.releaseLock();
  };
  const pump = async () => {
    await write(head);
    await bundle.body.pipeTo(writable, { preventClose: true });
    await write(tail, true);
  };
  return { body: readable, contentType: `multipart/form-data; boundary=${boundary}`, done: pump() };
}
