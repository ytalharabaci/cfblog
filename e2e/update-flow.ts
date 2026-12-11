import assert from 'node:assert/strict';
import { CORE_VERSION } from '@cfblog/core';
import type { Browser } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';
import { fakeRelease } from '../packages/admin/test/fake-package.ts';

const REGISTRY = 'https://registry.npmjs.org/cfblog';
const PANEL = '<script type="module" src="/admin/assets/yeni.js"></script>yeni panel';

/** Panelde "Güncelle" → yeni sürüm yayında → panel yenilenince site yeniden yayınlanır. */
export async function updateFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  const page = await context.newPage();
  const { tarball, integrity } = await fakeRelease(PANEL, {
    'files/panel/admin/assets/yeni.js': '',
  });
  let damaged = true;
  await context.route(`${REGISTRY}/**`, (route) =>
    route.request().url().endsWith('.tgz')
      ? route.fulfill({
          body: Buffer.from(damaged ? tarball.slice(1) : tarball),
          headers: { 'Access-Control-Allow-Origin': '*' },
        })
      : route.fulfill({
          json: {
            version: '9.9.9',
            releaseNotes: [{ version: '9.9.9', notes: ['Yeni bir tema eklendi.'] }],
            dist: { tarball: `${REGISTRY}/-/cfblog-9.9.9.tgz`, integrity },
          },
          headers: { 'Access-Control-Allow-Origin': '*' },
        }),
  );
  // Yerelde panel Vite'tan gelir; yeni panelin yayıldığı böyle taklit edilir.
  await page.route(admin, (route) =>
    route.request().resourceType() === 'fetch'
      ? route.fulfill({ contentType: 'text/html', body: PANEL })
      : route.continue(),
  );
  // Yeni panelin dosyası ilk istekte henüz yayılmamış olsun.
  let checks = 0;
  await page.route('**/admin/assets/yeni.js', (route) =>
    route.fulfill({ status: ++checks === 1 ? 404 : 200 }),
  );
  const home = await (await fetch(`${SITE}/`)).text();

  await page.goto(admin);
  const button = page.getByRole('button', { name: 'Güncelle' });
  await page.getByText('Yeni bir tema eklendi.').waitFor();
  await button.click();
  await page.getByText('İndirilen paket npm kaydıyla uyuşmuyor').waitFor();
  damaged = false;
  await Promise.all([page.waitForEvent('load'), button.click()]);
  assert.equal(checks, 2, 'yayılmayan dosya beklenmeli');

  assert.equal(await (await fetch(`${SITE}/admin/`)).text(), PANEL);
  assert.equal(await (await fetch(`${SITE}/`)).text(), home, 'site değişmemeli');

  await page.evaluate((v) => sessionStorage.setItem('cfblog:updated', v), CORE_VERSION);
  await page.reload();
  await page.getByText('Site yayında.').waitFor();
  assert.equal(await (await fetch(`${SITE}/admin/`)).text(), PANEL, 'panel korunmalı');
  await context.close();
  console.log('✓ cfblog panelden güncellendi');
}
