import { type InstallInfo, releaseOf } from '@cfblog/core';
import { z } from 'zod';
import {
  type AccessApp,
  CliError,
  type CloudflareAccount,
  MEDIA_BUCKET,
  PRIVATE_BUCKET,
  type Zone,
} from './account.ts';
import { type PackageFiles, workerConfig } from './package-files.ts';
import type { Prompter } from './prompter.ts';
import { latestDeployId, SystemStore, tableNames } from './store.ts';
import { ANALYTICS_TOKEN, askToken, DEPLOY_TOKEN } from './tokens.ts';
import { checkInstallation } from './check.ts';
import type { Web } from './web.ts';

export interface Deps {
  readonly account: CloudflareAccount;
  readonly prompter: Prompter;
  readonly web: Web;
  readonly files: PackageFiles;
}

interface Plan {
  readonly zone: Zone;
  readonly host: string;
  readonly mediaZone: Zone;
  readonly mediaHost: string;
  readonly ownerEmail: string;
  readonly team: string;
  readonly notifyEmail: string | null;
  readonly databaseId: string | null;
  readonly buckets: readonly string[];
  readonly hasMediaDomain: boolean;
  readonly accessApp: AccessApp | null;
}

const hostSchema = z
  .string()
  .regex(/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/);

/** Önce yalnızca bakar ve planı gösterir; onaydan sonra uygular. Yeniden çalıştırılabilir. */
export async function install(deps: Deps, { dryRun }: { readonly dryRun: boolean }): Promise<void> {
  const { prompter, account, web } = deps;
  const plan = await inspect(deps);
  prompter.say(describe(plan));
  if (dryRun) {
    prompter.say('\nDeneme kipi: hiçbir şey değiştirilmedi.');
    return;
  }
  if (!(await prompter.confirm('\nDevam edilsin mi?'))) {
    throw new CliError('Vazgeçildi. Hiçbir şey değiştirilmedi.');
  }
  const deployToken = await askToken(DEPLOY_TOKEN, account, prompter, web);
  const analyticsToken = await askToken(ANALYTICS_TOKEN, account, prompter, web);
  await apply(deps, plan, deployToken ?? '', analyticsToken);
}

async function inspect({ account, prompter }: Deps): Promise<Plan> {
  const zones = await account.zones();
  if (zones.length === 0) {
    throw new CliError(
      'Hesabınızda etkin bir alan adı yok. Önce alan adınızı Cloudflare’e ekleyin: https://dash.cloudflare.com/?to=/:account/domains',
    );
  }
  const worker = await account.worker();
  const isOurs = worker?.secretNames.includes('POLICY_AUD') ?? false;
  if (worker && !isOurs) {
    throw new CliError(
      'Hesabınızda "cfblog" adında, bu araçla kurulmamış bir Worker var. Üzerine yazılmadı.',
    );
  }
  const databaseId = await account.findDatabase();
  if (databaseId !== null && (await latestDeployId(account, databaseId)) !== null) {
    throw new CliError('cfblog zaten kurulu ve yayında. Güncellemek için: npx cfblog update');
  }
  const buckets = await account.buckets();
  if (!isOurs) await refuseForeign(account, databaseId, buckets);

  const installed = worker?.domains[0];
  if (installed !== undefined) {
    prompter.say(
      `Cloudflare hesabınızda yarım kalmış bir kurulum bulundu: ${installed}\n` +
        'Köşeli parantez içindekiler öneridir; kabul etmek için Enter’a basın.\n',
    );
  }
  const host = await askHost(prompter, 'Blogun adresi', installed ?? '');
  if (worker?.domains.some((domain) => domain !== host)) {
    throw new CliError(`cfblog şu anda ${worker.domains.join(', ')} adresine bağlı.`);
  }
  const zone = zoneOf(zones, host);
  const suggestion = host === zone.name ? `media.${host}` : host.replace(/^([^.]+)\./, '$1-media.');
  const mediaHost = await askHost(prompter, 'Görsellerin adresi', suggestion);
  if (mediaHost === host) throw new CliError('Blog ve görseller ayrı adreslerde olmalı.');
  const mediaZone = zoneOf(zones, mediaHost);

  const mediaDomains = buckets.includes(MEDIA_BUCKET)
    ? await account.mediaDomains(MEDIA_BUCKET)
    : [];
  const hasMediaDomain = mediaDomains.includes(mediaHost);
  const privateDomains = buckets.includes(PRIVATE_BUCKET)
    ? await account.mediaDomains(PRIVATE_BUCKET)
    : [];
  if (privateDomains.length > 0) {
    throw new CliError(
      `"${PRIVATE_BUCKET}" R2 deposu dışarıya kapalı olmalı ama ${privateDomains.join(', ')} ` +
        'adresine bağlı. Cloudflare panelinden bu bağlantıyı kaldırıp yeniden deneyin.',
    );
  }
  if (!worker?.domains.includes(host)) await refuseTaken(account, zone, host);
  if (!hasMediaDomain) await refuseTaken(account, mediaZone, mediaHost);

  const ownerEmail = z
    .email()
    .safeParse(await prompter.ask('Panele girecek e-posta', account.email)).data;
  if (ownerEmail === undefined) throw new CliError('Geçerli bir e-posta adresi yazın.');

  const team = await account.accessTeam();
  if (team === null) {
    throw new CliError(
      'Hesabınızda Cloudflare Zero Trust açık değil. Şu sayfada ücretsiz planı seçip bir takım ' +
        `adı verin, sonra yeniden deneyin:\nhttps://one.dash.cloudflare.com/${account.id}`,
    );
  }
  const accessApp = await account.findAccessApp(`${host}/admin`);
  if (accessApp) refuseOpenAccess(accessApp, ownerEmail);

  const canEmail = await account.canEmail(zone, ownerEmail);
  const wantsEmail =
    canEmail && (await prompter.confirm(`Yeni yorumlar ${ownerEmail} adresine bildirilsin mi?`));
  return {
    zone,
    host,
    mediaZone,
    mediaHost,
    ownerEmail,
    team,
    notifyEmail: wantsEmail ? ownerEmail : null,
    databaseId,
    buckets,
    hasMediaDomain,
    accessApp,
  };
}

