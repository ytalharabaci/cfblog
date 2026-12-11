import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, Page } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';
import { stateDir } from '../scripts/dev-cloud/state-dir.ts';

const step = (name: string) => console.log(`✓ ${name}`);
const URL_PATH = `${SITE}/blog/kapakli/`;

/** Kategori, kapak kırpma, site görselleri ve okur araçları: panelde ayarla, sitede gör. */
export async function readerFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({
    locale: 'tr',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));

  await writePost(page, admin);
  await orderCategories(page, admin);
  await settings(page, admin);
  await checkSite(page);
  await context.close();
}

async function writePost(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/posts/new`);
  await page.getByLabel('Başlık').fill('Kapaklı');
  await page.getByRole('button', { name: 'Yazmaya başla' }).click();
  await page.getByRole('button', { name: 'Yazı ayarları' }).click();

  await page.getByRole('textbox', { name: 'Yeni kategori' }).fill('Gölge');
  await page.getByRole('textbox', { name: 'Yeni kategori' }).press('Enter');
  assert.ok(await page.getByLabel('Gölge').isChecked());
  step('yazı ekranından kategori eklendi');

  await page.getByRole('button', { name: 'Görsel seç' }).click();
  const file = join(stateDir, 'kucuk.png');
  writeFileSync(file, await picture(page, 800, 600));
  await page.getByLabel('Bilgisayardan seç').setInputFiles(file);
  await page.getByText('Görsel en az 1200 × 630 px olmalı. Seçtiğiniz 800 × 600 px.').waitFor();
  step('küçük kapak reddedildi');

  const wide = join(stateDir, 'buyuk.png');
  writeFileSync(wide, await picture(page, 2000, 2000));
  await page.getByLabel('Bilgisayardan seç').setInputFiles(wide);
  const dialog = page.getByRole('dialog', { name: 'Görseli kırp' });
  await dialog.getByLabel('Yakınlaştır').fill('50');
  await dialog.getByLabel('Dikey konum').fill('100');
  await dialog.getByLabel('Görselde ne var?').fill('Mavi "kapak"');
  assert.equal(await dialog.getByLabel('Dikey konum').inputValue(), '100');
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(overflow <= 0, `kırpma ${width}px: yatay taşma`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html ?? ''}`),
      [],
    );
    await page.screenshot({ path: `.cloudflare/e2e/kirpma-${width}.png` });
  }
  await dialog.getByRole('button', { name: 'Kırp ve kullan' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.locator('.image-field img').waitFor();
  assert.equal(await page.getByText('paylaşımlarda kenarları kesilebilir').count(), 0);
  step('kapak 1200 × 630 ölçüsüne kırpıldı');

  await page.getByRole('button', { name: 'Markdown' }).click();
  const sections = ['Giriş', 'Gelişme', 'Sonuç'].map(
    (name) => `## ${name}\n\n### ${name} ayrıntısı\n\n${'Uzun bir metin. '.repeat(120)}`,
  );
  await page.getByLabel('İçerik (Markdown)').fill(sections.join('\n\n'));
  await page.getByRole('button', { name: 'Markdown' }).click();
  await page.locator('.rich-text').getByRole('heading', { name: 'Sonuç', exact: true }).click();
  const tools = await page.getByRole('group', { name: 'Biçimlendirme' }).boundingBox();
  const bar = await page.locator('.editor-bar').boundingBox();
  assert.ok(tools && bar && bar.y >= 0 && tools.y >= bar.y + bar.height - 1);
  const line = await page.locator('.rich-text p').first().boundingBox();
  assert.ok(line && tools.width - line.width < 160, 'yazı kutunun genişliğini kullanmıyor');
  assert.ok(tools.y < 200, 'uzun yazıda biçimlendirme düğmeleri ekranda kalmadı');
  await page.screenshot({ path: '.cloudflare/e2e/uzun-yazi.png' });
  step('uzun yazıda düğmeler ekranda kalıyor');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expectPublished(page);
}

async function orderCategories(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/terms`);
  await page.getByRole('button', { name: 'Yukarı taşı: Gölge' }).click();
  const first = page.locator('.list').first().locator('li').first();
  await first.getByText('Gölge', { exact: true }).waitFor();
  await page.reload();
  await first.getByText('Gölge', { exact: true }).waitFor();
  step('kategori sırası değişti');
}

async function settings(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/settings`);
  await page.getByLabel('Öne çıkan yazı').selectOption({ label: 'Kapaklı' });
  await page.getByLabel('Tanıtım yazısı').fill('Işık <b>meraklısı</b>');
  await page.getByLabel('GitHub').fill('https://github.com/ornek');
  await page.getByLabel('Bluesky').fill('https://x.com/yanlis');
  await page.getByText('Bir Bluesky adresi yazın').waitFor();
  await page.getByLabel('Bluesky').fill('https://bsky.app/profile/ornek.bsky.social');
  const others = page.getByRole('group', { name: 'Diğer bağlantılar' });
  await others.getByRole('button', { name: 'Bağlantı ekle' }).click();
  await others.getByPlaceholder('Ad').fill('Hakkında');
  await others.getByPlaceholder('/hakkinda/').fill('/hakkinda/');
  for (const label of ['Paylaşım görseli', 'Site simgesi', 'Fotoğraf']) {
    const field = page.getByRole('group', { name: label });
    await field.getByRole('button', { name: 'Görsel seç' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Seç: / })
      .last()
      .click();
    const crop = page.getByRole('dialog', { name: 'Görseli kırp' });
    await crop.getByRole('button', { name: 'Kırp ve kullan' }).click();
    await field.locator('img').waitFor();
  }
  await page.screenshot({ path: '.cloudflare/e2e/ayarlar.png', fullPage: true });
  await page.getByRole('button', { name: 'Ayarları kaydet' }).click();
  await page.getByText('Kaydedildi.').waitFor();

  await page.goto(`${admin}#/appearance`);
  const theme = page.locator('.package-card', {
    has: page.getByRole('heading', { name: 'Vitrin' }),
  });
  await theme.getByRole('button', { name: 'Etkinleştir' }).click();
  await theme.getByText('Etkin', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Siteyi yayınla' }).click();
  await expectPublished(page);
  step('site görselleri, yazar kutusu ve tema ayarlandı');
}

async function checkSite(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${SITE}/`);
  const first = page.locator('.post-card').first();
  assert.equal(await first.locator('h2').innerText(), 'Kapaklı');
  assert.ok(await first.evaluate((el) => el.classList.contains('is-featured')));
  const filter = page.getByRole('navigation', { name: 'Kategoriler' });
  assert.deepEqual(await filter.getByRole('link').allInnerTexts(), ['Tümü', 'Gölge']);
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  const icon = await page.locator('link[rel="icon"]').getAttribute('href');
  await filter.getByRole('link', { name: 'Gölge' }).click();
  await page.waitForURL('**/category/golge/');
  step('ana sayfada kartlar ve kategori düğmeleri var');

  const social = page.getByRole('navigation', { name: 'Sosyal hesaplar' });
  assert.deepEqual(
    await social
      .getByRole('link')
      .evaluateAll((links) => links.map((a) => a.getAttribute('aria-label') ?? a.textContent)),
    ['Bluesky', 'GitHub', 'Hakkında'],
  );
  step('sosyal hesaplar simgeleriyle sitenin altında');

  await page.goto(URL_PATH);
  const cover = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.notEqual(cover, image);
  for (const [url, width, height] of [
    [cover, 1200, 630],
    [image, 1200, 630],
    [icon, 192, 192],
  ] as const) {
    const response = await page.request.get(url ?? '');
    const type = response.headers()['content-type'];
    assert.equal(type, width === 192 ? 'image/png' : 'image/jpeg');
    const size = await page.evaluate(
      async (data) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
        return [bitmap.width, bitmap.height];
      },
      [...(await response.body())],
    );
    assert.deepEqual(size, [width, height]);
  }
  step('paylaşılan görseller doğru ölçüde');

  const toc = page.locator('.toc');
  assert.deepEqual(await toc.getByRole('link').allInnerTexts(), ['Giriş', 'Gelişme', 'Sonuç']);
  const box = await toc.boundingBox();
  const prose = await page.locator('.prose').boundingBox();
  assert.ok(box && prose && box.x + box.width < prose.x, 'bölüm menüsü yazının solunda değil');
  await toc.getByRole('link', { name: 'Sonuç' }).click();
  await toc.locator('[aria-current]', { hasText: 'Sonuç' }).waitFor();
  const bar = () => page.locator('.reading-bar').evaluate((el) => el.getBoundingClientRect().width);
  assert.ok((await bar()) > 100, 'okuma çubuğu ilerlemedi');
  await page.getByRole('link', { name: 'Yukarı çık' }).waitFor();
  step('bölüm menüsü ve okuma çubuğu yazıyı izliyor');

  const share = page.locator('.share');
  await share.scrollIntoViewIfNeeded();
  const whatsapp = share.getByRole('link', { name: 'WhatsApp ile paylaş' });
  assert.equal(
    await whatsapp.getAttribute('href'),
    `https://wa.me/?text=${encodeURIComponent(`Kapaklı ${URL_PATH}`)}`,
  );
  await share.getByRole('button', { name: 'Bağlantıyı kopyala' }).click();
  await share.getByText('Kopyalandı').waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), URL_PATH);
  step('paylaş düğmeleri çalışıyor');

  const author = page.getByRole('region', { name: 'Yazar hakkında' });
  assert.match(await author.innerText(), /Işık <b>meraklısı<\/b>/);
  assert.equal(
    await author.getByRole('link', { name: 'GitHub' }).getAttribute('href'),
    'https://github.com/ornek',
  );
  step('yazar kutusu görünüyor');
}

async function expectPublished(page: Page): Promise<void> {
  const status = page.locator('.publish-status');
  await status.getByRole('button', { name: 'Kapat' }).waitFor();
  assert.match(await status.innerText(), /Site yayında/);
  await status.getByRole('button', { name: 'Kapat' }).click();
}

async function picture(page: Page, width: number, height: number): Promise<Buffer> {
  const data = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d');
      if (context) {
        const fill = context.createLinearGradient(0, 0, w, h);
        fill.addColorStop(0, '#0b3d91');
        fill.addColorStop(1, '#1fb6c9');
        context.fillStyle = fill;
        context.fillRect(0, 0, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1] ?? '';
    },
    [width, height] as const,
  );
  return Buffer.from(data, 'base64');
}
