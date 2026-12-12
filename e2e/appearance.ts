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
  await followTheme(browser, admin);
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

/** Panel, sitenin temasıyla ve renk seçimiyle aynı görünür. */
async function followTheme(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ colorScheme: 'light' });
  const page = await context.newPage();
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto(`${admin}#/appearance`);
  const theme = page.locator('.package-card', {
    has: page.getByRole('heading', { name: 'Vitrin' }),
  });
  await theme.getByRole('button', { name: 'Etkinleştir' }).click();
  await theme.getByText('Etkin', { exact: true }).waitFor();
  await page.waitForFunction(
    () => getComputedStyle(document.body).backgroundColor === 'rgb(250, 250, 250)',
  );
  await page.getByRole('button', { name: 'Koyu', exact: true }).click();
  assert.equal(await background(), 'rgb(23, 23, 26)');
  await page.reload();
  await theme.waitFor();
  assert.equal(await background(), 'rgb(23, 23, 26)', 'renk seçimi hatırlanmadı');
  await page.getByRole('button', { name: 'Sistem', exact: true }).click();
  assert.equal(await background(), 'rgb(250, 250, 250)');
  await context.close();
  console.log('✓ panel sitenin renklerini ve renk seçimini izliyor');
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
