# CLAUDE.md — cfblog

Cloudflare üzerinde çalışan, Git bağlantısı gerektirmeyen, herkesin kendi Cloudflare hesabına kurup kendi domainine bağlayabildiği **statik blog + CMS** projesi.

Bu dosya projenin anayasasıdır. Mimari kararlar burada gerekçeleriyle yazılıdır. Bir karara aykırı kod yazmadan önce dur ve kullanıcıya sor.

---

## 1. Ürün özeti

- **Tek kullanıcılı kişisel blog.** Her kurulumun tek sahibi ve tek yazarı vardır. Kullanıcı tablosu, rol, yazar sayfası veya kullanıcı yönetimi yoktur.
- Ziyaretçiye giden site **tamamen statiktir**: HTML, CSS ve JS dosyaları Workers Static Assets'ten sunulur. Public sayfalar için Worker çalışmaz.
- İçerik, tarayıcıda çalışan bir **CMS** (admin paneli) ile yönetilir. "Yayınla" butonu sayfaları **tarayıcıda derler** ve yeni bir static assets sürümü olarak deploy eder.
- WordPress benzeri özellikler: yorum, beğeni, okunma istatistiği, arama, kategoriler/etiketler, sabit sayfalar, zamanlanmış yayın, sürüm geçmişi, temalar ve eklenti paketleri.
- **Hedef plan: Cloudflare Workers Free.** Her özellik ücretsiz planda çalışmak zorundadır. Ücretli plan gerektiren bir özellik ancak isteğe bağlı bir eklenti olarak, varsayılanda kapalı şekilde eklenebilir.
- **Git yok:** Kurulan site hiçbir Git reposuna bağlı değildir. GitHub reposu yalnızca kaynak kodun yeridir; sürümler `cfblog` npm paketiyle dağıtılır.
- **Arayüz dili:** Site ve panel yalnızca Türkçedir, dil seçimi yoktur. Kullanıcının gördüğü metinlerde noktalı virgül kullanılmaz.
- **Dil:** Baştan sona TypeScript. PHP yok, başka bir sunucu dili yok.

---

## 2. Değişmez kararlar

Aşağıdaki kararları kullanıcıya sormadan değiştirme:

1. **Public sayfalar Worker'dan geçmez.** HTML, CSS, JS, RSS, sitemap ve arama indeksi static assets'tir. Görseller R2'de durur ve R2 custom domain (`media.<domain>`) üzerinden sunulur.
2. **Worker HTML üretmez.** Markdown işleme, şablon derleme, kod renklendirme, Mermaid çizimi ve görsel işleme **tarayıcıda** (admin panelinde) yapılır. Worker yalnızca veri saklar, doğrulama yapar, deploy isteklerini Cloudflare API'sine iletir ve hafif API uçlarını çalıştırır. Gerekçe: ücretsiz planda Worker başına CPU süresi 10 ms.
3. **Admin girişi yalnızca Cloudflare Access ile yapılır.** Uygulamada şifre tablosu, kayıt formu veya oturum sistemi yoktur. Worker, `/admin/api/*` altındaki her istekte `Cf-Access-Jwt-Assertion` başlığını `jose` ile doğrular: imza (JWKS), `iss = TEAM_DOMAIN`, `aud = POLICY_AUD`. Access'in önde olmasına güvenip doğrulamayı atlamak yasaktır.
4. **Ziyaretçiler için üyelik veya kimlik doğrulama yoktur.** Yorum ve beğeni girişsizdir. Bot koruması Turnstile ile yapılır.
5. **İçerik D1'de Markdown olarak saklanır.** Editör Tiptap ve `@tiptap/markdown`'dır. Derleyici de `marked` kullanır, çünkü Tiptap'in Markdown eklentisi de MarkedJS kullanıyor. Editör ve yayın çıktısı aynı ayrıştırıcıdan geçmelidir.
6. **Tema ve eklentiler kod çalıştırmaz.** Şablonlar LiquidJS ile yazılır. Bir tema veya eklenti paketinin JS dosyası yalnızca yayındaki sitede çalışır, admin paneline asla yüklenmez.
7. **CLI olarak `cf` kullanılır.** Wrangler'a bağımlılık eklenmez. Yapılandırma dosyası `cloudflare.config.ts`'dir. `cf` henüz beta olduğu için komutları `cf --help` veya `cf cli search` ile doğrula. Komutları ezberden yazma.
8. **Deploy to Cloudflare butonu kullanılmaz.** Bu buton kurulan projeyi kullanıcının GitHub/GitLab hesabına bağlıyor.

---

## 3. Mimari

```
Ziyaretçi ─┬─► HTML/CSS/JS/feed/sitemap/search-index → Workers Static Assets  (Worker çalışmaz)
           ├─► Görseller                              → R2 custom domain       (Worker çalışmaz, CDN cache)
           └─► POST /api/hit (sayfa başına 1 istek)   → Worker → D1 + Analytics Engine
               POST /api/like, /api/comments          → Worker → D1 (Turnstile)

Admin ──► /admin/* (SPA, static assets, Access arkasında)
          └─► /admin/api/* → Worker (JWT doğrulama) → D1 / R2 / Cloudflare API (deploy aracısı)

Cron ──► zamanlanmış sürümleri yayına al · saatlik istatistik özeti
```

### Cloudflare bileşenleri

