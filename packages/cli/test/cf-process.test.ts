import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CfAccount } from '../src/cf-account.ts';
import { CfError, CfProcess } from '../src/cf-process.ts';

const ACCOUNT = 'a'.repeat(32);

/** Cloudflare'in verdiği yanıtlar: durum kodu, hata kodu, hata metni. */
const FAILURES: Readonly<Record<string, readonly [number, number, string]>> = {
  '/workers/workers/': [404, 10007, 'This Worker does not exist on your account.'],
  '/objects/': [404, 10007, 'The specified key does not exist.'],
  '/r2/buckets': [403, 10042, 'Please enable R2 through the Cloudflare Dashboard.'],
  '/access/organizations': [403, 9999, 'access.api.error.not_enabled'],
  '/d1/database': [400, 7003, 'Could not route to the database.'],
};

const server = createServer((request, response) => {
  const path = Object.keys(FAILURES).find((part) => request.url?.includes(part)) ?? '';
  const [status, code, message] = FAILURES[path] ?? [500, 1, `Beklenmeyen istek: ${request.url}`];
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(
    JSON.stringify({ success: false, errors: [{ code, message }], messages: [], result: null }),
  );
});

// Hata çıktısının biçimi `cf` sürümleri arasında değişebilir; bu yüzden gerçek `cf` çalışır.
describe('cf hataları', { timeout: 60_000 }, () => {
  const cf = new CfProcess();
  const account = new CfAccount(cf, ACCOUNT, 'sahip@example.com');

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    vi.stubEnv('CLOUDFLARE_API_BASE_URL', `http://127.0.0.1:${port}/client/v4`);
    vi.stubEnv('CLOUDFLARE_API_TOKEN', 'x'.repeat(40));
    cf.useAccount(ACCOUNT);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    server.close();
  });

  it.concurrent('kurulu olmayan Worker ve olmayan dosya hata sayılmaz', async () => {
    const [worker, object] = await Promise.all([
      account.worker(),
      account.getObject('cfblog', 'system/install.json'),
    ]);
    expect(worker).toBeNull();
    expect(object).toBeNull();
  });

  it.concurrent('R2 veya Access açılmamış hesabı tanır', async () => {
    await Promise.all([
      expect(account.buckets()).rejects.toThrow('Hesabınızda R2 açık değil'),
      expect(account.accessTeam()).resolves.toBeNull(),
    ]);
  });

  it.concurrent('diğer hataları okunur metinle iletir', async () => {
    const error: unknown = await account.createDatabase().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(CfError);
    expect(error).toMatchObject({
      message: '[7003] Could not route to the database.',
      code: 7003,
      isNotFound: false,
    });
  });
});

it('JSON olmayan çıktıyı olduğu gibi gösterir', () => {
  const error = new CfError('beklenmedik çökme\n');
  expect(error).toMatchObject({ message: 'beklenmedik çökme', code: null, isNotFound: false });
});
