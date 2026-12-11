import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';

/** Boş panel → kurulum ekranı → yayınlanmış blog. */
export async function setupFlow(browser: Browser, admin: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ locale: 'tr', colorScheme });
    const page = await context.newPage();
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(admin);
      await page.getByLabel('Site adı').waitFor();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(overflow <= 0, `kurulum ${width}px: yatay taşma`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(
        violations.map(({ id }) => id),
        [],
      );
      await page.screenshot({ path: `.cloudflare/e2e/kurulum-${colorScheme}-${width}.png` });
    }
    await context.close();
  }

  const context = await browser.newContext({ locale: 'tr', timezoneId: 'Europe/Berlin' });
  const page = await context.newPage();
  await page.goto(admin);
  await page.getByLabel('Site adı').fill('Yeni Blog');
  assert.equal(await page.getByLabel('Saat dilimi').inputValue(), 'Europe/Berlin');
  // Yayın ilk denemede aksarsa tekrar denenebilmeli, içerik çoğalmamalı.
  await page.route('**/admin/api/deploy/session', (route) => route.abort(), { times: 1 });
  const create = page.getByRole('button', { name: 'Blogu oluştur' });
  await create.click();
  await page.getByText('Yayınlanamadı').waitFor();
  await create.click();
  await page.getByText('Site yayında.').waitFor();
  await page.getByRole('heading', { name: 'Yazılar' }).waitFor();
  const posts = page.locator('.list a', { hasText: 'Merhaba dünya' });
  await posts.first().waitFor();
  assert.equal(await posts.count(), 1);

  for (const [path, heading] of [
    ['/', 'Yeni Blog'],
    ['/blog/merhaba-dunya/', 'Merhaba dünya'],
  ] as const) {
    await page.goto(SITE + path);
    await page.getByRole('heading', { name: heading }).first().waitFor();
  }
  await page.goto(admin);
  await page.getByRole('heading', { name: 'Yazılar' }).waitFor();
  await context.close();
  console.log('✓ ilk kurulum ekranı blogu yayınladı');
}
