import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { DEV_CLOUD_URL as SITE } from '../scripts/dev-cloud/index.ts';

const step = (name: string) => console.log(`✓ ${name}`);
const URL_PATH = `${SITE}/blog/bloklar/`;
const DARK_AND_LIGHT = ['light', 'dark'] as const;

const CONTENT = `
Işıklı bir giriş[^1].

\`\`\`ts title="ornek.ts" {2}
import { a } from 'b';
export const cokUzunBirDegiskenAdi = async (x: number): Promise<string> => \`\${x} metre kare alan\`;
// yorum satırı
\`\`\`

\`\`\`ts diff
-const eski = 1;
+const yeni = 2;
\`\`\`

\`\`\`mermaid alt="Yayın akışı"
flowchart LR
  A[Yaz] --> B{Hazır mı?}
  B -->|evet| C[Yayınla]
  B -->|hayır| A
\`\`\`

:::not
Not **içeriği**
:::

:::ipucu
İpucu içeriği
:::

:::uyari Dikkat edin
Uyarı içeriği
:::

:::tehlike
Tehlike içeriği
:::

:::detay Devamı
Gizli metin
:::

:::tabs
@tab npm

npm install

@tab pnpm

pnpm install
:::

::youtube{id=dQw4w9WgXcQ title="Örnek video"}

::embed{url="https://vimeo.com/76979871"}

[^1]: Dipnot metni.
`;

/** Her blok: editörde yazılır, yayınlanır, sitede çalışır. */
export async function blocksFlow(browser: Browser, admin: string): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(`Panelde hata: ${error.message}`));
  await stubVideos(context);

  await page.goto(`${admin}#/posts/new`);
  await page.getByLabel('Başlık').fill('Bloklar');
  await page.getByRole('button', { name: 'Yazmaya başla' }).click();
  await useBlockMenu(page);

  await page.getByRole('button', { name: 'Markdown' }).click();
  const source = page.getByLabel('İçerik (Markdown)');
  await source.fill(CONTENT);
  await page.getByRole('button', { name: 'Markdown' }).click();
  await page.locator('.rich-text .block-diagram img').waitFor();
  assert.equal(await page.locator('.rich-text .block-callout').count(), 4);
  await page.screenshot({ path: '.cloudflare/e2e/bloklar-editor.png', fullPage: true });
  step('bloklar görsel editörde açılıyor');

  await page.getByRole('button', { name: 'Önizle' }).click();
  const preview = page.frameLocator('iframe[title="Önizleme"]');
  const diagram = preview.locator('.diagram .only-light');
  await diagram.scrollIntoViewIfNeeded();
  await waitForImage(page, () =>
    diagram.evaluate((image: HTMLImageElement) => image.naturalWidth > 0),
  );
  await page.getByRole('button', { name: 'Kapat' }).click();
  step('önizlemede diyagram görünüyor');

  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expectStatus(page, /Site yayında/);

  for (const colorScheme of DARK_AND_LIGHT) await checkAppearance(browser, colorScheme);
  await checkIslands(browser);
  await checkWithoutScript(browser);
  await checkSearch(browser);

  await page.getByRole('button', { name: 'Markdown' }).click();
  await source.fill('Yeni metin\n\n```mermaid\nbu bir diyagram değil\n```');
  await page.getByRole('button', { name: 'Güncelle' }).click();
  await expectStatus(page, /"Bloklar": Mermaid diyagramı çizilemedi/);
  const live = await (await context.request.get(URL_PATH)).text();
  assert.match(live, /Tehlike içeriği/);
  assert.equal(await page.locator('.diagram-workspace').count(), 0);
  step('bozuk diyagram yayını durdurdu, site değişmedi');
  await context.close();
}

async function useBlockMenu(page: Page): Promise<void> {
  const editor = page.getByRole('textbox', { name: 'İçerik' });
  await editor.click();
  await page.keyboard.type('Kutuya girecek');
  await pickBlock(page, 'Uyarı kutusu');
  await page.locator('.block-callout[data-kind="uyari"]').waitFor();
  await page.getByRole('button', { name: 'Kutu ayarları' }).click();
  await page.getByRole('dialog').getByLabel('Başlık').fill('Özel');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await page.locator('.block-callout[data-title="Özel"]').waitFor();

  await pickBlock(page, 'Dipnot');
  await page.locator('.block-footnote').waitFor();
  await pickBlock(page, 'Video');
  await page.getByRole('dialog').getByLabel('Adres').fill('https://youtu.be/dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Tamam' }).click();
  await page.locator('.block-embed').waitFor();
  await page.getByRole('button', { name: 'Markdown' }).click();
  const text = await page.getByLabel('İçerik (Markdown)').inputValue();
  assert.match(text, /:::uyari Özel\n/);
  assert.match(text, /Kutuya girecek\[\^1\]/);
  assert.match(text, /^\[\^1\]:/m);
  assert.match(text, /::youtube\{id=dQw4w9WgXcQ\}/);
  await page.getByRole('button', { name: 'Markdown' }).click();
  step('blok menüsü çalışıyor');
}

