import type { CreatePostInput } from '@cfblog/core';

type Content = Pick<CreatePostInput, 'title' | 'slug' | 'contentMd'>;

export const FIRST_POST: Content = {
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
};
