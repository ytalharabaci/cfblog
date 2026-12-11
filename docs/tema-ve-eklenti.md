# Tema ve eklenti yazma

Paket, bir klasörün `.zip` halidir. Panelde **Görünüm** sayfasından yüklenir. Çalışan örnekler:
temalar için [packages/themes](../packages/themes), eklenti için [ornek-eklenti](ornek-eklenti).

## Paketin içi

```
theme.json veya plugin.json    zorunlu
templates/, partials/          .liquid şablonlar
slots/, blocks/                yalnızca eklentide; .liquid parçalar
assets/                        css, js, font, görsel
locales/tr.json, en.json       metinler
screenshot.webp                temanın panelde görünen resmi
```

- İzinli uzantılar: `liquid json css js woff2 webp avif svg png`.
- Sınırlar: zip 10 MB, dosya başına 5 MB, açılmış hali 25 MB, 500 dosya.
- Yüklenmiş bir sürümün üzerine yazılamaz. Değişiklik yapınca `version` değerini artırın.
- Paketin JS dosyaları yalnızca yayınlanan sitede çalışır. Güvenlik politikası başka adresten script
  yüklenmesine ve HTML içine yazılmış script veya stile izin vermez.

## Paket bilgileri

```json
{
  "name": "benim-temam",
  "title": "Benim temam",
  "version": "1.0.0",
  "engine": "^0.1.0",
  "type": "theme",
  "settings": {
    "accent": { "type": "color", "label": "Vurgu rengi", "default": "#0b57d0" }
  }
}
```

`type`: `theme` veya `plugin`. `engine`: uyumlu çekirdek sürümü (`*`, `1.2.3`, `^1.2.3`, `>=1.2.3`).

## Ayarlar

Paneldeki form `settings` alanından üretilir. Her ayarda `label` zorunlu, `hint` isteğe bağlıdır.

| `type`   | Diğer alanlar                                   | Şablondaki değer                                |
| -------- | ----------------------------------------------- | ----------------------------------------------- |
| `color`  | `default` (`#rrggbb`)                           | metin                                           |
| `select` | `options` (`[{ "value", "label" }]`), `default` | seçilen `value`                                 |
| `toggle` | `default`                                       | `true` / `false`                                |
| `range`  | `min`, `max`, `step`, `unit`, `default`         | sayı                                            |
| `text`   | `default`                                       | metin                                           |
| `image`  | —                                               | `src srcset width height alt` veya boş (`null`) |

Şablonda `settings.ad` ile okunur. `text` ve `image` dışındakiler, varsayılandan farklıysa CSS
değişkeni de olur. Bu yüzden CSS'te varsayılanı siz yazarsınız:

```css
a {
  color: var(--theme-accent, #0b57d0);
} /* tema */
.kutu {
  color: var(--benim-eklentim-line, #0b57d0);
} /* eklenti: --<eklenti adı>-<ayar> */
```

Ayar adındaki `_`, CSS değişkeninde `-` olur.

## Tema

Temada olmayan her dosya `minimal` temasından alınır. Yalnızca değiştirdiğinizi yazın.

- `assets/extend.css`: `minimal`'ın stilinin sonuna eklenir. En kolay yol budur.
- `assets/theme.css`: `minimal`'ın stilinin yerine geçer.

Şablonlar: `index`, `post`, `page`, `archive`, `search`, `404` ve bunların kullandığı `layout`.
Kullanılabilen değerler: `site`, `settings`, `page_title`, `post`, `posts`, `term`, `pagination`,
`categories` ve `navigation` (kategorilere göre yazı listesi).

- `categories`: ana sayfada ve arşivde, kategori düğmeleri için `name`, `url`, `is_current`.
- `post.related`, `post.previous`, `post.next`: ilgili, önceki ve sonraki yazı. Hazır görünümü
  `{% render "post-end", post: post %}` basar. Seride `previous` ve `next` komşu bölümlerdir.
- `post.series`: yazı bir serideyse `name`, `url`, `part`, `total` ve `parts` (`title`, `url`,
  `is_current`), değilse boş. Hazır görünümü `{% series %}` basar.
- Listedeki yazılarda `is_featured`: öne çıkan yazı. Yalnızca ana sayfada ve en başta olur.

| Etiket                                               | Görevi                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `{% seo %}`, `{% theme_init %}`, `{% islands %}`     | `layout` içinde, `<head>`'de bulunmalıdır                                     |
| `{% menu "header" %}`, `{% menu "footer" %}`         | Menü                                                                          |
| `{% toc %}`, `{% reading_time %}`                    | İçindekiler ve okuma süresi. `{% toc "h2" %}` yalnızca ana bölümleri listeler |
| `{% share %}`                                        | Sosyal medyada paylaşma bağlantıları                                          |
| `{% reading_progress %}`                             | Okuma çubuğu ve yukarı çık düğmesi, `<article>` içinde                        |
| `{% series %}`                                       | Yazı serisinin bölümleri. Yazı seride değilse boştur                          |
| `{% social_links %}`                                 | Sosyal hesaplar. X, Bluesky, GitHub ve LinkedIn simgesiyle görünür            |
| `{% author_box %}`                                   | Yazar kutusu. Ayarlar'da doldurulmamışsa boştur                               |
| `{% like_button %}`, `{% comments %}`                | Beğeni ve yorumlar                                                            |
| `{% search_box "header" %}`, `{% search_box %}`      | Üst menüdeki arama kutusu, arama sayfası formu                                |
| `{% widgets "post_end" %}`, `{% widgets "footer" %}` | Eklentilerin parçaları. Yazılmazsa görünmezler                                |

Süzgeçler: `asset_url` (paketteki dosyanın adresi), `localdate` (tarih), `t` (`locales` metni) ve
`raw`. Değerler kendiliğinden HTML'e güvenli hale getirilir; `raw` yalnızca `post.content` için gerekir.

## Eklenti

- **Sayfaya parça eklemek:** `slots/head.liquid`, `slots/post_end.liquid`, `slots/footer.liquid`.
- **Yazıya blok eklemek:** `plugin.json` içinde `blocks` tanımlanır, şablonu `blocks/<ad>.liquid`
  olur. Blok editörün "Blok ekle" menüsünde çıkar; Markdown'da `::ad{alan="değer"}` yazılır.
  Değerler şablonda `block.alan` ile okunur. Blok çıktısı her zaman temizlenir, script içeremez.

Stil dosyanızı `slots/head.liquid` ile yükleyin:

```liquid
<link rel="stylesheet" href="{{ 'kutu.css' | asset_url }}">
```

Eklenti kapatılırsa yazılardaki blokları düz metin olarak görünür.
