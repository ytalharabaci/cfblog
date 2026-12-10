import { releaseSchema } from '@cfblog/core';
import { describe, expect, it } from 'vitest';
import { install } from '../src/install.ts';
import { update } from '../src/update.ts';
import { bytes, publish, setup } from './fake.ts';

const run = { dryRun: false };
const PAGES = {
  '/index.html': 'ana',
  '/404.html': 'yok',
  '/blog/ışık/index.html': 'yazı',
  '/feed.xml': '<rss/>',
};

async function installed() {
  const fake = await setup();
  await install(fake.deps, run);
  await publish(fake.account, fake.web, PAGES);
  // `fetch` adresi yüzde kodlar.
  fake.web.pages.set(encodeURI('/blog/ışık/'), 'yazı');
  const next = { ...fake.deps, files: await fake.packageFiles('worker 2', 'panel 2') };
  return { ...fake, next };
}

describe('update', () => {
  it('sitenin hiçbir dosyasını kaybetmeden Worker ve paneli yeniler', async () => {
    const { account, next } = await installed();
    await update(next, run);
    const { deployed } = account;
    expect([...(deployed?.assets.keys() ?? [])].sort()).toEqual(
      [...Object.keys(PAGES), '/admin/index.html'].sort(),
    );
    expect(deployed?.assets.get('/index.html')).toEqual(bytes('ana'));
    expect(deployed?.assets.get('/admin/index.html')).toEqual(bytes('panel 2'));
    expect(deployed).toMatchObject({ headers: 'H', redirects: 'R', secrets: {} });
    expect(deployed?.config).toMatchObject({ domains: ['example.com'] });

    const stored = account.objects.get('cfblog');
    const read = (key: string) =>
      JSON.parse(new TextDecoder().decode(stored?.get(key))) as Record<string, object>;
    const release = releaseSchema.parse(read('system/release.json'));
    expect(stored?.get(release.bundleKey)).toEqual(bytes('worker 2'));
    expect(release.bindings).toContain('CF_API_TOKEN');

    // Yeni bir yayın sayılır; eskisine göre hazırlanmış zamanlanmış sürümler geçersizleşir.
    const [latest, ...older] = account.tables.get('deploys') ?? [];
    expect(older).toHaveLength(1);
    const { files } = read(`system/manifests/${String(latest?.['id'])}.json`);
    expect(Object.keys(files ?? {}).sort()).toEqual([...(deployed?.assets.keys() ?? [])].sort());
  });

  it.each([
    ['bozuk', 'değişmiş içerik'],
    ['eksik', null],
  ])('%s dosyada hiçbir şeyi değiştirmeden durur', async (_name, content) => {
    const { account, web, next } = await installed();
    if (content === null) web.pages.delete('/feed.xml');
    else web.pages.set('/feed.xml', content);
    await expect(update(next, run)).rejects.toThrow('"/feed.xml" beklenenden farklı');
    expect(account.changes).toEqual([]);
  });

  it('sürerken panelden yayın yapılırsa durur', async () => {
    const { account, prompter, next } = await installed();
    prompter.confirm = async () => {
      account.tables.set('deploys', [{ id: 'yeni', status: 'success' }]);
      return true;
    };
    await expect(update(next, run)).rejects.toThrow('yayın yapıldı');
    expect(account.changes).toEqual([]);
  });

  it('güncelse, deneme kipindeyse veya kurulum yoksa dokunmaz', async () => {
    const { account, deps, next, prompter } = await installed();
    await update(deps, run);
    expect(prompter.output.at(-1)).toBe('Blogunuz zaten güncel.');
    await update(next, { dryRun: true });
    expect(account.changes).toEqual([]);

    const empty = await setup();
    await expect(update(empty.deps, run)).rejects.toThrow('npx cfblog install');
  });

  it('henüz yayınlanmamış kurulumu da günceller', async () => {
    const { deps, account, packageFiles } = await setup();
    await install(deps, run);
    await update({ ...deps, files: await packageFiles('worker 2', 'panel 2') }, run);
    expect(account.deployed?.headers).toBe('ilk başlıklar');
    expect(account.tables.has('deploys')).toBe(false);
  });

  it('e-posta bildirimini korur', async () => {
    const { deps, account, packageFiles } = await setup();
    account.emailReady = true;
    await install(deps, run);
    await update({ ...deps, files: await packageFiles('worker 2', 'panel 2') }, run);
    expect(account.deployed?.config).toMatchObject({
      env: { MAILER: { destinationAddress: 'sahip@example.com' } },
    });
  });
});