/** Aynı adlı ama dolu bir kaynak başka bir projenin olabilir. */
async function refuseForeign(
  account: CloudflareAccount,
  databaseId: string | null,
  buckets: readonly string[],
): Promise<void> {
  if (databaseId !== null && (await tableNames(account, databaseId)).length > 0) {
    throw new CliError('Hesabınızda "cfblog" adında dolu bir D1 veritabanı var. Dokunulmadı.');
  }
  for (const bucket of [PRIVATE_BUCKET, MEDIA_BUCKET]) {
    if (buckets.includes(bucket) && !(await account.isBucketEmpty(bucket))) {
      throw new CliError(`Hesabınızda "${bucket}" adında dolu bir R2 deposu var. Dokunulmadı.`);
    }
  }
}

async function refuseTaken(account: CloudflareAccount, zone: Zone, host: string): Promise<void> {
  if (await account.hasDnsRecord(zone, host)) {
    throw new CliError(
      `${host} adresinde zaten bir DNS kaydı var. Başka bir adres seçin veya kaydı kaldırın.`,
    );
  }
}

function refuseOpenAccess({ emails }: AccessApp, ownerEmail: string): void {
  const [email, ...others] = emails ?? [];
  if (email?.toLowerCase() !== ownerEmail.toLowerCase() || others.length > 0) {
    throw new CliError(
      'Bu adres için Cloudflare Access’te farklı bir giriş kuralı var. Kuralı yalnızca ' +
        `${ownerEmail} girebilecek şekilde düzeltin veya uygulamayı silip yeniden deneyin.`,
    );
  }
}

async function askHost(prompter: Prompter, question: string, fallback: string): Promise<string> {
  for (;;) {
    const answer = await prompter.ask(question, fallback);
    const host = answer
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '');
    if (hostSchema.safeParse(host).success) return host;
    prompter.say('Geçerli bir adres yazın, örnek: blog.ornek.com');
  }
}

function zoneOf(zones: readonly Zone[], host: string): Zone {
  const matches = zones.filter(({ name }) => host === name || host.endsWith(`.${name}`));
  const zone = matches.sort((a, b) => b.name.length - a.name.length)[0];
  if (!zone) throw new CliError(`${host} için alan adı bu Cloudflare hesabında bulunamadı.`);
  return zone;
}

