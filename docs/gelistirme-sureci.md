# Geliştirme süreci

## Dallar

| Dal    | Ne için                                                                           |
| ------ | --------------------------------------------------------------------------------- |
| `test` | Günlük çalışma. Commit'ler buraya gönderilir.                                     |
| `prod` | Yayımlanan kod, varsayılan dal. Doğrudan commit atılamaz, geçmişi değiştirilemez. |

Bir değişikliği `prod` dalına almak için GitHub'da `test` → `prod` pull request'i açılır. Aşağıdaki
denetimlerin hepsi geçince **Merge pull request** düğmesi açılır. npm paketi `prod` dalından
yayımlanır.

Her sürümde `packages/cli/release-notes.json` dosyasının başına, blog sahibinin anlayacağı dille neyin
değiştiği yazılır. Panel bunları güncelleme kutusunda gösterir, eksikse `pnpm release` durur.

## Denetimler

Her commit'te ve pull request'te GitHub Actions çalışır. Herkese açık depolarda hepsi ücretsizdir.

| Denetim             | Araç                          | Ne arar                                                                      |
| ------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| Kalite              | tsc, ESLint, Prettier, Vitest | Tip ve yazım hataları, bozulan davranış                                      |
| Uçtan uca           | Playwright, axe               | Panel ve site gerçek tarayıcıda çalışıyor mu                                 |
| CodeQL (SAST)       | GitHub CodeQL                 | Kaynak kodda ve iş akışlarında güvenlik açığı                                |
| Bağımlılıklar, SBOM | pnpm audit, dependency review | Açığı bilinen paketler. Paket listesi dosya olarak saklanır.                 |
| DAST                | OWASP ZAP                     | Çalışan siteye saldırı istekleri: XSS, SQL enjeksiyonu…                      |
| Kaynak dal test mi  |                               | `prod` pull request'i yalnızca `test` dalından veya Dependabot'tan gelebilir |

Güvenlik denetimleri kod değişmese de her pazartesi çalışır. Raporlar Actions'taki çalışmanın
**Artifacts** bölümündedir, CodeQL bulguları **Security** sekmesindedir.

Dependabot her pazartesi paket güncellemelerini `test` dalına pull request olarak açar. Yeni
sürümler yedi gün bekletilir. Güvenlik güncellemeleri beklemez ve doğrudan `prod` dalına açılır, çünkü
GitHub onları hep varsayılan dala gönderir. Birleştirdikten sonra `prod` dalını `test` dalına da alın:
`git pull origin prod`.

Aynı denetimler bilgisayarda: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`, `pnpm audit`,
`pnpm dast`. Sonuncusu Docker ister. Docker Desktop'ta **Settings → Resources → Network → Enable
host networking** açık olmalıdır.

## GitHub'da bir kez yapılacak ayarlar

1. `test` dalından `prod` dalına ilk pull request'i açıp birleştirin. Denetimler böylece GitHub'a
   tanıtılmış olur.
2. **Settings → Rules → Rulesets → New ruleset → Import a ruleset:** `.github/rulesets/prod.json`
   dosyasını seçin ve kaydedin.
3. **Settings → Advanced Security:** Dependabot alerts, Dependabot security updates, Secret
   Protection, Push protection ve Private vulnerability reporting'i açın. CodeQL'in "Default setup"
   seçeneğini açmayın, depodaki iş akışıyla çakışır.
