import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';

const step = (name: string) => console.log(`✓ ${name}`);
const URL_PATH = `${SITE}/blog/yorumlu/`;

/** Yorum, beğeni, istatistik ve zamanlanmış yayın. */
export async function interactionsFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));

  await page.goto(`${admin}#/settings`);
  await page.getByLabel('Turnstile site anahtarı').fill('anahtar');
  await page.getByLabel('Yasaklı kelimeler').fill('kumar');
  await page.getByLabel('Gizlilik sayfası').fill('/gizlilik/');
  await page.getByRole('button', { name: 'Ayarları kaydet' }).click();
  await page.getByText('Kaydedildi.').waitFor();

  await createPost(page, admin, 'Yorumlu');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expectStatus(page, /Site yayında/);

  await writeComment(browser);
  await moderate(page, admin);
  await checkApproved(browser, page);
  await like(browser);
  await checkStats(page, admin);
  await schedule(page, admin);
  await context.close();
}

async function createPost(page: Page, admin: string, title: string): Promise<void> {
  await page.goto(`${admin}#/posts/new`);
  await page.getByLabel('Başlık').fill(title);
  await page.getByRole('button', { name: 'Yazmaya başla' }).click();
  await page.getByRole('textbox', { name: 'İçerik' }).click();
  await page.keyboard.type('Merhaba');
}

/** Gerçek Turnstile yerine, hemen jeton veren bir taklit. Testler dış ağa çıkmaz. */
async function visitor(browser: Browser, options = {}): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: 'tr', ...options });
  context.setDefaultTimeout(20_000);
  await context.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = { render: (el, o) => { setTimeout(() => o.callback('jeton')); return 'id' }, remove() {} }`,
    }),
  );
  return context;
}

function watch(page: Page): { errors: string[]; hosts: Set<string>; hits: () => number } {
  const errors: string[] = [];
  const hosts = new Set<string>();
  let hits = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const isFavicon = message.location().url.endsWith('/favicon.ico');
    if (message.type() === 'error' && !isFavicon) errors.push(message.text());
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    hosts.add(url.host);
    if (url.pathname.startsWith('/api/')) hits += 1;
  });
  return { errors, hosts, hits: () => hits };
}

async function writeComment(browser: Browser): Promise<void> {
  const context = await visitor(browser);
  const page = await context.newPage();
  const seen = watch(page);
  await page.goto(URL_PATH);
  await page.locator('.comments').scrollIntoViewIfNeeded();
  await page.getByLabel('Adınız').waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(seen.hits(), 1, 'sayfa başına tek Worker isteği');
  assert.deepEqual([...seen.hosts], [new URL(SITE).host], 'ilk yüklemede üçüncü taraf istek');

  await page.getByLabel('Adınız').fill('Ayşe');
  await page
    .getByLabel('Yorumunuz')
    .fill('<b>Selam</b> https://a.example/x.\n\n<img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Gönder' }).click();
  await page.getByText('Teşekkürler!').waitFor();
  const own = page.locator('.comment-own');
  await own.getByText('<b>Selam</b>').waitFor();
  assert.equal(await own.locator('img, b').count(), 0);

  await page.reload();
  await page.locator('.comments').scrollIntoViewIfNeeded();
  await own.getByRole('button', { name: 'Düzenle' }).click();
  await own.getByRole('textbox').fill('Selam https://a.example/x.');
  await own.getByRole('button', { name: 'Kaydet' }).click();
  await own.getByRole('link', { name: 'https://a.example/x', exact: true }).waitFor();
  assert.deepEqual(seen.errors, [], 'sitede konsol hatası');

  await page.getByLabel('Adınız').fill('Bot');
  await page.getByLabel('Yorumunuz', { exact: true }).fill('Kumarhane');
  await page.getByRole('button', { name: 'Gönder' }).click();
  await page.locator('.comment-own').nth(1).waitFor();
  await page.locator('.comment-own').nth(1).getByRole('button', { name: 'Sil' }).click();
  await page.getByText('Yorumunuz silindi.').waitFor();
  await context.close();
  step('yorum yazıldı, düzeltildi ve silindi');
}

async function moderate(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/comments`);
  const cards = page.locator('.comment-cards li');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 1);
  await cards.getByRole('button', { name: 'Onayla' }).click();
  await page.getByText('Burada yorum yok.').waitFor();
  await page.getByRole('button', { name: 'Onaylı' }).click();
  await cards.getByText('Selam').waitFor();
  step('yorum panelde onaylandı');
}

