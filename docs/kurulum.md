# cfblog kurulumu

cfblog, kendi Cloudflare hesabınızda ve kendi alan adınızda çalışan bir blogdur. Cloudflare'in
ücretsiz planı yeterlidir.

## Gerekenler

- **Node.js** 22, 24 veya 26: <https://nodejs.org>
- **Cloudflare hesabı** ve Cloudflare'e eklenmiş bir alan adı
- Cloudflare panelinde **R2** ve **Zero Trust**'ın ücretsiz planları açılmış olmalı. Açık değilse
  kurulum aracı açacağınız sayfayı gösterir.

## Kurulum

```bash
npx cfblog install
```

Araç tarayıcıda Cloudflare girişini açar, blogun adresini sorar, yapacaklarını listeler ve onayınızı
alır. Önce denemek için sonuna `--dry-run` ekleyin: hiçbir şey değiştirilmez.

Kurulum sırasında iki Cloudflare token'ı istenir. Araç, izinleri seçili sayfanın bağlantısını verir:

| Token                   | Ne için                                 |
| ----------------------- | --------------------------------------- |
| Workers Scripts: Edit   | Panelden yayın yapmak. Zorunlu.         |
| Account Analytics: Read | İstatistik sayfası. Boş geçebilirsiniz. |

Yarıda kalırsa komutu yeniden çalıştırın. Tamamlanan adımlar tekrarlanmaz. Araç dolu bir adresin,
veritabanının veya deponun üzerine yazmaz.

Sonra `https://<blogunuz>/admin/` adresini açıp giriş yapın. Blogun adını ve temasını seçince site
yayınlanır.

## Güncelleme

Yeni sürüm çıkınca panelde **Güncelle** düğmesi görünür. Basınca yeni sürüm kurulur, panel yenilenir
ve site kendiliğinden yeniden yayınlanır.

Panel bir sürümü kuramıyorsa, veya panel açılmıyorsa, bilgisayarınızda çalıştırın:

```bash
npx cfblog@latest update
```

Site aynen korunur. Komuttan sonra panelde "Siteyi yayınla" düğmesine basın.

## Eski yazıları aktarma

Panelde Yazılar ekranındaki **İçe aktar** düğmesiyle bilgisayarınızdaki bir klasör seçilir. İçindeki
her `.md` dosyası bir yazı olur, yanındaki görseller de yüklenir. Hugo, Jekyll ve Astro'nun dosya
başı bilgileri tanınır:

```markdown
---
title: Yazının başlığı
date: 2024-05-06
description: Kısa özet
categories: [Güvenlik]
tags: [Linux]
series: Yazı serisinin adı
series_order: 1
image: kapak.png
draft: false
---
```

Hepsi isteğe bağlıdır. Yazının adresi dosyanın adıdır, `index.md` ise klasörün adı. Kapak en az
1200 × 630 px olmalıdır. Blogda aynı adreste yazı varsa yeniden eklenmez.

## Yedek

```bash
npx cfblog backup            # bulunduğunuz klasörde yeni bir yedek klasörü açar
npx cfblog restore <klasör>  # yedeği boş bir kuruluma yükler
```

Yedekte yorum yazanların e-postaları ve webhook anahtarları bulunur. Başkasıyla paylaşmayın. Geri
yüklemek için aynı cfblog sürümü kurulu ve blog boş olmalıdır. Panelde kurulum ekranını doldurmadan
`restore` çalıştırın.

Yanlışlıkla silinen veriler için Cloudflare D1'in "Time Travel" özelliği son 7 güne geri dönebilir.
