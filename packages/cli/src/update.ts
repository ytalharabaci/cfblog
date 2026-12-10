import {
  type DeployRecord,
  fileUrlPath,
  hashFile,
  isProtectedPath,
  type Release,
} from '@cfblog/core';
import { type Bytes, CliError, type CloudflareAccount, type InstalledWorker } from './account.ts';
import { inParallel } from './in-parallel.ts';
import type { Deps } from './install.ts';
import { releaseOf, workerConfig } from './package-files.ts';
import { latestDeployId, SystemStore } from './store.ts';
import type { Web } from './web.ts';

const DOWNLOADS = 16;

export interface Installed {
  readonly databaseId: string;
  readonly host: string;
  readonly worker: InstalledWorker;
  readonly release: Release;
}

export async function findInstalled(account: CloudflareAccount): Promise<Installed> {
  const [worker, databaseId] = await Promise.all([account.worker(), account.findDatabase()]);
  const host = worker?.domains[0];
  const release = worker && (await new SystemStore(account).release());
  if (!worker || !databaseId || !host || !release) {
    throw new CliError('Bu hesapta tamamlanmış bir kurulum yok. Kurmak için: npx cfblog install');
  }
  return { databaseId, host, worker, release };
}

/** Worker'ı ve paneli yeniler. Yayındaki site aynen korunur. */
export async function update(
  { account, prompter, web, files }: Deps,
  { dryRun }: { readonly dryRun: boolean },
): Promise<void> {
  const { databaseId, host, worker, release } = await findInstalled(account);
  prompter.say(`Kurulu sürüm: ${release.version}\nBu paket:     ${files.version}`);
  if (release.id === files.id) {
    prompter.say('Blogunuz zaten güncel.');
    return;
  }
  if (isOlder(files.version, release.version)) {
    throw new CliError('Bu paket kurulu sürümden eski. En yenisi için: npx cfblog@latest update');
  }
  const notifyEmail = release.bindings.includes('MAILER') ? await ownerEmail(account, host) : null;
  const config = workerConfig(files, {
    domains: worker.domains,
    secretNames: worker.secretNames.filter((name) => release.bindings.includes(name)),
    notifyEmail,
  });

  const store = new SystemStore(account);
  const baseId = await latestDeployId(account, databaseId);
  const record = baseId === null ? null : await store.record(baseId);
  if (baseId !== null && !record) {
    throw new CliError(
      'Son yayının kaydı bulunamadı. Panelden "Siteyi yayınla" deyip yeniden deneyin.',
    );
  }
  const site = await downloadSite(web, host, record, (count) =>
    prompter.say(`Yayındaki site indiriliyor: ${count} dosya…`),
  );
  if (dryRun) {
    prompter.say('✓ Site eksiksiz indirildi.\n\nDeneme kipi: hiçbir şey değiştirilmedi.');
    return;
  }
  prompter.say('\nÖnce yedek almanızı öneririz: npx cfblog backup');
  if (!(await prompter.confirm('Güncellensin mi?'))) {
    throw new CliError('Vazgeçildi. Hiçbir şey değiştirilmedi.');
  }
  if ((await latestDeployId(account, databaseId)) !== baseId) {
    throw new CliError('Bu sırada panelden yayın yapıldı. Güncellemeyi yeniden çalıştırın.');
  }

  await account.deploy({
    config,
    worker: files.worker,
    assets: new Map([...site, ...files.panel]),
    headers: record?.headers ?? files.headers,
    redirects: record?.redirects ?? '',
    secrets: {},
  });
  prompter.say('✓ Worker ve panel');
  await store.writeRelease(releaseOf(files, config), files.worker);

  if (record) {
    // Yeni yayın kaydı, eski Worker'la hazırlanmış zamanlanmış sürümleri geçersiz kılar.
    const id = web.newId();
    const kept = Object.entries(record.files).filter(([path]) => !isProtectedPath(path));
    await store.writeRecord(id, {
      ...record,
      files: { ...Object.fromEntries(kept), ...files.manifest },
    });
    const now = web.now().toISOString();
    await account.query(
      databaseId,
      `INSERT INTO deploys (id, kind, status, files_changed, started_at, finished_at)
       VALUES ('${id}', 'rebuild', 'success', ${files.panel.size}, '${now}', '${now}')`,
    );
  }
  prompter.say(
    `✓ cfblog ${files.version} kuruldu\n\nSon adım: https://${host}/admin/ adresinde ` +
      '"Siteyi yayınla" düğmesine basın. Zamanlanmış yazılarınız da böyle yeniden hazırlanır.',
  );
}

/** Yayındaki her dosyayı indirir; biri bile eksik veya farklıysa durur. */
async function downloadSite(
  web: Web,
  host: string,
  record: DeployRecord | null,
  onStart: (count: number) => void,
): Promise<ReadonlyMap<string, Bytes>> {
  const entries = Object.entries(record?.files ?? {}).filter(([path]) => !isProtectedPath(path));
  onStart(entries.length);
  const files = new Map<string, Bytes>();
  await inParallel(entries, DOWNLOADS, async ([path, { hash }]) => {
    const response = await web.fetch(`https://${host}${encodeURI(fileUrlPath(path))}`, {
      headers: { 'Cache-Control': 'no-cache' },
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    if ((await hashFile(path, bytes)) !== hash) {
      throw new CliError(
        `Yayındaki "${path}" beklenenden farklı, güncelleme durduruldu. Hiçbir şey değişmedi.\n` +
          'Cloudflare panelinde "Email Address Obfuscation" gibi sayfayı değiştiren bir özellik ' +
          'açıksa kapatın; değilse panelden "Siteyi yayınla" deyip yeniden deneyin.',
      );
    }
    files.set(path, bytes);
  });
  return files;
}

/** Bildirimlerin gideceği adres: panele girebilen tek kişi. */
async function ownerEmail(account: CloudflareAccount, host: string): Promise<string> {
  const emails = (await account.findAccessApp(`${host}/admin`))?.emails ?? [];
  const [email] = emails;
  if (email === undefined || emails.length > 1) {
    throw new CliError('Panelin Access kuralı okunamadı; yalnızca tek e-posta içermelidir.');
  }
  return email;
}

function isOlder(version: string, than: string): boolean {
  return version.localeCompare(than, 'en', { numeric: true }) < 0;
}
