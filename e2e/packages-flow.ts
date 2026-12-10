import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { strToU8, zipSync } from 'fflate';
import type { Browser, Page } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';
import { root, stateDir } from '../scripts/dev-cloud/state-dir.ts';

const step = (name: string) => console.log(`✓ ${name}`);
const URL_PATH = `${SITE}/blog/paketli/`;

/** Eklenti ve tema: yükle, ayarla, yayınla, sitede gör. Sonunda varsayılan temaya döner. */
export async function packagesFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));

  await page.goto(`${admin}#/appearance`);
  await plugin(page);
  await writePost(page, admin);
  await uploadedTheme(page, admin);
  for (const title of ['Dergi', 'Dokümantasyon', 'Minimal']) {
    await page.goto(`${admin}#/appearance`);
    await activate(page, title);
    await publish(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await checkTheme(browser, title, colorScheme);
    }
    step(`${title} teması 320/768/1280 px, açık ve koyu modda düzgün`);
  }

  const alinti = card(page, 'Alıntı kutusu');
  await alinti.getByRole('button', { name: 'Kapat' }).click();
  await alinti.getByRole('button', { name: 'Sil' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sil', exact: true }).click();
  await page.getByText('Henüz eklenti yüklenmemiş.').waitFor();
  step('eklenti kapatıldı ve silindi');
  await webhooks(page, admin);
  await context.close();
}

const card = (page: Page, title: string) =>
  page.locator('.package-card', { has: page.getByRole('heading', { name: title }) });

async function upload(page: Page, name: string, files: Record<string, Uint8Array>): Promise<void> {
  const file = join(stateDir, `${name}.zip`);
  writeFileSync(file, zipSync(files));
  await page.getByLabel('Tema veya eklenti yükle').setInputFiles(file);
}

function readFolder(folder: string): Record<string, Uint8Array> {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true });
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        return [relative(folder, path).split(sep).join('/'), new Uint8Array(readFileSync(path))];
      }),
  );
}

async function plugin(page: Page): Promise<void> {
  await upload(page, 'eklenti', readFolder(join(root, 'docs', 'ornek-eklenti')));
  const added = card(page, 'Alıntı kutusu');
  await added.getByRole('button', { name: 'Aç', exact: true }).click();
  await added.getByText('Açık', { exact: true }).waitFor();
  await added.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByLabel('Yazı sonu imzası').fill('Sevgiler <b>ben</b>');
  await page.getByLabel('Çizgi rengi').fill('#aa0000');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await page.getByText('Kaydedildi.').waitFor();
  step('eklenti yüklendi, açıldı ve ayarlandı');
}

async function writePost(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/posts/new`);
  await page.getByLabel('Başlık').fill('Paketli');
  await page.getByRole('button', { name: 'Yazmaya başla' }).click();
  await page.getByRole('textbox', { name: 'İçerik' }).click();
  await page.getByRole('button', { name: 'Blok ekle' }).click();
  await page.getByRole('button', { name: 'Kaynaklı alıntı' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Alıntı').fill('Az "çoktur" <img src=x>');
  await dialog.getByLabel('Kaynak').fill('Mies');
  await dialog.getByRole('button', { name: 'Tamam' }).click();
  await page.locator('.rich-text .block-plugin').waitFor();

  await page.getByRole('button', { name: 'Markdown' }).click();
  const source = page.getByLabel('İçerik (Markdown)');
  assert.match(
    await source.inputValue(),
    /^::alinti\{metin="Az 'çoktur' <img src=x>" kaynak="Mies"\}$/,
  );
  const sections = ['Giriş', 'Gelişme', 'Sonuç'].map(
    (name) => `## ${name}\n\n${'Uzun metin. '.repeat(60)}`,
  );
  await source.fill(`${await source.inputValue()}\n\n${sections.join('\n\n')}`);

  await page.getByRole('button', { name: 'Görsel seç' }).click();
  await page
    .getByRole('button', { name: /^Seç: / })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Seç', exact: true }).click();
  await page.locator('.image-field img').waitFor();
  await page.getByLabel('Işık').check();
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expectPublished(page);

  await page.goto(URL_PATH);
  const quote = page.locator('.prose .alinti-kutusu');
  assert.match(await quote.innerText(), /Az 'çoktur' <img src=x>/);
  assert.equal(await quote.locator('img').count(), 0);
  const line = await quote.evaluate((el) => getComputedStyle(el).borderInlineStartColor);
  assert.equal(line, 'rgb(170, 0, 0)');
  assert.equal(await page.locator('.widgets').innerText(), 'Sevgiler <b>ben</b>');
  step('eklentinin bloğu, stili ve imzası sitede');
}