function describe(plan: Plan): string {
  const state = (exists: boolean) => (exists ? 'var, kullanılacak' : 'oluşturulacak');
  return [
    '\nYapılacaklar:',
    `  Blog adresi       https://${plan.host}`,
    `  Görsel adresi     https://${plan.mediaHost} (${plan.hasMediaDomain ? 'bağlı' : 'bağlanacak'})`,
    `  Panele girecek    ${plan.ownerEmail}`,
    `  D1 veritabanı     ${state(plan.databaseId !== null)}`,
    `  Kapalı R2 deposu  ${state(plan.buckets.includes(PRIVATE_BUCKET))}`,
    `  Görsel R2 deposu  ${state(plan.buckets.includes(MEDIA_BUCKET))}`,
    `  Access girişi     ${state(plan.accessApp !== null)}`,
    '  Turnstile         oluşturulacak veya var olan kullanılacak',
    `  E-posta bildirimi ${plan.notifyEmail === null ? 'kapalı' : 'açık'}`,
    '  Worker            yüklenecek',
  ].join('\n');
}

async function apply(
  { account, prompter, web, files }: Deps,
  plan: Plan,
  deployToken: string,
  analyticsToken: string | null,
): Promise<void> {
  const { host, mediaHost, ownerEmail, zone, notifyEmail } = plan;
  const step = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
    const result = await work();
    prompter.say(`✓ ${name}`);
    return result;
  };
  prompter.say('');
  await step('Veritabanı', async () => plan.databaseId ?? (await account.createDatabase()));
  for (const bucket of [PRIVATE_BUCKET, MEDIA_BUCKET]) {
    if (plan.buckets.includes(bucket)) continue;
    await step(`R2 deposu: ${bucket}`, () => account.createBucket(bucket));
  }
  // Panel bir an bile açıkta kalmasın: giriş, Worker'dan önce kurulur.
  const access = await step(
    'Access girişi',
    async () => plan.accessApp ?? (await account.createAccessApp(`${host}/admin`, ownerEmail)),
  );
  const turnstile = await step('Turnstile', () => account.turnstile(host));

  const secrets: Record<string, string> = {
    TEAM_DOMAIN: `https://${plan.team}`,
    POLICY_AUD: access.audience,
    OWNER_EMAIL: ownerEmail,
    CF_API_TOKEN: deployToken,
    CF_ACCOUNT_ID: account.id,
    CF_SCRIPT_NAME: files.config.name,
    SITE_SALT: web.newSalt(),
    TURNSTILE_SECRET: turnstile.secret,
    ...(analyticsToken !== null && { CF_ANALYTICS_TOKEN: analyticsToken }),
    ...(notifyEmail !== null && { MAIL_FROM: `blog@${zone.name}` }),
  };
  const config = workerConfig(files, {
    domains: [host],
    secretNames: Object.keys(secrets),
    notifyEmail,
  });
  const { worker, panel, headers } = files;
  await step('Worker ve panel', () =>
    account.deploy({ config, worker, assets: panel, headers, redirects: '', secrets }),
  );
  if (!plan.hasMediaDomain) {
    await step('Görsel adresi', () =>
      account.connectMediaDomain(MEDIA_BUCKET, plan.mediaZone, mediaHost),
    );
  }
  await step('Kurulum kaydı', async () => {
    const store = new SystemStore(account);
    const info: InstallInfo = {
      baseUrl: `https://${host}`,
      mediaBaseUrl: `https://${mediaHost}`,
      turnstileSiteKey: turnstile.siteKey,
    };
    await store.writeInstall(info);
    await store.writeRelease(releaseOf(files, config), worker);
  });

  prompter.say('\nAdres açılana kadar bekleniyor, birkaç dakika sürebilir…');
  const problems = await checkInstallation(web, { host, mediaHost, team: plan.team });
  for (const problem of problems) prompter.say(`! ${problem}`);
  prompter.say(
    problems.length > 0
      ? '\nKurulum yapıldı ama yukarıdaki denetimler geçmedi.'
      : '✓ Panel yalnızca Cloudflare girişiyle açılıyor',
  );
  prompter.say(`\nBlogunuzu oluşturmak için: https://${host}/admin/`);
}
