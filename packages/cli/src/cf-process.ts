import { execFile, spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const MAX_OUTPUT = 200 * 1024 * 1024;

const failureSchema = z.object({
  error: z.object({
    message: z.string(),
    status: z.number().optional(),
    errors: z.array(z.object({ code: z.number(), message: z.string() })).default([]),
    hint: z.string().optional(),
  }),
});

/** `cf` komutunun hatası. */
export class CfError extends Error {
  override readonly name = 'CfError';
  readonly code: number | null;
  readonly isNotFound: boolean;

  constructor(output: string) {
    const failure = parseFailure(output);
    const reasons = failure?.errors.map(({ code, message }) => `[${code}] ${message}`) ?? [];
    const text = failure
      ? [...(reasons.length > 0 ? reasons : [failure.message]), failure.hint ?? ''].join('\n')
      : output;
    super(text.trim() || 'cf komutu başarısız oldu.');
    this.code = failure?.errors[0]?.code ?? null;
    this.isNotFound = failure?.status === 404;
  }
}

/** `cf`, terminal dışında çalışırken hatayı stderr'in son satırına JSON olarak yazar. */
function parseFailure(output: string): z.infer<typeof failureSchema>['error'] | null {
  const lastLine = output.trim().split('\n').at(-1) ?? '';
  try {
    return failureSchema.parse(JSON.parse(lastLine)).error;
  } catch {
    return null;
  }
}

/**
 * Cloudflare'in komut satırı aracını çalıştırır. Boş bir geçici klasörde çalışır; kullanıcının
 * bulunduğu klasördeki `.env` veya yapılandırma dosyaları karışmasın.
 */
export class CfProcess {
  readonly #cli = join(dirname(require.resolve('cf/package.json')), 'bin', 'cf');
  #accountId: string | null = null;

  useAccount(id: string): void {
    this.#accountId = id;
  }

  async bytes(args: readonly string[], folder?: string): Promise<Uint8Array<ArrayBuffer>> {
    if (folder === undefined) return withTempFolder((temp) => this.bytes(args, temp));
    try {
      const { stdout } = await run(process.execPath, [this.#cli, ...args], {
        cwd: folder,
        env: this.#env(),
        encoding: 'buffer',
        maxBuffer: MAX_OUTPUT,
        windowsHide: true,
      });
      return new Uint8Array(stdout);
    } catch (error) {
      const output = z.object({ stderr: z.instanceof(Buffer) }).safeParse(error).data?.stderr;
      throw new CfError(output?.toString('utf8') ?? '');
    }
  }

  /** Çıktısı JSON olan bir komut. */
  async json<T>(schema: z.ZodType<T>, args: readonly string[]): Promise<T> {
    const text = new TextDecoder().decode(await this.bytes([...args, '--quiet']));
    return schema.parse(JSON.parse(text));
  }

  /** Kullanıcının yanıtlaması gereken komut (tarayıcıda giriş). */
  interactive(args: readonly string[]): Promise<void> {
    return withTempFolder(
      (cwd) =>
        new Promise((resolve, reject) => {
          const child = spawn(process.execPath, [this.#cli, ...args], {
            cwd,
            env: this.#env(),
            stdio: 'inherit',
          });
          child.on('error', reject);
          child.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new CfError('Cloudflare girişi tamamlanmadı.'));
          });
        }),
    );
  }

  #env(): NodeJS.ProcessEnv {
    return {
      ...process.env,
      ...(this.#accountId !== null && { CLOUDFLARE_ACCOUNT_ID: this.#accountId }),
    };
  }
}

export async function withTempFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'cfblog-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Yalnızca dosyanın sahibi okuyabilir. */
export function writePrivateFile(path: string, content: string): Promise<void> {
  return writeFile(path, content, { mode: 0o600 });
}
