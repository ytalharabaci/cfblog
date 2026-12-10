# cfblog

Cloudflare üzerinde çalışan statik blog ve CMS. Proje geliştirme aşamasındadır; mimari kararlar
[CLAUDE.md](CLAUDE.md) dosyasındadır.

## Geliştirme

Node.js 22, 24 veya 26 ve pnpm gerekir.

```bash
pnpm install
pnpm demo        # örnek siteyi derler ve http://localhost:4173 adresinde sunar
pnpm dev         # yönetim paneli: http://localhost:5173/admin/
pnpm typecheck
pnpm lint
pnpm test
pnpm e2e         # kurulu Chrome ile uçtan uca test
```

`pnpm dev` hesabınıza bağlanmaz: Access girişi ve deploy API'si bu bilgisayarda taklit edilir,
yayınladığınız site http://localhost:4174 adresinde açılır. İlk kullanımda panelin Ayarlar
sayfasında site ve görsel adresine `http://localhost:4174` yazın. Yerel veriyi sıfırlamak için
`.cloudflare/state` klasörünü silin.

## İçerik blokları

Editördeki "Blok ekle" menüsünden eklenir veya Markdown olarak yazılır:

| Blok           | Yazım                                                                    |
| -------------- | ------------------------------------------------------------------------ |
| Kod            | ` ```ts title="x.ts" {2,4-6} `; değişiklik göstermek için ` ```ts diff ` |
| Diyagram       | ` ```mermaid alt="Açıklama" `                                            |
| Kutu           | `:::not`, `:::ipucu`, `:::uyari`, `:::tehlike`; `:::` ile kapanır        |
| Akordeon       | `:::detay Başlık`; `:::` ile kapanır                                     |
| Sekmeler       | `:::tabs` içinde `@tab Başlık` satırları; `:::` ile kapanır              |
| Dipnot         | Metinde `[^1]`, ayrı satırda `[^1]: açıklama`                            |
| YouTube, Vimeo | `::youtube{id=…}` veya `::embed{url=… title="…"}`                        |
