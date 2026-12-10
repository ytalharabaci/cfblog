import { installInfoSchema, releaseSchema } from '@cfblog/core';
import { describe, expect, it } from 'vitest';
import { CliError } from '../src/account.ts';
import { install } from '../src/install.ts';
import { bytes, OWNER, publish, setup, TEAM, TOKEN } from './fake.ts';

const run = { dryRun: false };
const json = (content: Uint8Array | undefined): unknown =>
  JSON.parse(new TextDecoder().decode(content));

describe('install', () => {
  it('temiz hesaba sırasıyla kurar', async () => {
    const { deps, account, prompter } = await setup();
    await install(deps, run);
    expect(account.changes).toEqual([
      'createDatabase',
      'createBucket cfblog',
      'createBucket cfblog-media',
      // Panel hiçbir an girişsiz açık kalmaz.
      'createAccessApp',
      'deploy',
      'connectMediaDomain',
      'putObject system/install.json',
      expect.stringMatching(/^putObject system\/worker\//),
      'putObject system/release.json',
    ]);
    const stored = account.objects.get('cfblog');
    expect(installInfoSchema.parse(json(stored?.get('system/install.json')))).toEqual({
      baseUrl: 'https://example.com',
      mediaBaseUrl: 'https://media.example.com',
      turnstileSiteKey: 'site-anahtari',
    });
    const release = releaseSchema.parse(json(stored?.get('system/release.json')));
    expect(stored?.get(release.bundleKey)).toEqual(bytes('worker'));
    expect(Object.keys(release.files)).toEqual(['/admin/index.html']);
    expect(account.deployed).toMatchObject({
      headers: 'ilk başlıklar',
      secrets: { TEAM_DOMAIN: `https://${TEAM}`, POLICY_AUD: 'aud', OWNER_EMAIL: OWNER },
    });
    expect(prompter.output.at(-1)).toContain('https://example.com/admin/');
  });

  it('deneme kipinde ve onay verilmezse hiçbir şeyi değiştirmez', async () => {
    const { deps, account, prompter } = await setup();
    await install(deps, { dryRun: true });
    prompter.yes = false;
    await expect(install(deps, run)).rejects.toThrow('Vazgeçildi');
    expect(account.changes).toEqual([]);
  });

  it('gizli değerleri ekrana yazmaz', async () => {
    const { deps, prompter } = await setup();
    await install(deps, run);
    const output = prompter.output.join('\n');
    for (const secret of [TOKEN, 'cok-gizli-tuz', 'turnstile-gizli']) {
      expect(output).not.toContain(secret);
    }
  });

  it('her adımda kesilip yeniden çalıştırılabilir', async () => {
    const reference = await setup();
    await install(reference.deps, run);
    for (const step of reference.account.changes) {
      const { deps, account } = await setup();
      account.failOn = step;
      await expect(install(deps, run), step).rejects.toThrow('olmadı');
      account.failOn = null;
      await install(deps, run);
      const created = account.changes.filter((name) => name.startsWith('create'));
      expect(new Set(created).size, step).toBe(created.length);
      expect(account.objects.get('cfblog')?.has('system/release.json'), step).toBe(true);
    }
  });

  it('yalnızca verilen secret’ları sürüme devreder', async () => {
    const { deps, account, prompter } = await setup();
    prompter.secrets = [TOKEN, ''];
    await install(deps, run);
    const release = releaseSchema.parse(
      json(account.objects.get('cfblog')?.get('system/release.json')),
    );
    expect(release.bindings).toContain('CF_API_TOKEN');
    for (const name of ['CF_ANALYTICS_TOKEN', 'MAIL_FROM', 'MAILER']) {
      expect(release.bindings).not.toContain(name);
    }
  });

  it('e-posta bildirimi tek adrese kilitlenir', async () => {
    const { deps, account } = await setup();
    account.emailReady = true;
    await install(deps, run);
    expect(account.deployed?.config).toMatchObject({
      env: { MAILER: { destinationAddress: OWNER } },
    });
    expect(account.deployed?.secrets).toMatchObject({ MAIL_FROM: 'blog@example.com' });
  });

  it('adres önermez; yarım kalmış kurulum varsa nereden bildiğini söyler', async () => {
    const { deps, account, prompter } = await setup();
    const asked: string[] = [];
    prompter.ask = async (question: string, fallback: string) => {
      asked.push(`${question}: ${fallback}`);
      return question === 'Blogun adresi' ? 'example.com' : fallback;
    };
    await install(deps, { dryRun: true });
    expect(asked[0]).toBe('Blogun adresi: ');
    expect(prompter.output.join()).not.toContain('yarım kalmış');

    account.installed = { domains: ['example.com'], secretNames: ['POLICY_AUD'] };
    await install(deps, { dryRun: true });
    expect(prompter.output.join()).toContain('yarım kalmış bir kurulum bulundu: example.com');
  });

  it('geçersiz token’da kurulumdan önce durur', async () => {
    const { deps, account, web } = await setup();
    web.tokenStatus = 403;
    await expect(install(deps, run)).rejects.toThrow('Geçerli bir token');
    expect(account.changes).toEqual([]);
  });

  it('panel girişsiz açılıyorsa uyarır', async () => {
    const { deps, prompter, web } = await setup();
    web.adminStatus = 200;
    await install(deps, run);
    expect(prompter.output.join('\n')).toMatch(/Cloudflare girişine yönlenmiyor \(HTTP 200\)/);
  });

  it('alt alan adında en yakın alan adını ve tek düzeyli görsel adresini kullanır', async () => {
    const { deps, account, prompter } = await setup();
    account.zoneList = [{ id: 'z1', name: 'example.com' }];
    prompter.answers = { 'Blogun adresi': 'https://Gunluk.example.com/' };
    await install(deps, run);
    expect(account.domains.get('cfblog-media')).toEqual(['gunluk-media.example.com']);
  });

  type Fake = Awaited<ReturnType<typeof setup>>;
  it.each<[string, (fake: Fake) => unknown, string]>([
    ['dolu adres', ({ account }) => account.dns.add('example.com'), 'DNS kaydı'],
    ['dolu görsel adresi', ({ account }) => account.dns.add('media.example.com'), 'DNS kaydı'],
    [
      'yabancı Worker',
      ({ account }) => (account.installed = { domains: [], secretNames: ['X'] }),
      'bu araçla kurulmamış',
    ],
    [
      'dolu yabancı depo',
      ({ account }) => account.objects.set('cfblog-media', new Map([['x', bytes('x')]])),
      'dolu bir R2',
    ],
    [
      'dolu yabancı veritabanı',
      ({ account }) => {
        account.databaseId = 'db';
        account.tables.set('musteriler', []);
      },
      'dolu bir D1',
    ],
    [
      'başkasına açık Access kuralı',
      ({ account }) =>
        account.apps.set('example.com/admin', { audience: 'x', emails: [OWNER, 'x@y.z'] }),
      'farklı bir giriş kuralı',
    ],
    [
      'herkese açık Access kuralı',
      ({ account }) => account.apps.set('example.com/admin', { audience: 'x', emails: null }),
      'farklı bir giriş kuralı',
    ],
    ['Zero Trust kapalı', ({ account }) => (account.team = null), 'Zero Trust açık değil'],
    [
      'dışarıya açık kapalı depo',
      ({ account }) => {
        account.objects.set('cfblog', new Map());
        account.domains.set('cfblog', ['x.example.com']);
      },
      'dışarıya kapalı olmalı',
    ],
    [
      'bilinmeyen alan adı',
      ({ prompter }) => (prompter.answers['Blogun adresi'] = 'baska.com'),
      'bulunamadı',
    ],
  ])('durur: %s', async (_name, prepare, message) => {
    const fake = await setup();
    prepare(fake);
    const result = install(fake.deps, run);
    await expect(result).rejects.toThrow(CliError);
    await expect(result).rejects.toThrow(message);
    expect(fake.account.changes).toEqual([]);
  });

  it('yayındaki blogun üzerine kurmaz', async () => {
    const { deps, account, web } = await setup();
    await install(deps, run);
    await publish(account, web, { '/index.html': 'site' });
    await expect(install(deps, run)).rejects.toThrow('npx cfblog update');
    expect(account.changes).toEqual([]);
  });
});
