import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, Page } from 'playwright-core';

const PAGES = [
  'posts',
  'posts/new',
  'pages',
  'comments',
  'stats',
  'media',
  'terms',
  'appearance',
  'settings',
];
const WIDTHS = [320, 768, 1280];

/** Her ekran: yatay taşma yok, erişilebilirlik ihlali yok, açık ve koyu modda. */
export async function appearance(browser: Browser, admin: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto(`${admin}#/posts`);
    const href = await page.locator('.list a').first().getAttribute('href');
    const routes = [...PAGES, (href ?? '#/').slice(2)];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of routes) {
        await page.goto(`${admin}#/${route}`);
        await page.locator('main :is(h1, .editor-bar)').first().waitFor();
        await page.waitForLoadState('networkidle');
        const isEditor = route.startsWith('posts/') && route !== 'posts/new';
        const name = isEditor ? 'editor' : route.replace('/', '-');
        await check(page, name, colorScheme, width);
        if (!isEditor) continue;
        await page.getByRole('button', { name: 'Yazı ayarları' }).click();
        await check(page, 'editor-ayarlar', colorScheme, width);
        await page.getByRole('button', { name: 'Gizle' }).click();
      }
    }
    await context.close();
    console.log(`✓ görünüm ve erişilebilirlik (${colorScheme})`);
  }
}

async function check(page: Page, name: string, scheme: string, width: number): Promise<void> {
  const where = `${name} ${scheme} ${width}px`;
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 0, `${where}: ${overflow}px yatay taşma`);
  const { violations } = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ''}`),
    [],
    where,
  );
  await page.screenshot({ path: `.cloudflare/e2e/${name}-${scheme}-${width}.png` });
}
