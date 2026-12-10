import { type PublicComment, siteSettingsSchema } from '@cfblog/core';
import { loadBuiltInTheme } from '@cfblog/themes/node';
import { describe, expect, it } from 'vitest';
import { buildSite, type SiteSnapshot } from '../src/index.ts';
import { makePost, makeSnapshot, NOW, rawHtml } from './fixtures.ts';

const theme = await loadBuiltInTheme('minimal');
const core = { blockStyles: '', loader: 'l', visit: 'v', islands: { comments: 'c', like: 'b' } };

const comment = (id: string, overrides: Partial<PublicComment> = {}): PublicComment => ({
  id,
  postId: 'yazi',
  parentId: null,
  authorName: `Yazan ${id}`,
  content: `Metin ${id}`,
  createdAt: `2026-05-01T00:00:0${id}.000Z`,
  approvedAt: `2026-05-02T00:00:0${id}.000Z`,
  ...overrides,
});

async function build(overrides: Partial<SiteSnapshot> = {}, settings: object = {}) {
  const snapshot = makeSnapshot({
    posts: [makePost('yazi')],
    settings: siteSettingsSchema.parse({ turnstileSiteKey: 'anahtar', ...settings }),
    ...overrides,
  });
  const site = await buildSite(snapshot, { theme, sanitizer: rawHtml, core, now: NOW });
  return { html: String(site.files.get('blog/yazi/index.html')), headers: site.headers };
}

describe('yorumlar', () => {
  it('onaylı yorum ve yanıt sayfaya yazılır; en yeni onay tarihi taşınır', async () => {
    const { html } = await build({
      comments: [
        comment('2', { parentId: '1' }),
        comment('1'),
        comment('3', { parentId: 'silinmis' }),
        comment('4', { postId: 'baska' }),
      ],
    });
    expect(html).toMatch(/id="comment-1"[\s\S]*class="comment-replies"><li>[\s\S]*id="comment-2"/);
    expect(html).not.toContain('comment-3');
    expect(html).not.toContain('comment-4');
    expect(html).toContain('data-since="2026-05-02T00:00:02.000Z"');
  });

  it('metin HTML olarak yorumlanmaz, bağlantılar işaretlenir', async () => {
    const { html } = await build({
      comments: [
        comment('1', {
          authorName: '<b>x</b>',
          content: '<script>a</script>\n\nBak: https://a.example/?q="x">. javascript:alert(1)',
        }),
      ],
    });
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('<p>&lt;script&gt;a&lt;/script&gt;</p>');
    expect(html).toContain(
      '<a href="https://a.example/?q=" rel="nofollow ugc noopener">https://a.example/?q=</a>',
    );
    expect(html).not.toContain('href="javascript');
  });

  it('kapalıysa form yoktur; yorum da yoksa bölüm hiç çıkmaz', async () => {
    const closed = { commentsEnabled: false };
    expect((await build({}, closed)).html).not.toContain('class="comments"');
    const { html } = await build({ comments: [comment('1')] }, closed);
    expect(html).toContain('comment-1');
    expect(html).not.toContain('comment-form"');
    const old = [makePost('yazi', { publishedAt: '2020-01-01T00:00:00.000Z' })];
    const { html: oldHtml } = await build({ posts: old }, { commentsCloseAfterDays: 30 });
    expect(oldHtml).not.toContain('comment-form"');
    expect(oldHtml).toContain('class="like"');
  });

  it('bot koruması yoksa hiçbiri çıkmaz ve üçüncü taraf scripte izin verilmez', async () => {
    const off = await build({}, { turnstileSiteKey: '' });
    expect(off.html).not.toMatch(/class="(?:comments|like)"/);
    expect(off.headers).not.toContain('challenges.cloudflare.com');
    const on = await build();
    expect(on.html).toContain('comment-form"');
    expect(on.headers).toMatch(/script-src [^;]*https:\/\/challenges\.cloudflare\.com/);
    expect(on.html).not.toContain('challenges.cloudflare.com');
  });
});