async function pickBlock(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Blok ekle' }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

async function checkAppearance(browser: Browser, colorScheme: 'light' | 'dark'): Promise<void> {
  const context = await browser.newContext({ colorScheme, locale: 'tr' });
  await stubVideos(context);
  const page = await context.newPage();
  const errors = collectErrors(page);
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of [URL_PATH, `${SITE}/search/?q=giris`]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      if (path === URL_PATH) {
        for (const selector of ['.code-tools button', '.zoom-button', '[role="tab"]']) {
          await page
            .locator(selector.startsWith('.zoom') ? '.diagram' : '.tabs')
            .scrollIntoViewIfNeeded();
          await page.locator(selector).first().waitFor();
        }
        await page.locator(`.diagram .only-${colorScheme}`).scrollIntoViewIfNeeded();
        await waitForImage(page, () =>
          page
            .locator(`.diagram .only-${colorScheme}`)
            .evaluate((image: HTMLImageElement) => image.naturalWidth > 0),
        );
      }
      const where = `${path} ${colorScheme} ${width}px`;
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
      const name = path === URL_PATH ? 'bloklar' : 'arama';
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `.cloudflare/e2e/site-${name}-${colorScheme}-${width}.png`,
        fullPage: true,
      });
    }
  }
  assert.deepEqual(errors, [], 'sitede konsol hatası');
  await context.close();
  step(`bloklar sitede düzgün görünüyor (${colorScheme})`);
}

async function checkIslands(browser: Browser): Promise<void> {
  const context = await browser.newContext({
    locale: 'tr',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await stubVideos(context);
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto(URL_PATH);

  await page.getByRole('button', { name: 'Kopyala' }).first().click();
  await page.getByRole('button', { name: 'Kopyalandı' }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^import \{ a \} from 'b';\r?\nexport const/);

  // Island'lar ancak görünür olunca yüklenir.
  await page.locator('.tabs').scrollIntoViewIfNeeded();
  await page.getByRole('tab', { name: 'pnpm' }).click();
  assert.ok(await page.getByText('pnpm install').isVisible());
  assert.ok(!(await page.getByText('npm install', { exact: true }).isVisible()));
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.getByText('npm install', { exact: true }).isVisible());

  await page.locator('.diagram').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Büyüt' }).click();
  await page.getByRole('dialog').getByRole('img', { name: 'Yayın akışı' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);

  const video = page.locator('.embed').first();
  await video.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Örnek video' }).click();
  const frame = page.locator('.embed iframe');
  assert.equal(
    await frame.getAttribute('src'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
  );
  assert.deepEqual(errors, [], 'sitede konsol hatası');
  await context.close();
  step('kopyalama, sekmeler, büyütme ve video çalışıyor');
}

async function checkWithoutScript(browser: Browser): Promise<void> {
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'tr' });
  await stubVideos(context);
  const page = await context.newPage();
  await page.goto(URL_PATH);
  for (const text of ['npm install', 'pnpm install', 'Dikkat edin', 'Dipnot metni.']) {
    assert.ok(await page.getByText(text).first().isVisible(), text);
  }
  const href = await page.getByRole('link', { name: 'Örnek video' }).getAttribute('href');
  assert.equal(href, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await context.close();
  step('JavaScript kapalıyken içerik okunuyor');
}

async function checkSearch(browser: Browser): Promise<void> {
  const context = await browser.newContext({ locale: 'tr' });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto(SITE);
  const input = page.getByLabel('Aranacak kelime');
  for (const query of ['IŞIKLI', 'isikli', 'ışık', 'isiklo']) {
    await input.fill(query);
    await page.locator('.search-results a', { hasText: 'Bloklar' }).waitFor();
    await page.getByText(/^[1-9]\d* sonuç bulundu\.$/).waitFor();
    await input.fill('');
    await page.waitForFunction(() => !document.querySelector('.search-results li'));
  }
  await input.fill('<img src=x onerror=alert(1)>');
  await page.getByText('Sonuç bulunamadı.').waitFor();
  assert.equal(new URL(page.url()).pathname, '/', 'arama sayfadan ayrılmamalı');
  await page.keyboard.press('Escape');
  await page.locator('.site-search-panel').waitFor({ state: 'hidden' });

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await input.fill('');
      await input.fill('isik');
      const result = page.locator('.site-search-panel a', { hasText: 'Bloklar' });
      await result.waitFor();
      const box = await page.locator('.site-search-panel').boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, `arama paneli ${width}px`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(
        violations.map(({ id }) => id),
        [],
        `arama ${colorScheme} ${width}px`,
      );
      if (process.env['SHOTS']) {
        await page.screenshot({ path: `${process.env['SHOTS']}/ara-${colorScheme}-${width}.png` });
      }
    }
  }
  await page.locator('.site-search-panel a', { hasText: 'Bloklar' }).click();
  await page.waitForURL(/\/blog\//);
  assert.deepEqual(errors, [], 'aramada konsol hatası');
  await context.close();
  step('Türkçe arama sonuç veriyor');
}

/** Testler dış ağa çıkmasın. */
async function stubVideos(context: BrowserContext): Promise<void> {
  const videos = /^https:\/\/(?:[a-z0-9-]+\.)*(?:ytimg|youtube-nocookie|vimeo)\.com\//;
  await context.route(videos, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"/>',
    }),
  );
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const isFavicon = message.location().url.endsWith('/favicon.ico');
    if (message.type() === 'error' && !isFavicon) errors.push(message.text());
  });
  return errors;
}

async function expectStatus(page: Page, pattern: RegExp): Promise<void> {
  const status = page.locator('.publish-status');
  await status.getByText(/Site yayında|Yayınlanamadı/).waitFor();
  const text = await status.innerText();
  assert.match(text, pattern);
  await status.getByRole('button', { name: 'Kapat' }).click();
}

async function waitForImage(page: Page, isLoaded: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await isLoaded()) return;
    await page.waitForTimeout(100);
  }
  assert.fail('görsel yüklenmedi');
}
