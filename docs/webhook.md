# Webhook

Sitede bir şey olduğunda verdiğiniz adrese `POST` isteği gönderilir. Adresler panelde **Ayarlar**
sayfasından eklenir (en fazla 5, yalnızca `https`).

```json
{ "event": "published", "sentAt": "2026-01-01T12:00:00.000Z", "data": { "filesChanged": 3 } }
```

| `event`           | Ne zaman                       | `data`                               |
| ----------------- | ------------------------------ | ------------------------------------ |
| `comment`         | Onay bekleyen yeni yorum       | `postTitle`, `authorName`, `content` |
| `published`       | Site yayınlandı                | `filesChanged`                       |
| `schedule_failed` | Zamanlanmış yazı yayınlanamadı | `postTitle`, `reason`                |
| `test`            | Panelde "Deneme gönder"        | boş                                  |

İsteğin sizden geldiğini doğrulamak için `X-Cfblog-Signature` başlığını denetleyin. Değeri
`sha256=` ve ardından `<X-Cfblog-Timestamp>.<gövde>` metninin HMAC-SHA256 özetidir (onaltılık).
Anahtar, webhook eklenirken bir kez gösterilir.

Adres 5 saniye içinde 2xx yanıt vermezse gönderim başarısız sayılır ve tekrar denenmez.
