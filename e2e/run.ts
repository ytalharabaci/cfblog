import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Yapılandırma yüklenmeden önce: geliştirme verisine dokunulmasın.
process.env['CFBLOG_STATE_DIR'] = '.cloudflare/e2e';
const { root, stateDir } = await import('../scripts/dev-cloud/state-dir.ts');
rmSync(stateDir, { recursive: true, force: true });

const tsx = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
execFileSync(process.execPath, [tsx, 'scripts/dev-cloud/seed.ts'], { cwd: root, stdio: 'inherit' });

const server = await createServer({ root, logLevel: 'warn', server: { port: 5199 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const { setupFlow } = await import('./setup-flow.ts');
  const { publishFlow } = await import('./publish-flow.ts');
  const { packagesFlow } = await import('./packages-flow.ts');
  const { updateFlow } = await import('./update-flow.ts');
  const { blocksFlow } = await import('./blocks-flow.ts');
  const { interactionsFlow } = await import('./interactions-flow.ts');
  const { appearance } = await import('./appearance.ts');
  const admin = `${server.resolvedUrls?.local[0] ?? ''}admin/`;
  await setupFlow(browser, admin);
  await publishFlow(browser, admin);
  await packagesFlow(browser, admin);
  await updateFlow(browser, admin);
  // Bloklardan önce: o akış bozuk bir diyagram bırakır, ardından yayın yapılamaz.
  await interactionsFlow(browser, admin);
  await blocksFlow(browser, admin);
  await appearance(browser, admin);
  console.log('Uçtan uca testler geçti.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
process.exit();
