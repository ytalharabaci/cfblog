import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { startPanel } from './panel.ts';
import { visitorApi } from './visitor-api.ts';

/**
 * Çalışan siteyi OWASP ZAP ile tarar: sayfaları dolaşır, ziyaretçi uçlarına saldırı
 * istekleri gönderir. Hedef bu bilgisayardaki boş bir kurulumdur, Docker gerekir.
 */
const IMAGE = 'ghcr.io/zaproxy/zaproxy:stable';
const NETWORK = process.env['DAST_NETWORK'] ?? 'host';
const MEDIUM = 2;

/** Bilerek verilen izinler. */
const ACCEPTED = [
  // Yazılara başka sitelerden görsel eklenebilir.
  { alert: 'CSP: Wildcard Directive', detail: '<p>img-src</p>', path: '/' },
  // Panel editörü satır içi stil kullanır.
  { alert: 'CSP: style-src unsafe-inline', detail: '', path: '/admin/' },
];

const reportSchema = z.object({
  site: z.array(
    z.object({
      alerts: z.array(
        z.object({
          alert: z.string(),
          riskcode: z.coerce.number(),
          riskdesc: z.string(),
          otherinfo: z.string().default(''),
          instances: z.array(z.object({ method: z.string(), uri: z.string() })),
        }),
      ),
    }),
  ),
});

const dir = resolve('.cloudflare/dast');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
// ZAP kapta başka bir kullanıcıyla çalışır ve raporunu buraya yazar.
chmodSync(dir, 0o777);

const { browser, admin, close } = await startPanel();
try {
  const { setupFlow } = await import('./setup-flow.ts');
  const { publishFlow } = await import('./publish-flow.ts');
  const { interactionsFlow } = await import('./interactions-flow.ts');
  const { DEV_CLOUD_URL: site } = await import('../scripts/dev-cloud/index.ts');
  await setupFlow(browser, admin);
  await publishFlow(browser, admin);
  await interactionsFlow(browser, admin);

  const html = await (await fetch(`${site}/blog/yorumlu/`)).text();
  const postId = /data-post="([^"]+)"/.exec(html)?.[1];
  if (!postId) throw new Error('Yazının kimliği sayfada bulunamadı.');
  writeFileSync(`${dir}/openapi.json`, JSON.stringify(visitorApi(site, postId)));

  const failures = [
    ...(await scan('site', ['zap-baseline.py', '-t', `${site}/`, '-m', '2'])),
    ...(await scan('api', ['zap-api-scan.py', '-t', 'openapi.json', '-f', 'openapi'])),
  ];
  if (failures.length > 0) throw new Error(`Güvenlik bulguları:\n${failures.join('\n')}`);
  console.log('DAST taraması geçti.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await close();
}
process.exit();

/** Orta ve yüksek riskli bulguları döner. */
async function scan(name: string, command: readonly string[]): Promise<string[]> {
  // Site bu süreçte çalışır, tarama sürerken yanıt verebilmelidir.
  const docker = spawn(
    'docker',
    [
      ...['run', '--rm', '--network', NETWORK, '-v', `${dir}:/zap/wrk:rw`, IMAGE],
      ...command,
      ...['-J', `${name}.json`, '-r', `${name}.html`],
    ],
    { stdio: 'inherit' },
  );
  await once(docker, 'close');
  // ZAP'ın çıkış kodu her uyarıda hata verir. Tarama yarıda kaldıysa rapor zaten yoktur.
  const { site } = reportSchema.parse(JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')));
  if (site.length === 0) throw new Error(`Tarama hiçbir adrese ulaşamadı: ${name}`);
  return site.flatMap(({ alerts }) =>
    alerts
      .filter(({ riskcode }) => riskcode >= MEDIUM)
      .flatMap(({ alert, riskdesc, otherinfo, instances }) =>
        instances
          .filter(
            ({ uri }) =>
              !ACCEPTED.some(
                (accepted) =>
                  accepted.alert === alert &&
                  otherinfo.endsWith(accepted.detail) &&
                  new URL(uri).pathname.startsWith(accepted.path),
              ),
          )
          .map(({ method, uri }) => `${riskdesc} · ${alert} · ${method} ${uri}`),
      ),
  );
}