| Bileşen | Görev |
|---|---|
| Worker (Hono) | `/api/*`, `/admin/api/*`, cron, deploy aracısı |
| Static Assets | Public site + admin SPA + çekirdek island scriptleri + tema dosyaları |
| D1 | Tek gerçeklik kaynağı: içerik, yorum, beğeni, ayarlar, yönlendirmeler |
| R2 `cfblog-media` (`MEDIA`) | Yalnızca görseller. Özel alan adıyla herkese açıktır, başka hiçbir şey yazılmaz. |
| R2 `cfblog` (`BUCKET`) | **Dışarıya kapalı:** `themes/` (yüklenen paketler), `system/` (Worker paketi, `release.json`, `install.json`, yayın manifestleri, `stats.json`) |
| Analytics Engine | Okunma, referrer, ülke, cihaz bilgisi (D1'e okunma yazılmaz) |
| Email Routing `send_email` | Yalnızca yöneticinin **doğrulanmış** adresine bildirim gönderir. Binding `destination_address` ile tek adrese kilitlenir. Varsayılanda kapalıdır; alan adında Email Routing zaten açıksa kurulumda sorulur (açmak MX kayıtlarını değiştirir). |
| Turnstile | Yorum ve beğeni bot koruması |
| Access | `/admin` ve `/admin/api` koruması |
| Cron Triggers | Zamanlanmış yayın, istatistik özeti |

### Static assets yapılandırması

- `run_worker_first: ["/api/*", "/admin/api/*"]`. Diğer tüm yollar doğrudan assets'ten sunulur.
- `not_found_handling: "404-page"`
- Yönlendirmeler D1'deki `redirects` tablosundan `_redirects` dosyasına, cache ve güvenlik başlıkları `_headers` dosyasına derlenir.

---

## 4. Free plan bütçesi (tasarım kısıtları)

| Kaynak | Ücretsiz limit | Kural |
|---|---|---|
| Worker istekleri | Günde 100k | Public sayfa başına **en fazla 1** Worker isteği (`/api/hit`). Kota dolsa bile site açık kalmalı. |
| Worker CPU | Çağrı başına 10 ms | Worker'da parse, render, hash, base64, sıkıştırma gibi ağır işler yapılmaz. Gövdeler stream edilir. |
| Subrequest | Fetch ile 50, Cloudflare servislerine 1000 | Deploy aracısı her çağrıda tek bir yükleme paketi iletir. Döngü tarayıcıda döner. |
| D1 | Günde 5M satır okuma, 100k yazma, toplam 5 GB, veritabanı başına 500 MB | Okunma sayısı D1'e yazılmaz. Otomatik kayıt D1'e en sık 30 saniyede bir gider. Sayaçlar `post_stats` tablosunda tutulur, `COUNT(*)` taraması yapılmaz. |
| R2 | 10 GB, ayda 1M yazma / 10M okuma | Medya CDN cache'li custom domain üzerinden sunulur. |
| Analytics Engine | Günde 100k yazma, 10k sorgu | `/api/hit` başına 1 veri noktası. Admin ekranı sorgu sonuçlarını cache'ler. |
| Static Assets | İstek sınırsız, sürüm başına 20k dosya | Deploy öncesi dosya sayısını kontrol et, 18k'yı geçerse admin'de uyar. |
| E-posta | Doğrulanmış hedef adrese ücretsiz | Rastgele alıcılara gönderim yok: yorumcuya bildirim, bülten, magic link yapılmaz. |

Limitler değişebilir. Bir limitin üzerine kritik bir karar kuruyorsan Cloudflare dokümanından güncel değeri kontrol et.

---

## 5. Repo yapısı

pnpm workspaces monorepo. Paketler arası tipler ortaktır.

```
cfblog/
├─ CLAUDE.md
├─ cloudflare.config.ts          # cf CLI yapılandırması (Worker, assets, D1, R2, AE, cron, send_email)
├─ packages/
│  ├─ core/                      # Saf domain: tipler, entity'ler, port arayüzleri, iş kuralları. Runtime bağımlılığı yok.
│  ├─ renderer/                  # Markdown → HTML, Liquid temalar, SEO, feed, sitemap, arama indeksi.
│  │                             # DOM gerektirmeyen saf çekirdek + adapter ile eklenen DOM'lu adımlar (Mermaid).
│  ├─ blocks/                    # İçerik blokları: kod, mermaid, callout, tabs, embed, math… (bkz. §9)
│  ├─ islands/                   # Public sitedeki küçük interaktif scriptler + island loader
│  ├─ worker/                    # Hono uygulaması: api, admin-api, deploy aracısı, cron, adapter'lar
│  ├─ admin/                     # React + Vite SPA: editör, medya, yorumlar, temalar, ayarlar, istatistik
│  ├─ themes/                    # Dahili temalar (minimal, dergi, dokumantasyon, vitrin), §10'daki paket formatında
│  └─ cli/                       # npx cfblog install | update | backup | restore
├─ migrations/                   # 0001_init.sql, 0002_… (yalnızca ileri yönlü)
└─ docs/                         # Kurulum, tema geliştirme, eklenti formatı
```

Bağımlılık yönü tek yönlüdür:
`core ← renderer ← blocks ← (admin, worker, cli)`. `core` hiçbir pakete bağımlı olamaz. `cli` yalnızca `core`'a bağımlıdır. `worker`, `admin` paketini import edemez, `admin` de `worker` paketini import edemez. Ortak tipler `core` paketindedir.

---

## 6. SOLID ve kod tasarımı

Ports & adapters (hexagonal) mimarisi kullanılır. Domain mantığı Cloudflare'i bilmez.

- **S (Tek sorumluluk):** Her modülün tek bir değişme nedeni olur. Route handler yalnızca doğrulama ve yönlendirme yapar, iş kuralı servistedir, veri erişimi repository'dedir. 300 satırı geçen bir dosya bölünmeli mi diye düşün.
- **O (Açık/kapalı):** Yeni yetenekler çekirdek değiştirilerek değil, **kayıt defterlerine (registry)** ekleme yapılarak eklenir:
  - `BlockRegistry`: içerik blokları
  - `IslandRegistry`: interaktif scriptler
  - `NotifierRegistry`: e-posta, Telegram, webhook bildirimleri
  - `ImporterRegistry`: WordPress WXR, Ghost, Markdown içe aktarma
  - `TemplateTagRegistry`: `{% seo %}`, `{% comments %}` gibi Liquid etiketleri
- **L (Yerine geçme):** Bir portun her implementasyonu sözleşmeye birebir uyar. Örneğin `InMemoryPostRepository` testlerde `D1PostRepository`'nin yerine sorunsuz geçebilmelidir. Sözleşme testleri her implementasyona karşı çalıştırılır.
- **I (Arayüz ayrımı):** Arayüzler küçüktür: `PostReader` ve `PostWriter` ayrıdır, `MediaStore` ile `MediaUrlBuilder` ayrıdır. Public API yalnızca okuma arayüzlerini alır.
- **D (Bağımlılığın tersine çevrilmesi):** Servisler somut sınıflara değil port arayüzlerine bağımlıdır. Bağımlılıklar tek bir composition root'ta bağlanır: `worker/src/container.ts` içindeki `createContainer(env)` her istekte Hono context'ine konur. Admin tarafında karşılığı `admin/src/container.ts`'dir.

```ts
// packages/core/src/ports/post.ts
export interface PostReader { getBySlug(slug: Slug): Promise<Post | null>; list(q: PostQuery): Promise<Page<PostSummary>> }
export interface PostWriter { save(draft: PostDraft, expectedVersion: number): Promise<Post> }

// packages/core/src/ports/publisher.ts
export interface SitePublisher { publish(changes: SiteFileSet): Promise<DeployResult> } // StaticAssetsPublisher implementasyonu worker/admin tarafında
```

### Kod kuralları

- TypeScript `strict`, `noUncheckedIndexedAccess`. `any` kullanılmaz. `unknown` değerler daraltılarak kullanılır.
- Sistem sınırlarındaki her girdi (HTTP gövdesi, query, D1 satırı, tema manifesti, zip içeriği) **zod** ile doğrulanır. Hono'da `@hono/zod-validator` kullanılır.
- Hatalar tiplidir: `DomainError` alt sınıfları veya `Result<T, E>`. Worker hataları tek bir middleware'de HTTP yanıtına çevrilir. Stack trace kullanıcıya gösterilmez.
- Entry point dışında default export yoktur. Dosya adları kebab-case'tir.
- Saf fonksiyonlar tercih edilir. Saat ve rastgelelik `Clock` ve `IdGenerator` portlarıyla enjekte edilir, böylece test edilebilir.
- Yorum satırı "ne" değil "neden" anlatır.
- Bağımlılık eklemeden önce sor: paket Workers'ta çalışıyor mu (native modül olmamalı, `fs` kullanmamalı), boyutu ne kadar, bakımı aktif mi? Public siteye giden her KB'ın bir gerekçesi olmalı.

---

## 7. Veri modeli (D1)

```
site_settings (key TEXT PK, value TEXT JSON, updated_at)          -- schema_version, aktif tema, tema ayarları, yorum/beğeni anahtarları…
posts         (id, type post|page, slug, title, excerpt, content_md, cover_media_id,
               status draft|scheduled|published|trashed, published_at, updated_at, version INTEGER,
               comments_enabled NULL|0|1, likes_enabled NULL|0|1, meta_json)   -- NULL = genel ayarı devral; UNIQUE(type, slug)
post_revisions(id, post_id, title, content_md, created_at)
terms         (id, taxonomy category|tag, slug, name, parent_id, description, position)  -- UNIQUE(taxonomy, slug); position: kategorilerin sitedeki sırası
post_terms    (post_id, term_id, PK(post_id, term_id))
post_stats    (post_id PK, likes INTEGER, comments_approved INTEGER)          -- sayaçlar; COUNT taraması yapılmaz
comments      (id, post_id, parent_id, author_name, author_email NULL, content_text,
               status pending|approved|spam|trashed, ip_hash, edit_key_hash, created_at, approved_at)
likes         (post_id, visitor_hash, created_at, PK(post_id, visitor_hash))
media         (id, r2_base_key, mime, width, height, variants_json, alt, fallback NULL|jpg|png, created_at)
redirects     (from_path PK, to_path, code 301|302)
deploys       (id, kind publish|rebuild|scheduled|theme, status, files_changed, started_at, finished_at, error)
pending_versions (id, post_id, post_version, publish_at, base_deploy_id, version_id, files_changed, problem, created_at)
webhooks      (id, event, url, secret, active)
packages      (name, version, manifest_json, created_at, PK(name, version))  -- yüklenmiş tema ve eklentiler; dosyaları R2'de
```

- Migration'lar `migrations/` klasöründe, yalnızca ileri yönlüdür. Worker ilk istekte `schema_version` değerine bakar ve eksik migration'ları uygular. Aynı anda iki migration çalışmasın diye `site_settings` tablosundaki bir kilit kaydı kullanılır.
- Yazı serisi `posts.meta_json` içindeki `series: {name, part}` alanıdır. Aynı adı taşıyan, yayında en az iki yazı bir seri olur ve `/series/<slug>/` sayfası üretilir.
- Her sorgu indeksli kolonlarla yapılır. `WHERE` koşulundaki her kolonun indeksi olmalıdır.
- Kayıt işlemleri iyimser kilit (optimistic lock) kullanır: `UPDATE … WHERE id=? AND version=?`. Hiçbir satır etkilenmediyse `ConflictError` fırlatılır.

---

## 8. API

### Public (Worker, girişsiz)

| Uç | Görev |
|---|---|
| `POST /api/hit` `{postId, since, referrer}` | Analytics Engine'e 1 veri noktası yazar. Yanıt: `{likes, commentsEnabled, likesEnabled, newComments[]}`; kişiye özel değildir, 60 saniye cache'lenir. `since` sayfadaki en yeni yorumun onay tarihidir. "Beğendim" bilgisi tarayıcıda tutulur. |
| `POST /api/like` `{postId, turnstileToken}` | `visitor_hash = SHA-256(IP + UA + site_salt)`, `likes` tablosuna `INSERT OR IGNORE`, `post_stats` sayacını artırır. |
| `POST /api/comments` | Turnstile doğrulaması + IP özeti başına son 10 dakikadaki yorum sayısı sınırı (yalnızca okuma) + kara liste kontrolü. Yorum `pending` olarak kaydedilir, yöneticiye bildirim `ctx.waitUntil` içinde gönderilir. Yanıt `{id, editKey}` içerir. |
| `PATCH/DELETE /api/comments/:id` | `X-Edit-Key` başlığıyla, gönderimden sonraki 15 dakika içinde. Düzeltilen yorum yeniden onaya düşer. |

- Onaylı yorumlar derlemede sayfaya yazılır; son yayından sonra onaylananlar `/api/hit` yanıtıyla gelir. Yanıtlar tek seviyedir.
- Turnstile anahtarı (site ayarı), `TURNSTILE_SECRET` veya `SITE_SALT` eksikse yorum ve beğeni kapalıdır. Turnstile scripti ancak ziyaretçi form veya beğeni düğmesini kullanınca yüklenir; §12'deki üçüncü taraf sınırının tek istisnasıdır.
- Yorumlar **düz metindir**. Markdown veya HTML kabul edilmez. İstemci tarafında yalnızca `textContent` ile basılır. URL'ler `rel="nofollow ugc noopener"` ile bağlantıya çevrilir, paragraflar satır boşluğundan ayrılır.
- Yorumlar kapalıysa (genel ayar, yazı ayarı veya "X günden eski yazılar" kuralı) API reddeder. Bu kontrol her zaman sunucu tarafında yapılır.

### Admin (`/admin/api/*`, Access JWT zorunlu)

Yazılar (CRUD, sürümler, çöp kutusu), terimler, medya yükleme, yorum moderasyonu, ayarlar, temalar (yükle, listele, önizle, etkinleştir), istatistikler (Analytics Engine SQL API), içe/dışa aktarma, deploy aracısı:

- `GET /admin/api/deploy/base`: Son yayının kimliğini, kurulu sürümü ve korunan panel dosyalarını döner. Manifesti tarayıcı birleştirir.
- `POST /admin/api/deploy/session`: Manifesti Cloudflare'e iletir (`assets-upload-session`), yüklenmesi gereken paketleri döner.
- `POST /admin/api/deploy/upload`: Her çağrıda **tek bir paket** iletir. Gövde tarayıcıda base64'e çevrilmiş olarak gelir, Worker yalnızca stream eder.
- `PUT /admin/api/deploy/manifests/:id`: Yayının manifestini, `_headers` ve `_redirects` içeriğiyle birlikte R2'ye yazar (`npx cfblog update` siteyi bununla korur).
- `GET /admin/api/deploy/setup`: Hiç yayın yapılmadıysa `needed: true` ve kurulum aracının yazdığı adresler.
- `POST /admin/api/deploy/finalize`: Arada başka yayın olduysa 409 döner. Worker paketini R2'deki `system/worker/<ver>/` klasöründen akıtır; binding'leri `inherit` olarak sayıp `bindings_inherit=strict` ile yeni sürümü yükler ve deploy eder.

- `PUT /admin/api/deploy/bundles/:id` ve `POST /admin/api/deploy/update`: Panelden güncelleme. Yeni Worker paketini R2'ye akıtır; yalnızca daha yeni sürümü ve kurulu binding'leri kabul eder.
- `GET/POST/DELETE /admin/api/deploy/schedule`: Zamanlanmış sürümlerin durumu, yüklenmesi ve silinmesi.
- `/admin/api/packages`: Tema ve eklenti paketleri. Zip `/:ad/:sürüm/file` ucundan Worker'da açılmadan R2'ye akıtılır; etkin paket silinemez.
- `/admin/api/webhooks`: Webhook ekleme, silme, deneme. En fazla 5 `https` adresi; imza anahtarı yalnızca eklenirken döner. Gövde HMAC-SHA256 ile imzalanır, tekrar denenmez.

Cloudflare API token'ı yalnızca **Workers Scripts: Edit** iznine sahiptir, secret olarak saklanır ve hiçbir yanıtta dönmez.

### Cron

- Her 5 dakikada bir, zamanı gelen `pending_versions` kayıtlarını yayına alır. Panel zamanlarken siteyi o andaki haliyle derleyip **yayına alınmamış bir Worker sürümü** olarak yükler; cron yalnızca `deployments` isteği atar. Sürümler zincirdir (`base_deploy_id`): araya başka bir yayın girdiyse veya yazı değiştiyse sürüm geçersizdir, **asla yayınlanmaz**, sahibine e-posta gider. Panel her yayından sonra bekleyenleri yeniden hazırlar.
- Saatte bir, Analytics Engine'den okunma toplamlarını alır ve R2'deki `system/stats.json` dosyasına yazar. Bunun için yalnızca `Account Analytics: Read` izinli ayrı bir token (`CF_ANALYTICS_TOKEN`) kullanılır; yoksa istatistik ekranı kapalıdır.

---

## 9. İçerik ve bloklar

Her blok, blok kaydına (`createBlocks`) eklenen bir `RenderBlock` nesnesidir: `{ name, extension (marked), island? }`. Yazım kuralı (`packages/blocks/src/syntax`) yayın ve editör için ortaktır; Tiptap node'u `admin/src/editor/blocks` altındadır. Yeni bir blok eklemek çekirdek kodu değiştirmeyi gerektirmez.

| Blok | Markdown | Derleme (tarayıcıda) | Ziyaretçide JS |
|---|---|---|---|
| Kod | ` ```ts title="x.ts" {2,4-6} ` | **Shiki** (JavaScript regex motoru, çünkü CSP WASM'a izin vermez). Renkler satır içi stil değil CSS sınıfıdır; açık ve koyu tema birlikte, satır vurgulama, diff, dosya adı | Kopyala ve satır sığdırma island'ı |
| Mermaid | ` ```mermaid ` | Admin tarayıcısında **SVG'ye çevrilir**, açık ve koyu iki sürüm. SVG ayrı dosyadır ve `<img>` ile gösterilir (CSP; id çakışması olmaz). Alt metin: `alt="…"`. Çizim hatası olursa yayın engellenir ve editörde gösterilir. | İsteğe bağlı: yakınlaştırma/kaydırma/tam ekran island'ı. Mermaid kütüphanesi ziyaretçiye **gönderilmez**. |
| Callout | `:::not`, `:::ipucu`, `:::uyari`, `:::tehlike` | Statik HTML | Yok |
| Sekmeler | `:::tabs` içinde `@tab Başlık` | Statik HTML + ARIA | Küçük island (JS yoksa tüm sekmeler alt alta görünür) |
| Akordeon | `:::detay Başlık` | Yerel `<details>` | Yok |
| YouTube / embed | `::youtube{id=…}`, `::embed{url=…}` | Hafif önizleme (facade): küçük resim + oynat butonu | Tıklayınca iframe yüklenir |
| Matematik (eklenti) | `$…$`, `$$…$$` | KaTeX ile HTML'e çevrilir | Yok (yalnızca CSS) |
| Görsel | `![alt](…)` + başlık | `srcset`/`sizes`, `width`/`height`, `loading="lazy"` (ilk görsel hariç) | İsteğe bağlı lightbox |
| Yan yana görseller | Boş satır bırakmadan alt alta yazılan iki veya daha fazla görsel | `<p class="image-row">`: ikisi yarım genişlikte, daha fazlası logo boyunda | Yok |
| Tablo | GFM | Yatay kaydırılabilir sarmalayıcı içinde | Yok |
| Dipnot | GFM dipnot | Statik | Yok |

- Ağır işler (Shiki, Mermaid, KaTeX) **yalnızca derleme anında, admin panelinde** çalışır. Admin'de de ihtiyaç anında dinamik import ile yüklenir.
- Markdown çıktısı her derlemede sanitize edilir (DOMPurify, admin tarafında). Yazıdaki ham HTML de bu temizlikten geçer.
- Kapak, yüklenirken 1200 × 630 px (1.91:1) ölçüsüne kırpılır, daha küçük görsel kabul edilmez. Sosyal ağlar için yanına JPEG kopyası (`<id>-1200.jpg`), site simgesinin yanına PNG kopyası yazılır (`media.fallback`). `og:image` bu kopyayı gösterir.
- Görsel yükleme: tarayıcıda Canvas/OffscreenCanvas ile WebP'ye çevrilir, 480/960/1600 px genişliklerde üretilir, `media/<yıl>/<ay>/<id>-<w>.webp` yoluna yazılır ve `Cache-Control: public, max-age=31536000, immutable` ile sunulur.

### Islands

- Tek bir loader (≤ 2 KB gzip) sayfadaki `[data-island]` öğelerini bulur ve island'ı ancak öğe görünür olduğunda (IntersectionObserver) veya tarayıcı boştayken dinamik import ile yükler.
- Her sayfa yalnızca kendi kullandığı island'ları yükler. Derleyici sayfa başına island listesi üretir ve `modulepreload` ekler.
- Island'lar vanilla TS ile yazılır. Gerekirse Preact kullanılabilir. React public siteye girmez.
- JS kapalıyken de içerik okunabilir kalmalıdır (progressive enhancement).

---

## 10. Tema ve eklenti sistemi

### Paket formatı

```
<paket>.zip
├─ theme.json | plugin.json   # name, version, author, engine (çekirdek semver aralığı), type, settings şeması
├─ templates/                 # layout, index, post, page, archive, 404 (.liquid). Eksik olanlar varsayılan temadan alınır.
├─ partials/
├─ blocks/                    # eklenti: içerik bloğu şablonları (`::ad{…}`), manifestteki `blocks` ile tanımlanır
├─ slots/                     # eklenti: sayfaya eklenen parçalar (head, post_end, footer)
├─ assets/                    # css, js, font, görsel
├─ locales/tr.json, en.json
└─ screenshot.webp
```

- Paket yüklenirken zod ile manifest doğrulaması, çekirdek sürüm uyumu kontrolü, izin verilen uzantı listesi (`.liquid .json .css .js .woff2 .webp .avif .svg .png`), dosya başına boyut sınırı ve zip-slip (yol geçişi) koruması uygulanır. JS içeren paketler için yükleme sırasında uyarı gösterilir. Bu denetimleri **panel** yapar; paket her kullanımda yeniden doğrulanır.
- Paketler R2'de tek zip olarak (`themes/<ad>/<sürüm>/package.zip`) saklanır; zip'i panel açar. Yüklenmiş sürümün üzerine yazılmaz. Etkin paketlerin dosyaları sitede `/_theme/<ad>/<sürüm>-<özet>/` altında, immutable cache başlığıyla yayınlanır.
- Temada olmayan şablon, metin ve dosyalar `minimal`'dan alınır. `assets/extend.css`, `minimal`'ın stilinin sonuna eklenir.
- Çekirdeğin sağladığı Liquid etiketleri: `{% seo %}`, `{% theme_init %}`, `{% comments %}`, `{% like_button %}`, `{% search_box %}`, `{% menu "header" %}`, `{% toc %}`, `{% reading_time %}`, `{% share %}` (paylaş bağlantıları), `{% reading_progress %}`, `{% author_box %}`, `{% series %}` (yazı serisi), `{% social_links %}` (sosyal hesaplar), `{% widgets "post_end" %}` (eklenti parçaları), `{% islands %}`. Temalar yorum, beğeni, paylaşım veya SEO mantığını kendileri kurmaz.
- `settings` şemasından admin'de form otomatik üretilir. Desteklenen tipler: `color`, `select`, `toggle`, `range`, `image`, `text`. Değerler D1'de saklanır, şablona `settings.*` olarak, varsayılandan farklıysa temanın CSS dosyasına değişken olarak (`--theme-<ayar>`, eklentide `--<eklenti>-<ayar>`) yazılır. Serbest metin ve görsel CSS'e yazılmaz. Satır içi stil kullanılmaz (CSP).
- Eklenti türleri: tema, içerik bloğu, widget, head/footer kod parçası. Sunucu tarafında mantık gerektiren entegrasyonlar eklentiyle değil webhook'larla yapılır.
- Eklenti bloğunun çıktısı da sanitize edilir. Kapalı eklentinin bloğu düz metin olarak görünür. Eklentiler için CSP gevşetilmez; dış adresten script yüklenemez.
- Rehber: `docs/tema-ve-eklenti.md`.
- Dahili temalar da aynı formatta yazılır. Tema geliştiricileri için örnek olarak bunlara bakılır.

---

## 11. Tasarım sistemi: responsive, açık/koyu mod, okunabilirlik

### Tasarım token'ları

Tüm renk, boşluk, yazı tipi ve yarıçap değerleri `:root` üzerinde CSS custom property olarak tanımlanır. Bileşenler sabit değer (hardcoded) kullanmaz. Tema ayarları yalnızca token'ları değiştirir.

### Açık / koyu mod

- Üç durum vardır: **Sistem** (varsayılan), **Açık**, **Koyu**. Seçim `localStorage` içinde saklanır, okuma ve yazma `try/catch` içinde yapılır.
- `{% theme_init %}`, `<head>` içine satır içi (inline) küçük bir script basar. Bu script `data-theme` niteliğini sayfa çizilmeden **önce** ayarlar, böylece sayfa yüklenirken renk yanıp sönmesi (FOUC) olmaz.
- Panel, etkin temanın renklerini ve siteyle aynı açık/koyu seçimini kullanır. Renkler temanın stilinden yalnızca hex değeri olarak okunur, okunaklı değilse panel kendi renklerinde kalır.
- Koyu mod `@media (prefers-color-scheme: dark)` + `:root:not([data-theme="light"])` ve `:root[data-theme="dark"]` seçicileriyle tanımlanır. `color-scheme` özelliği her iki modda da doğru ayarlanır.
- Kod blokları (Shiki), Mermaid SVG'leri, callout'lar ve embed önizlemeleri iki modda da test edilir. İki modda da metin kontrastı WCAG AA (4.5:1) seviyesini sağlamalıdır.

### Okunabilirlik

- Metin sütunu genişliği `max-inline-size: var(--measure)`, varsayılan `68ch`, tema ayarından 60–80ch arasında değiştirilebilir.
- Akışkan yazı boyutu: `font-size: clamp(1rem, 0.95rem + 0.35vw, 1.1875rem)`. Başlıklar modüler bir ölçekle büyür, ölçek oranı tema ayarıdır.
- Gövde metninde `line-height` 1.65–1.75, başlıklarda 1.2–1.3. Paragraflar arasında yeterli boşluk bırakılır.
- Fontlar siteyle birlikte barındırılır (self-hosted), `woff2` formatında ve **latin-ext alt kümesiyle** gelir (ğ, ş, ı, İ için zorunlu). `font-display: swap` kullanılır ve ana font preload edilir. İstenirse sistem font yığını seçeneği de sunulur.
- `<html lang="tr">` ayarlanmalıdır. `text-transform: uppercase` ancak bu sayede "i → İ" dönüşümünü doğru yapar. Tarihler `Intl.DateTimeFormat` ile, site ayarındaki saat dilimine göre biçimlenir.
- Okuyucu kontrolleri: yazı boyutu (A− / A / A+) ve tema seçimi. Tercihler `localStorage`'da saklanır.
- Geniş ekranda yapışkan (sticky) içindekiler tablosu, dar ekranda açılır-kapanır içindekiler. Okuma süresi gösterilir. Okuma ilerleme çubuğu isteğe bağlıdır.
- Uzun kod satırları yatay kaydırılır, metin kaydırması (wrap) kullanıcı tarafından açılabilir. Kod fontu gövde metninden biraz küçüktür ama 14px'in altına inmez.

### Responsive

- Mobile-first yaklaşım. Kırılım noktaları token olarak tanımlanır (`--bp-sm` 640, `--bp-md` 768, `--bp-lg` 1024, `--bp-xl` 1280) ve tema ayarlarından değiştirilebilir.
- Sayfa düzeni için media query, **bileşenler için container query** kullanılır. Örneğin kart, sidebar'da da ana sütunda da kendi genişliğine göre düzen alır.
- Boşluklar `clamp()` ile akışkandır. 320px genişlikte bile yatay kaydırma olmamalıdır.
- Görsellerde `srcset`/`sizes` ve `aspect-ratio` kullanılır. Tablolar, kod blokları ve Mermaid SVG'leri kendi kapsayıcıları içinde kaydırılır veya ölçeklenir. Mermaid SVG'leri `max-inline-size: 100%` ile sığdırılır, dar ekranda yakınlaştırma island'ı devreye girer.
- Dokunmatik hedefler en az 44×44 px'dir. `:hover` etkileri `@media (hover: hover)` içinde tanımlanır.
- `prefers-reduced-motion` tercihine uyulur: animasyonlar kapatılır, kaydırma `smooth` olmaz.

### Erişilebilirlik

WCAG 2.2 AA hedeflenir: semantik HTML, "içeriğe geç" (skip link) bağlantısı, görünür odak halkası, ARIA yalnızca yerel HTML öğesi yetersiz kaldığında, görsellerde alt metin zorunluluğu (editör boş bırakılırsa uyarır), klavye ile tam gezinme.

---

## 12. Performans bütçesi

Yazı sayfası, mobil, 4G bağlantı için:

| Ölçüt | Hedef |
|---|---|
| Lighthouse Performance / Accessibility / SEO | ≥ 95 / 100 / 100 |
| LCP | < 1.8 s |
| CLS | < 0.05 |
| INP | < 150 ms |
| HTML (gzip) | < 30 KB (çok uzun yazılar hariç) |
| CSS toplamı (gzip) | < 25 KB |
| Island'sız JS (gzip) | < 6 KB (loader + `/api/hit` + tema başlatma) |
| Üçüncü taraf script | Varsayılanda 0 |

- Hash'li dosyalar (`/_core/*`, `/_theme/*`) `max-age=31536000, immutable` ile sunulur. HTML dosyaları ETag ile yeniden doğrulanır.
- Render'ı bloklayan tek kaynak ana CSS dosyasıdır; yalnızca blok kullanan sayfalarda buna blok stili (`/_core/blocks.*.css`) eklenir. Script'ler `type="module"` ve `defer` ile yüklenir.
- Tüm sayfalarda ilk görsel `fetchpriority="high"` alır ve lazy yüklenmez.
- Admin paneli bu bütçenin dışındadır, ama editör dışındaki ağır modüller (Shiki, Mermaid, KaTeX, LiquidJS) dinamik import ile yüklenir.

---

## 13. SEO ve yayın çıktıları

Her derlemede: `canonical`, OpenGraph, Twitter Card, JSON-LD (`BlogPosting`, `BreadcrumbList`, `WebSite`, `Person`), `sitemap.xml` (gerekirse parçalara bölünmüş), `feed.xml` (RSS) + `atom.xml`, `robots.txt`, `llms.txt`, `search-index.json`.

Arama tarayıcıda MiniSearch ile yapılır. Türkçe normalizasyon uygulanır: aksanlar sadeleştirilir, ı/i ve İ/I eşlenir.

Slug'lar Türkçe karakter dönüşümüyle üretilir (`ğ→g, ü→u, ş→s, ı→i, ö→o, ç→c`). Yayınlanmış bir yazının slug'ı değişirse eski adres için otomatik 301 yönlendirme kaydı oluşturulur.

### Derleme ve yayın kuralı

Her yayında tüm site tarayıcıda, 20 sayfalık gruplar halinde yeniden derlenir ve ilerleme çubuğu gösterilir. Cloudflare'e **yalnızca içeriği değişen dosyalar yüklenir**: dosya özetleri karşılaştırılır, sonunda tek bir deploy yapılır. Böylece "son yayınlanan hâl" ayrıca saklanmaz ve bayat sayfa kalmaz. Derleme yavaşlarsa yazı sürümüne göre önbellek eklenir.

- Panelin dosyaları (`/admin/*`) site yayınında değişmez veya silinmez. Listeleri R2'deki `system/release.json` kaydındadır. `/_core/*` (island'lar, blok stili, diyagramlar) site derlemesinin çıktısıdır; dosya adı içeriğin özetini taşır.
- `_headers` ve `_redirects` dosya olarak değil, deploy isteğinin `assets.config` alanında gider.
- Yayındaki bir yazı otomatik kaydedilmez, yalnızca tarayıcıda yedeklenir: yarım kalan düzenleme başka bir yazının yayınıyla siteye çıkmamalıdır.

