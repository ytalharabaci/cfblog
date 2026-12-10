import type { CreatePostInput } from '@cfblog/core';

type Content = Pick<CreatePostInput, 'title' | 'slug' | 'contentMd'>;

interface FirstContent {
  readonly post: Content;
  readonly privacy: Content;
}

const TURKISH: FirstContent = {
  post: {
    title: 'Merhaba dünya',
    slug: 'merhaba-dunya',
    contentMd: `Bu, blogunuzdaki ilk yazı. Düzenleyebilir veya çöp kutusuna atabilirsiniz.

## Neler yapabilirsiniz?

- Yazıya görsel, kod, diyagram ve video ekleyebilirsiniz.
- Görünüm sayfasından temayı değiştirebilirsiniz.
- Yazıyı ileri bir tarihe zamanlayabilirsiniz.

:::ipucu
Bir blok eklemek için editördeki "Blok ekle" düğmesini kullanın.
:::
`,
  },
  privacy: {
    title: 'Gizlilik',
    slug: 'gizlilik',
    contentMd: `*Bu metin bir örnektir. Kendi sitenize göre düzenleyin.*

## Toplanan bilgiler

Bu site üyelik istemez ve çerezle reklam takibi yapmaz.

- **Yorumlar:** Yazdığınız ad, isteğe bağlı e-posta adresiniz ve yorumunuz saklanır. E-posta adresiniz yayınlanmaz.
- **IP adresi:** Saklanmaz. Kötüye kullanımı önlemek için yalnızca geri çevrilemeyen bir özeti tutulur.
- **Okunma sayıları:** Hangi sayfanın, hangi ülkeden ve hangi cihaz türüyle okunduğu kişiye bağlanmadan sayılır.

## Üçüncü taraflar

Site Cloudflare üzerinde barındırılır. Yorum veya beğeni gönderdiğinizde bot denetimi için Cloudflare Turnstile, bir videoyu başlattığınızda YouTube veya Vimeo yüklenir.

## Haklarınız

6698 sayılı KVKK kapsamında verilerinizin silinmesini veya düzeltilmesini isteyebilirsiniz.
`,
  },
};

const ENGLISH: FirstContent = {
  post: {
    title: 'Hello world',
    slug: 'hello-world',
    contentMd: `This is the first post on your blog. Edit it or move it to the trash.

## What you can do

- Add images, code, diagrams and videos.
- Change the theme.
- Schedule posts.
`,
  },
  privacy: {
    title: 'Privacy',
    slug: 'privacy',
    contentMd: `*This is a sample. Please edit it to match your site.*

## What is collected

This site has no accounts and no advertising cookies.

- **Comments:** your name, optional email address and comment are stored. Your email is never published.
- **IP address:** not stored. Only an irreversible digest is kept, to prevent abuse.
- **Page views:** counted by page, country and device type, without identifying you.

## Third parties

The site is hosted on Cloudflare. Cloudflare Turnstile loads when you comment or like a post; YouTube or Vimeo loads when you start a video.
`,
  },
};

export function firstContent(language: string): FirstContent {
  return /^tr\b/i.test(language) ? TURKISH : ENGLISH;
}
