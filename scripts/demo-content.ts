import { type Post, siteSettingsSchema, type Term } from '@cfblog/core';
import type { SiteSnapshot } from '@cfblog/renderer';

const LONG_POST = `
cfblog, sayfaları önceden derleyip doğrudan Cloudflare'in ağından sunar. Bu yazı temanın
tüm temel öğelerini gösterir: [bağlantı](/hakkinda/), **kalın**, *eğik* ve \`satır içi kod\`.

## Neden statik?

Ziyaretçi sayfayı açtığında hiçbir sunucu kodu çalışmaz. Bunun üç sonucu var:

1. Sayfalar hızlı açılır.
2. Günlük istek kotası dolsa bile site açık kalır.
3. Saldırı yüzeyi küçülür.

> İyi bir yazı sistemi, yazarken de okurken de ortadan kaybolur.

### Türkçe karakterler

Iğdır, İstanbul, Şırnak, Çorum, Ödemiş ve Üsküdar. Alfabe: ğ ü ş ı ö ç Ğ Ü Ş İ Ö Ç.

## Kod

\`\`\`ts
export function postPath(post: { readonly type: PostType; readonly slug: string }): string {
  return post.type === 'post' ? \`/blog/\${post.slug}/\` : \`/\${post.slug}/\`;
}
\`\`\`

## Geniş tablo

| Bileşen | Görev | Ücretsiz sınır | Aşılınca ne olur | Not |
| --- | --- | ---: | --- | --- |
| Static Assets | Public site | Sınırsız istek | Uygulanmaz | Sürüm başına 20.000 dosya |
| Workers | API | 100.000 istek/gün | Yorum ve beğeni durur | Site açık kalır |
| D1 | İçerik | 100.000 yazma/gün | Kayıt durur | Yayındaki site etkilenmez |

### Uzun kelime

Muvaffakiyetsizleştiricileştiriveremeyebileceklerimizdenmişsinizcesine

## Sonuç

- Birinci madde
- İkinci madde
  - Alt madde

---

Okuduğunuz için teşekkürler.
`;

const terms: Term[] = [
  {
    id: 't1',
    taxonomy: 'category',
    slug: 'yazilim',
    name: 'Yazılım',
    parentId: null,
    description: 'Kod, araçlar ve mimari üzerine.',
  },
  {
    id: 't2',
    taxonomy: 'tag',
    slug: 'cloudflare',
    name: 'Cloudflare',
    parentId: null,
    description: '',
  },
];

function post(overrides: Partial<Post> & Pick<Post, 'id' | 'slug' | 'title'>): Post {
  return {
    type: 'post',
    excerpt: '',
    contentMd: 'Kısa bir deneme yazısı.',
    coverMediaId: null,
    status: 'published',
    publishedAt: '2026-01-15T09:00:00.000Z',
    updatedAt: '2026-01-15T09:00:00.000Z',
    version: 1,
    commentsEnabled: null,
    likesEnabled: null,
    meta: {},
    termIds: ['t1'],
    ...overrides,
  };
}

export const demoSnapshot: SiteSnapshot = {
  settings: siteSettingsSchema.parse({
    title: 'cfblog demo',
    authorName: 'Demo Yazar',
    description: 'Statik blog derleyicisinin örnek çıktısı.',
    postsPerPage: 5,
    menus: {
      header: [
        { label: 'Yazılar', url: '/' },
        { label: 'Hakkında', url: '/hakkinda/' },
      ],
    },
  }),
  terms,
  media: [],
  comments: [],
  redirects: [{ fromPath: '/blog/eski-adres/', toPath: '/blog/merhaba-dunya/', code: 301 }],
  posts: [
    post({
      id: 'p0',
      slug: 'merhaba-dunya',
      title: 'Merhaba dünya: statik bir blog nasıl çalışır?',
      contentMd: LONG_POST,
      publishedAt: '2026-02-01T09:00:00.000Z',
      updatedAt: '2026-02-03T09:00:00.000Z',
      termIds: ['t1', 't2'],
    }),
    ...Array.from({ length: 7 }, (_, i) =>
      post({ id: `p${i + 1}`, slug: `deneme-${i + 1}`, title: `Deneme yazısı ${i + 1}` }),
    ),
    post({ id: 'd1', slug: 'taslak', title: 'Yayınlanmamış taslak', status: 'draft' }),
    post({
      id: 'a1',
      type: 'page',
      slug: 'hakkinda',
      title: 'Hakkında',
      contentMd: 'Bu site **cfblog** ile derlendi.',
      termIds: [],
    }),
  ],
};