---

## 14. Güvenlik

- Admin'de Access JWT doğrulaması (§2.3). JWT'deki e-posta, `OWNER_EMAIL` secret'ındaki blog sahibinin adresiyle aynı olmalıdır. Başka her e-posta 403 alır.
- İlk kurulum ekranı `/admin/#/setup` adresindedir, yani Access arkasındadır. `TEAM_DOMAIN`, `POLICY_AUD` veya `OWNER_EMAIL` tanımlı değilse admin tamamen kilitli kalır ve yalnızca kurulum talimatı gösterir. `workers.dev` adresi kapatılır veya Access ile korunur.
- CSP: public site ve admin için ayrı politikalar `_headers` ile tanımlanır. Public sitede `script-src 'self'` + tema başlatma script'inin hash'i kullanılır; Turnstile kurulduysa `challenges.cloudflare.com` eklenir. Ayrıca `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff` ve `Cross-Origin-Opener-Policy: same-origin` eklenir. Ziyaretçi API'si ayrıca `Cross-Origin-Resource-Policy: same-origin` döner.
- Ziyaretçi verisi: IP adresi hiçbir zaman ham olarak saklanmaz, yalnızca tuzlanmış (salted) SHA-256 özeti tutulur. `site_salt` kurulumda üretilen bir secret'tır.
- Secret'lar (API token, Turnstile secret key, salt) yalnızca Worker secret'ı olarak saklanır, D1'e, R2'ye veya log'lara yazılmaz.
- Yorum formunda gizlilik metni bulunmaz, gizlilik sayfası oluşturulmaz.

