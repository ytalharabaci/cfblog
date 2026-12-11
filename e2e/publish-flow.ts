import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';
import { stateDir } from '../scripts/dev-cloud/state-dir.ts';

const step = (name: string) => console.log(`✓ ${name}`);

/** Yaz → görsel ekle → önizle → yayınla → sitede gör → düzenle → yayından kaldır. */
export async function publishFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  context.setDefaultTimeout(20_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));

  await page.goto(`${admin}#/settings`);
  await page.getByLabel('Site adı').fill('E2E Blog');
  await page.getByLabel('Site adresi').fill(SITE);
  await page.getByLabel('Görsel adresi').fill(SITE);
  await page.getByRole('button', { name: 'Ayarları kaydet' }).click();
  await page.getByText('Kaydedildi.').waitFor();
  step('ayarlar kaydedildi');

  await page.goto(`${admin}#/terms`);
  await page.getByLabel('Yeni kategori').fill('Işık');
  await page.getByRole('button', { name: 'Ekle' }).first().click();
  await page.getByText('isik', { exact: true }).waitFor();
  step('kategori eklendi');

  await page.goto(`${admin}#/posts/new`);
  await page.getByLabel('Başlık').fill('İlk Yazı');
  await page.getByRole('button', { name: 'Yazmaya başla' }).click();
  const editor = page.getByRole('textbox', { name: 'İçerik' });
  await editor.click();
  await page.keyboard.type('## Giriş');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Düz **kalın** metin');
  await page.keyboard.press('Enter');
  await insertImage(page);
  await page.getByRole('button', { name: 'Yazı ayarları' }).click();
  await page.getByLabel('Işık').check();
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await page.getByText('Kaydedildi', { exact: true }).waitFor();
  step('taslak kaydedildi');

  await page.getByRole('button', { name: 'Önizle' }).click();
  const preview = page.frameLocator('iframe[title="Önizleme"]');
  await preview.getByRole('heading', { name: 'İlk Yazı' }).waitFor();
  const font = await preview.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
  assert.match(font, /system-ui/, 'önizlemede tema stili yok');
  await page.getByRole('button', { name: 'Kapat' }).click();
  step('önizleme açıldı');

  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await waitPublished(page);
  const site = await context.newPage();
  const errors: string[] = [];
  site.on('console', (message) => {
    const isFavicon = message.location().url.endsWith('/favicon.ico');
    if (message.type() === 'error' && !isFavicon) errors.push(message.text());
  });
  await site.goto(`${SITE}/blog/ilk-yazi/`);
  assert.equal(await site.locator('h1').innerText(), 'İlk Yazı');
  assert.equal(await site.locator('.prose strong').innerText(), 'kalın');
  const image = site.locator('.prose img');
  assert.equal(await image.getAttribute('alt'), 'Kırmızı kare');
  assert.ok(
    await image.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth)),
  );
  // PNG yüklendi; R2'de yalnızca küçültülmüş WebP dosyaları olmalı.
  const srcset = (await image.getAttribute('srcset')) ?? '';
  const sources = srcset.split(',').map((entry) => entry.trim().split(' ')[0] ?? '');
  assert.equal(sources.length, 3);
  for (const url of sources) {
    const bytes = await (await context.request.get(url)).body();
    assert.equal(bytes.toString('latin1', 8, 12), 'WEBP', url);
  }
  assert.equal((await site.goto(`${SITE}/category/isik/`))?.status(), 200);
  assert.deepEqual(errors, []);
  step('yazı ve görsel sitede');

  await page.getByRole('button', { name: 'Markdown' }).click();
  const source = page.getByLabel('İçerik (Markdown)');
  await source.fill(
    'Temiz\n\n<script>alert(1)</script><img src="/x" onerror="alert(1)"><iframe src="https://kotu.example"></iframe>\n\n[tikla](javascript:alert(1))',
  );
  await page.getByLabel('Adres', { exact: true }).fill('yeni-adres');
  await page.getByRole('button', { name: 'Güncelle' }).click();
  await waitPublished(page);
  const html = await (await context.request.get(`${SITE}/blog/yeni-adres/`)).text();
  const prose = /<div class="prose">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';
  assert.match(prose, /Temiz/);
  assert.doesNotMatch(prose, /<script|onerror|<iframe|javascript:/i);
  step('zararlı HTML yayına çıkmadı');

  const moved = await context.request.get(`${SITE}/blog/ilk-yazi/`, { maxRedirects: 0 });
  assert.equal(moved.status(), 301);
  assert.equal(moved.headers()['location'], '/blog/yeni-adres/');
  step('eski adres yönlendiriliyor');

  await conflictAndRecovery(page);

  await page.getByRole('button', { name: 'Yayından kaldır' }).click();
  await waitPublished(page);
  assert.equal((await context.request.get(`${SITE}/blog/yeni-adres/`)).status(), 404);
  step('yayından kaldırıldı');
  await context.close();
}

async function insertImage(page: Page): Promise<void> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    if (context) context.fillStyle = 'red';
    context?.fillRect(0, 0, 1200, 800);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  const file = join(stateDir, 'gorsel.png');
  writeFileSync(file, Buffer.from(data, 'base64'));
  await page.getByRole('button', { name: 'Görsel', exact: true }).click();
  await page.getByLabel('Görsel yükle').setInputFiles(file);
  await page.getByLabel('Görselde ne var?').fill('Kırmızı kare');
  await page.getByRole('button', { name: 'Yazıya ekle' }).click();
  await page.locator('.rich-text img').waitFor();
}

export async function waitPublished(page: Page): Promise<void> {
  const status = page.locator('.publish-status');
  await status.getByText(/Site yayında|Yayınlanamadı/).waitFor();
  const text = await status.innerText();
  assert.match(text, /Site yayında/, text);
  await status.getByRole('button', { name: 'Kapat' }).click();
}

async function conflictAndRecovery(page: Page): Promise<void> {
  const source = page.getByLabel('İçerik (Markdown)');
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByLabel('Başlık').fill('Öteki sekme');
  await other.getByRole('button', { name: 'Güncelle' }).click();
  await waitPublished(other);
  await other.close();

  await source.fill('Bu sekmenin metni');
  await page.getByRole('button', { name: 'Güncelle' }).click();
  await page.getByText('başka bir sekmede değiştirilmiş').waitFor();
  await page.getByRole('button', { name: 'Yenile' }).click();
  await page.getByText('kaydedilmemiş değişiklikler bulundu').waitFor();
  assert.equal(await page.getByLabel('Başlık').inputValue(), 'Öteki sekme');
  await page.getByRole('button', { name: 'Geri yükle' }).click();
  await page.getByText('Bu sekmenin metni').waitFor();
  step('çakışmada hiçbir metin kaybolmadı');
}
