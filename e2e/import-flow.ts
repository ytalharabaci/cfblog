import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, Page } from 'playwright-core';
import { waitPublished } from './publish-flow.ts';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';
import { stateDir } from '../scripts/dev-cloud/state-dir.ts';

const POST = `---
title: Aktarılan yazı
date: 2024-05-06
description: Başka bir yerden geldi.
categories: [Aktarılanlar]
image: kapak.png
series: Aktarılan seri
series_order: 1
---
Metin

![Şema](sema.png "Açıklama")
`;

const SECOND = `---
title: Aktarılan ikinci yazı
date: 2024-05-07
---
Metin
`;

/** Klasördeki yazıları görselleriyle birlikte ekle → yayınla → sitede gör. */
export async function importFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));

  const folder = join(stateDir, 'aktar');
  await writeFolder(page, folder);
  await page.goto(`${admin}#/posts`);
  await page.getByRole('link', { name: 'İçe aktar' }).click();
  await page.getByLabel('Klasör seçin').setInputFiles(folder);
  await page.getByRole('heading', { name: '2 yazı bulundu' }).waitFor();
  await checkAppearance(page, 'içe aktarma');
  await page.getByRole('button', { name: '2 yazıyı ekle' }).click();
  await page.getByText('2 yazı eklendi.').waitFor();
  await page.getByRole('button', { name: 'Siteyi şimdi yayınla' }).click();
  await waitPublished(page);
  await addToSeries(page, admin);

  const html = await (await fetch(`${SITE}/blog/aktarilan/`)).text();
  assert.match(html, /<h1>Aktarılan yazı<\/h1>/);
  assert.match(html, /datetime="2024-05-06/);
  assert.match(html, /<img[^>]+alt="Şema"/);
  assert.match(html, /og:image" content="[^"]+-1200\.jpg"/);
  assert.match(html, /Aktarılanlar/);

  assert.match(html, /class="series-part">1 \/ 2</);
  await page.goto(`${SITE}/blog/aktarilan/`);
  await page.locator('.series summary').click();
  await checkAppearance(page, 'yazı serisi');
  await page.locator('.series').getByRole('link', { name: 'Serinin bütün yazıları' }).click();
  await page.getByRole('heading', { level: 1, name: 'Aktarılan seri' }).waitFor();
  await checkAppearance(page, 'serinin sayfası');

  // Aynı klasör yeniden seçilince yazı ikinci kez eklenmez.
  await page.goto(`${admin}#/posts`);
  await page.getByRole('link', { name: 'İçe aktar' }).click();
  await page.getByLabel('Klasör seçin').setInputFiles(folder);
  assert.ok(await page.getByRole('button', { name: '0 yazıyı ekle' }).isDisabled());
  await context.close();
  console.log('✓ klasördeki yazılar görselleriyle içe aktarıldı');
}

/** Yazı ekranından seriye bölüm ekler. */
async function addToSeries(page: Page, admin: string): Promise<void> {
  await page.goto(`${admin}#/posts`);
  await page.getByRole('link', { name: 'Aktarılan ikinci yazı' }).click();
  const name = page.getByLabel('Seri adı');
  if (!(await name.isVisible())) await page.getByRole('button', { name: 'Yazı ayarları' }).click();
  // Öneriler gelince bölüm sırası kendiliğinden bulunur.
  await page.locator('datalist option[value="Aktarılan seri"]').waitFor({ state: 'attached' });
  await name.fill('Aktarılan seri');
  assert.equal(await page.getByLabel('Bölüm', { exact: true }).inputValue(), '2');
  await checkAppearance(page, 'yazı ayarları');
  await page.getByRole('button', { name: 'Güncelle', exact: true }).click();
  await waitPublished(page);
}

async function writeFolder(page: Page, folder: string): Promise<void> {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, 'aktarilan'), { recursive: true });
  writeFileSync(join(folder, 'aktarilan', 'index.md'), POST);
  writeFileSync(join(folder, 'aktarilan-ikinci.md'), SECOND);
  for (const [name, width, height] of [
    ['kapak.png', 1300, 700],
    ['sema.png', 600, 400],
  ] as const) {
    const data = await page.evaluate(
      ([w, h]) => {
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { width: w, height: h });
        canvas.getContext('2d')?.fillRect(0, 0, w / 2, h);
        return canvas.toDataURL('image/png').split(',')[1] ?? '';
      },
      [width, height] as const,
    );
    writeFileSync(join(folder, 'aktarilan', name), Buffer.from(data, 'base64'));
  }
}

async function checkAppearance(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      assert.ok(!overflow, `${name} ${width}px genişlikte taşıyor`);
    }
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      violations.map(({ id }) => id),
      [],
      name,
    );
  }
}