---

## 15. Kurulum ve güncelleme

1. Kullanıcı yerelde `npx cfblog install` komutunu çalıştırır. Araç `cf` CLI üzerinden tarayıcıda Cloudflare girişini açar.
2. Araç yapacaklarını listeleyip onay alır (`--dry-run` yalnızca listeler), sonra sırasıyla: D1 ve iki R2 deposu → `/admin` için Access uygulaması (**Worker'dan önce**; panel hiçbir an açıkta kalmaz) → Turnstile → Worker, panel, secret'lar ve Custom Domain tek deploy'da → görsellerin R2 custom domain'i → `install.json` ve `release.json` → girişsiz erişim denetimi. Migration'ları Worker ilk istekte uygular. API token'larını kullanıcı izinleri seçili bağlantıdan oluşturur, çünkü `cf` girişinin token oluşturma izni yoktur.
3. Kullanıcı `/admin/` adresinde açılan ilk kurulum ekranında site adını, saat dilimini ve temayı seçer. Örnek bir yazı derlenip yayınlanır.

Kurallar: her adım yeniden çalıştırılabilir; dolu bir adresin veya bu araçla kurulmamış bir kaynağın üzerine yazılmaz; secret'lar komut satırına veya ekrana yazılmaz. Cloudflare'e yalnızca `CloudflareAccount` portu üzerinden erişilir, testlerde `FakeAccount` kullanılır. Rehber: `docs/kurulum.md`.

Ön şart: domainin DNS'i Cloudflare'de olmalıdır (ücretsiz zone planı yeterli).

Güncelleme: Panel npm kaydındaki son sürümü denetler ve "Güncelle" düğmesi gösterir. Düğme paketi tarayıcıda indirir, npm'in SHA-512 özetiyle doğrular, Worker'ı ve paneli yayındaki sayfaları koruyarak tek deploy'da yeniler; sayfa yenilenince site yeni sürümle yeniden derlenir. Binding'ler devralınır: yeni kaynak, cron veya secret gerektiren sürümde `scripts/release.ts`'teki `panelFrom` yükseltilir ve panel terminale yönlendirir. Yedek yol `npx cfblog@latest update`: `cf deploy` yalnızca verilen dosyaları yayında tutar; bu yüzden araç önce yayındaki siteyi indirip özetlerini manifestle karşılaştırır, biri bile farklıysa durur.

Yedek: D1 Time Travel (ücretsiz planda 7 gün) + `npx cfblog backup` (D1 verisi JSON olarak, görseller ve paketler; yerel diske) ve `npx cfblog restore` (yalnızca boş kuruluma) + admin panelinden Markdown/JSON dışa aktarma.

---

## 16. Komutlar

`package.json` script'leri kararlı arayüzdür. Altında `cf` CLI çalışır.

```bash
pnpm install
pnpm dev            # Vite + Worker + yerel D1/R2; panel /admin/, yayınlanan site :4174 (Access ve deploy API'si taklit edilir)
pnpm build          # Worker paketi ve panelin production derlemesi
pnpm test           # vitest (birim + sözleşme testleri) + Workers entegrasyon testleri
pnpm typecheck      # tsc -b
pnpm lint           # eslint + prettier --check
pnpm e2e            # kurulu Chrome ile: yaz → yayınla → sitede gör, 320/768/1280 px, açık/koyu, axe
pnpm dast           # yerelde çalışan siteyi OWASP ZAP ile tarar, Docker gerekir
pnpm release        # npm paketi (packages/cli/release/*.tgz); yüklemez
```

---

## 17. Test stratejisi

- `core` ve `renderer`: saf birim testleri. Markdown → HTML çıktıları için snapshot testleri, Türkçe slug ve arama normalizasyonu testleri.
- Port sözleşme testleri, her adapter'a (InMemory, D1, R2) karşı aynı test seti olarak çalıştırılır.
- Worker: Workers çalışma ortamında entegrasyon testleri. Access JWT doğrulaması geçersiz imza, yanlış `aud`, süresi dolmuş token ve başlık eksikliği durumlarıyla test edilir.
- Blok testleri: her blok Markdown → Tiptap → Markdown dönüşümünde içerik kaybetmemeli (round-trip) ve render çıktısı snapshot'la eşleşmelidir.
- E2E (Playwright): yazı oluştur → önizle → yayınla → public sayfada gör, yorum gönder → onayla → yayında gör, tema değiştir, koyu mod. Her biri 320/768/1280 px genişliklerde.
- Görsel kontroller: Lighthouse CI ve performans bütçesi (§12) PR'da kontrol edilir.

---

## 18. Bitti tanımı

Bir iş ancak şu koşulların hepsi sağlandığında tamamlanmış sayılır:

- [ ] `pnpm typecheck`, `pnpm lint` ve `pnpm test` temiz geçiyor.
- [ ] Yeni bir HTTP girdisi varsa zod ile doğrulanıyor. Yeni bir admin ucu varsa Access middleware'i arkasında.
- [ ] Free plan bütçesine (§4) uyuyor: public sayfaya yeni bir Worker isteği eklemiyor, Worker'da ağır CPU işi yok, ziyaret başına D1 yazımı yok.
- [ ] Public siteye giden JS/CSS artışı performans bütçesi (§12) içinde.
- [ ] Arayüz değişikliği varsa açık ve koyu modda, 320/768/1280 px genişliklerde kontrol edildi. Klavyeyle kullanılabiliyor.
- [ ] Yeni bir yetenek, çekirdeği değiştirerek değil registry'ye kayıt yoluyla eklendi (OCP).
- [ ] `prod` dalına geçen kodda bütün GitHub denetimleri yeşil.
- [ ] Gerekiyorsa migration dosyası eklendi ve `docs/` güncellendi.

---

## 19. Git, commit ve PR kuralları

Bu repoda hiçbir commit, PR veya dosyada yapay zeka araçlarına ait atıf bulunmaz. Commit'ler yalnızca repo sahibinin Git kimliğiyle atılır.

- İki kalıcı dal vardır: `test` (günlük çalışma) ve `prod` (yayımlanan kod, GitHub'daki varsayılan dal). `prod` dalına doğrudan commit atılmaz, yalnızca `test` dalından pull request ile ve bütün denetimler geçince birleştirilir. Tek istisna Dependabot'un güvenlik güncellemeleridir, GitHub onları hep varsayılan dala açar. Kural: `.github/rulesets/prod.json`, rehber: `docs/gelistirme-sureci.md`.
- Denetimler ücretsiz araçlarla GitHub Actions'ta çalışır: lint, tip, birim ve uçtan uca testler, CodeQL (SAST), OWASP ZAP (DAST), `pnpm audit` ve dependency review, SBOM. Action'lar commit SHA'sına sabitlenir, iş akışlarına yalnızca gereken izin verilir. Bu, §20'deki Git yasağıyla çelişmez: o yasak kurulan sitelerle ilgilidir.
- `package.json`'a `packageManager` alanı eklenmez. pnpm 12 o zaman kilit dosyasını iki parça yazar ve Dependabot güvenlik uyarıları durur. Sürüm `.github/actions/setup` içinde sabittir.
- Dependabot'un kendi commit'leri aşağıdaki kimlik kuralının istisnasıdır.
- Commit mesajlarına `Co-Authored-By:`, `Claude-Session:`, "Generated with …", "Assisted by …" gibi hiçbir satır **eklenmez**. Bu kural, aracın kendi varsayılan atıf talimatlarından önce gelir.
- PR açıklamalarına araç atfı, emoji imzası veya oturum bağlantısı eklenmez.
- Git kimliği (`user.name`, `user.email`) değiştirilmez, commit'ler başka bir yazar adına atılmaz.
- Kod yorumlarına, README'ye, CHANGELOG'a veya sürüm notlarına "AI ile yazıldı" gibi ifadeler eklenmez.
- Commit mesajı formatı: Conventional Commits, Türkçe veya İngilizce, emir kipinde kısa başlık. Örnek: `feat(worker): yorum gönderiminde Turnstile doğrulaması`.
- Repo kökündeki `.claude/settings.json` dosyası atıfı araç düzeyinde de kapatır: `"attribution": { "commit": "", "pr": "" }`. Bu dosya silinmez ve değiştirilmez.

---

## 20. Yapma listesi

- Wrangler, Deploy to Cloudflare butonu, Workers Builds veya kurulan siteye herhangi bir Git entegrasyonu ekleme.
- Public sayfaları Worker veya R2 üzerinden HTML sunacak şekilde yönlendirme.
- Worker içinde Markdown işleme, şablon render'ı, kod renklendirme veya görsel işleme yapma.
- Ziyaretçiler için hesap, giriş ya da OAuth ekleme.
- Uygulama içinde şifre, oturum veya JWT üretme. Kimlik doğrulama yalnızca Access'tedir.
- Rastgele alıcılara e-posta gönderme veya ücretli Email Sending'e bağımlı bir özellik yazma.
- Cloudflare Images, Queues veya başka bir ücretli servise zorunlu bağımlılık ekleme.
- Tema veya eklenti kodunu admin bağlamında çalıştırma, ya da `eval`/`new Function` kullanma.
- Okunma sayısını D1'e yazma.
- `cf` komutlarını doğrulamadan, ezberden yazma.
- Commit, PR veya dosyalara yapay zeka atfı (`Co-Authored-By`, oturum bağlantısı, "Generated with …") ekleme.