async function checkApproved(browser: Browser, page: Page): Promise<void> {
  // Okunma yanıtı bir dakika önbellekte durur.
  const context = await visitor(browser);
  const site = await context.newPage();
  const seen = watch(site);
  const deadline = Date.now() + 75_000;
  for (;;) {
    await site.goto(URL_PATH);
    await site.locator('.comments').scrollIntoViewIfNeeded();
    await site.getByLabel('Adınız').waitFor();
    if ((await site.locator('.comment-list .comment').count()) === 1) break;
    assert.ok(Date.now() < deadline, 'onaylanan yorum görünmedi');
    await site.waitForTimeout(3000);
  }
  await site.getByRole('button', { name: 'Yanıtla' }).click();
  await site.getByText('Ayşe adlı kişiye yanıt yazıyorsunuz.').waitFor();
  await site.getByLabel('Adınız').fill('Can');
  await site.getByLabel('Yorumunuz', { exact: true }).fill('Yanıtım');
  await site.getByRole('button', { name: 'Gönder' }).click();
  await site.getByText('Teşekkürler!').waitFor();
  assert.deepEqual(seen.errors, [], 'sitede konsol hatası');
  await context.close();
  step('onaylanan yorum yayın yapmadan göründü');

  await page.reload();
  await page.locator('.comment-cards li').getByRole('button', { name: 'Onayla' }).click();
  await page.getByRole('button', { name: 'Siteyi yayınla' }).click();
  await expectStatus(page, /Site yayında/);
  const noScript = await browser.newContext({ javaScriptEnabled: false });
  const plain = await noScript.newPage();
  await plain.goto(URL_PATH);
  await plain.locator('.comment-replies').getByText('Yanıtım').waitFor();
  assert.equal(await plain.locator('.comment-form').isVisible(), false);
  await noScript.close();
  step('yayından sonra yorumlar JavaScript olmadan da okunuyor');

  for (const colorScheme of ['light', 'dark'] as const) {
    const look = await visitor(browser, { colorScheme });
    const view = await look.newPage();
    for (const width of [320, 768, 1280]) {
      await view.setViewportSize({ width, height: 800 });
      await view.goto(URL_PATH);
      await view.locator('.comments').scrollIntoViewIfNeeded();
      await view.getByLabel('Adınız').waitFor();
      assert.equal(await view.locator('.comment').count(), 2, 'yorum iki kez görünüyor');
      const overflow = await view.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(overflow <= 0, `${width}px: ${overflow}px yatay taşma`);
      const { violations } = await new AxeBuilder({ page: view }).analyze();
      assert.deepEqual(
        violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ''}`),
        [],
      );
      await view.screenshot({
        path: `.cloudflare/e2e/site-yorumlar-${colorScheme}-${width}.png`,
        fullPage: true,
      });
    }
    await look.close();
  }
  step('yorumlar 320/768/1280 px, açık ve koyu modda düzgün');
}

async function like(browser: Browser): Promise<void> {
  const context = await visitor(browser);
  const page = await context.newPage();
  const seen = watch(page);
  await page.goto(URL_PATH);
  const button = page.getByRole('button', { name: /Beğen/ });
  await button.click();
  await page.locator('.like-button[aria-pressed="true"]').waitFor();
  assert.match(await button.innerText(), /1/);
  await page.reload();
  await page.locator('.like-button[aria-pressed="true"]').waitFor();
  assert.deepEqual(seen.errors, [], 'sitede konsol hatası');
  await context.close();
  step('beğeni kaydedildi ve hatırlandı');
}

async function runCron(admin: string, cron: string): Promise<void> {
  const url = new URL('/cdn-cgi/local/scheduled', admin);
  url.searchParams.set('cron', cron);
  const response = await fetch(url);
  assert.equal(response.status, 200, `cron çalışmadı: ${await response.text()}`);
}

async function checkStats(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/stats`);
  await page.getByText('Henüz veri yok. İlk özet').waitFor();
  await runCron(admin, '0 * * * *');
  await page.reload();
  await page.getByText('Türkiye').waitFor();
  await page.locator('.day-column').nth(5).hover();
  await page.locator('.day-tooltip').waitFor();
  await page.screenshot({ path: '.cloudflare/e2e/istatistik.png', fullPage: true });
  step('istatistikler panelde');
}

async function schedule(page: Page, admin: string): Promise<void> {
  await createPost(page, admin, 'Zamanli');
  await page.getByRole('button', { name: 'Zamanla', exact: true }).click();
  // Saniye alanı yok; testin beklememesi için tarih API ile birazdan öne çekilir.
  await page.getByRole('dialog').getByLabel('Yayın tarihi').fill('2099-01-01T09:00');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expectStatus(page, /Zamanlama güncellendi/);
  await page.locator('.badge-scheduled').waitFor();
  const url = `${SITE}/blog/zamanli/`;
  const get = async () => (await page.request.get(url)).status();
  await runCron(admin, '*/5 * * * *');
  assert.equal(await get(), 404);

  const id = page.url().split('/').at(-1) ?? '';
  const soon = new Date(Date.now() + 4000).toISOString();
  await page.evaluate(
    async ([postId, publishedAt]) => {
      const path = `/admin/api/posts/${postId}`;
      const post = (await (await fetch(path)).json()) as { version: number };
      await fetch(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: post.version, publishedAt }),
      });
    },
    [id, soon] as const,
  );
  await page.waitForTimeout(4500);
  await runCron(admin, '*/5 * * * *');
  assert.equal(await get(), 404, 'değişen yazının eski sürümü yayınlandı');

  await page.reload();
  await page.getByText('yayınlanamayacak yazı var: Zamanli').waitFor();
  await page.getByRole('button', { name: 'Şimdi hazırla' }).click();
  await expectStatus(page, /Zamanlama güncellendi/);
  assert.equal(await page.getByRole('button', { name: 'Şimdi hazırla' }).count(), 0);

  // Araya giren yayın, bekleyen yazıyı kendiliğinden yeniden hazırlar.
  await page.getByRole('button', { name: 'Siteyi yayınla' }).click();
  await expectStatus(page, /Site yayında/);
  assert.equal(await get(), 404);
  await runCron(admin, '*/5 * * * *');
  assert.equal(await get(), 200);
  await page.reload();
  await page.locator('.badge-published').waitFor();
  step('zamanlanmış yazı kendiliğinden yayınlandı');
}

async function expectStatus(page: Page, pattern: RegExp): Promise<void> {
  const status = page.locator('.publish-status');
  await status.getByRole('button', { name: 'Kapat' }).waitFor();
  assert.match(await status.innerText(), pattern);
  await status.getByRole('button', { name: 'Kapat' }).click();
}
