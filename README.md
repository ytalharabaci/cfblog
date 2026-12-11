# cfblog

Kendi Cloudflare hesabınızda, kendi alan adınızda çalışan kişisel blog. Cloudflare'in ücretsiz
planı yeterlidir. Sunucu veya Git bağlantısı gerekmez.

- Ziyaretçiye giden site tamamen statiktir, hızlı açılır.
- Yazılar tarayıcıdaki panelden yazılır: görsel, kod, diyagram, video.
- Yorum, beğeni, arama, istatistik, zamanlanmış yayın, temalar ve eklentiler.

## Kurulum

```bash
npx cfblog install
```

Gerekenler ve adımlar: [docs/kurulum.md](docs/kurulum.md)

## Geliştirme

Mimari kararlar [CLAUDE.md](CLAUDE.md) dosyasındadır.

Node.js 22, 24 veya 26 ve pnpm gerekir.

```bash
pnpm install
pnpm demo        # örnek siteyi derler ve http://localhost:4173 adresinde sunar
pnpm dev         # yönetim paneli: http://localhost:5173/admin/
pnpm typecheck
pnpm lint
pnpm test
pnpm e2e         # kurulu Chrome ile uçtan uca test
pnpm dast        # çalışan siteye güvenlik taraması, Docker gerekir
pnpm release     # npm paketini hazırlar: packages/cli/release/
```

`pnpm dev` hesabınıza bağlanmaz: Access girişi ve deploy API'si bu bilgisayarda taklit edilir,
yayınladığınız site http://localhost:4174 adresinde açılır. İlk kullanımda panelin Ayarlar
sayfasında site ve görsel adresine `http://localhost:4174` yazın. Yerel veriyi sıfırlamak için
`.cloudflare/state` klasörünü silin.

Yerelde bot koruması denetlenmez ve istatistik sayıları örnektir. Yorum ve beğeniyi denemek için
Ayarlar'daki Turnstile site anahtarına Cloudflare'in test anahtarını yazın:
`1x00000000000000000000AA`. Cron görevleri kendiliğinden çalışmaz, sunucu açıkken elle çalıştırılır:

```bash
curl "http://localhost:5173/cdn-cgi/local/scheduled?cron=*/5+*+*+*+*"   # zamanlanmış yazılar
curl "http://localhost:5173/cdn-cgi/local/scheduled?cron=0+*+*+*+*"     # istatistik
```

Günlük çalışma `test` dalında yapılır. `prod` dalına yalnızca `test`ten pull request ile geçilir:
[docs/gelistirme-sureci.md](docs/gelistirme-sureci.md). Güvenlik açığı bildirmek için:
[SECURITY.md](SECURITY.md).

## Yorum, beğeni ve istatistik ayarları

Aşağıdaki Worker secret'ları isteğe bağlıdır. Eksik olanın özelliği kapalı kalır, site çalışır.

| Secret                          | Ne için                                                              |
| ------------------------------- | -------------------------------------------------------------------- |
| `TURNSTILE_SECRET`, `SITE_SALT` | Yorum ve beğeni. Ayarlar'a Turnstile site anahtarı da yazılmalıdır.  |
| `CF_ANALYTICS_TOKEN`            | İstatistik. Yalnızca "Account Analytics: Read" izinli bir API token. |
| `MAIL_FROM`                     | Yeni yorum e-postası. Email Routing açık bir adres olmalıdır.        |

## Temalar ve eklentiler

Panelin **Görünüm** sayfasından tema seçilir, ayarlanır ve `.zip` olarak tema veya eklenti yüklenir.

- [Tema ve eklenti yazma](docs/tema-ve-eklenti.md)
- [Webhook](docs/webhook.md)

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