async function uploadedTheme(page: Page, admin: string): Promise<void> {
  const manifest = {
    name: 'deneme',
    title: 'Deneme',
    version: '1.0.0',
    engine: '^0.1.0',
    type: 'theme',
    settings: { kenar: { type: 'range', label: 'Kenar', min: 0, max: 9, unit: 'px', default: 1 } },
  };
  const zip = {
    'tema/theme.json': strToU8(JSON.stringify(manifest)),
    'tema/assets/extend.css': strToU8(
      '.site-title { outline: var(--theme-kenar, 1px) solid; } body { font-family: monospace; }',
    ),
    'tema/assets/ek.js': strToU8('document.documentElement.dataset.ek = "1"'),
    'tema/templates/page.liquid': strToU8('{% layout "layout" %}'),
  };
  await page.goto(`${admin}#/appearance`);
  await upload(page, 'kotu', { ...zip, 'tema/kotu.php': strToU8('x') });
  await page.getByText('izin verilmeyen dosya: tema/kotu.php').waitFor();
  await upload(page, 'tema', zip);
  await page.getByText('Paket script içeriyor').waitFor();
  await page.getByRole('button', { name: 'Yine de yükle' }).click();
  const added = card(page, 'Deneme');
  await added.getByRole('button', { name: 'Önizle' }).click();
  const preview = page.frameLocator('iframe[title="Önizleme"]');
  await preview.getByRole('heading', { name: 'Paketli' }).waitFor();
  const font = await preview.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
  assert.equal(font, 'monospace');
  await page.locator('dialog[open]').getByRole('button', { name: 'Kapat' }).first().click();

  await activate(page, 'Deneme');
  assert.equal(await added.getByRole('button', { name: 'Sil' }).count(), 0);
  await added.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByLabel(/^Kenar/).fill('5');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await page.getByText('Kaydedildi.').waitFor();
  await publish(page);
  const site = await page.context().newPage();
  await site.goto(URL_PATH);
  const title = site.locator('.site-title');
  assert.equal(await title.evaluate((el) => getComputedStyle(el).outlineWidth), '5px');
  await site.close();
  step('tema yüklendi, önizlendi, ayarlandı ve yayınlandı');
}

async function activate(page: Page, title: string): Promise<void> {
  const theme = card(page, title);
  await theme.getByRole('button', { name: 'Etkinleştir' }).click();
  await theme.getByText('Etkin', { exact: true }).waitFor();
}

async function publish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Siteyi yayınla' }).click();
  await expectPublished(page);
}

async function expectPublished(page: Page): Promise<void> {
  const status = page.locator('.publish-status');
  await status.getByRole('button', { name: 'Kapat' }).waitFor();
  assert.match(await status.innerText(), /Site yayında/);
  await status.getByRole('button', { name: 'Kapat' }).click();
}

async function checkTheme(
  browser: Browser,
  title: string,
  colorScheme: 'light' | 'dark',
): Promise<void> {
  const context = await browser.newContext({ locale: 'tr', colorScheme });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const isFavicon = message.location().url.endsWith('/favicon.ico');
    if (message.type() === 'error' && !isFavicon) errors.push(message.text());
  });
  for (const [name, url] of [
    ['ana', `${SITE}/`],
    ['yazi', URL_PATH],
    ['kategori', `${SITE}/category/isik/`],
  ] as const) {
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      const where = `${title} ${name} ${colorScheme} ${width}px`;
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
      await page.screenshot({
        path: `.cloudflare/e2e/tema-${title}-${name}-${colorScheme}-${width}.png`,
        fullPage: true,
      });
    }
  }
  assert.deepEqual(errors, [], `${title}: sitede konsol hatası`);
  await context.close();
}

async function webhooks(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/settings`);
  await page.getByLabel('Yeni webhook adresi').fill('https://ornek.invalid/kanca');
  await page.getByRole('button', { name: 'Webhook ekle' }).click();
  await page.getByRole('dialog').getByText('bir daha gösterilmez').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Kapat' }).click();
  await page.getByRole('button', { name: 'Deneme gönder' }).click();
  await page
    .getByText(/Webhook adresi/)
    .last()
    .waitFor();
  await page.locator('.notice-error').waitFor();
  await page.locator('.list').getByRole('button', { name: 'Sil' }).click();
  await page.getByText('https://ornek.invalid/kanca').waitFor({ state: 'detached' });
  step('webhook eklendi, denendi ve silindi');
}
