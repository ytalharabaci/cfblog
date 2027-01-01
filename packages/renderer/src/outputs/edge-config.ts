import type { SiteSettings } from '@cfblog/core';
import type { SiteModel } from '../site/site-model.ts';
import { THEME_INIT_SCRIPT } from '../tags/content-tags.ts';

const YEAR_CACHE = 'Cache-Control: public, max-age=31536000, immutable';

/** Cloudflare en fazla 100 kural kabul eder; kalanı diğer kurallara bırakılır. */
const MAX_CACHE_RULES = 90;

const TURNSTILE = ' https://challenges.cloudflare.com';

/** Cloudflare `_headers` dosyası. `files` sitedeki dosyaların yollarıdır. */
export async function headersFile(
  { turnstileSiteKey }: SiteSettings,
  files: Iterable<string> = [],
): Promise<string> {
  // Bot koruması kurulmamışsa üçüncü taraf scripte hiç izin verilmez.
  const turnstile = turnstileSiteKey === '' ? '' : TURNSTILE;
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${await sha256Base64(THEME_INIT_SCRIPT)}'${turnstile}`,
    "style-src 'self'",
    "img-src 'self' https: data:",
    "font-src 'self'",
    "connect-src 'self'",
    // Yalnızca video blokları; oynatıcı ancak ziyaretçi tıklayınca yüklenir.
    `frame-src https://www.youtube-nocookie.com https://player.vimeo.com${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  // Panel editörü satır içi stil kullanır; önizleme çerçevesi de bu politikayı devralır.
  const adminCsp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    // Yeni sürüm denetimi.
    "connect-src 'self' https://registry.npmjs.org",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  return `/*
  Content-Security-Policy: ${csp}
  Referrer-Policy: strict-origin-when-cross-origin
  X-Content-Type-Options: nosniff
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/admin/*
  ! Content-Security-Policy
  Content-Security-Policy: ${adminCsp}
  X-Robots-Tag: noindex
${cacheRules(files)}`;
}

/**
 * Süresiz önbelleklenen dosyalar tek tek sayılır. `/_core/*` gibi genel bir kural, yeni sürüm
 * yayılırken dönen "bulunamadı" yanıtını da ziyaretçinin tarayıcısında bir yıl saklatırdı.
 */
function cacheRules(files: Iterable<string>): string {
  const rules = new Set<string>();
  for (const file of files) {
    // Paket klasörünün adı içeriğin özetini taşır.
    const folder = /^_theme\/[^/]+\/[^/]+\//.exec(file)?.[0];
    if (folder !== undefined) rules.add(`/${folder}*`);
    else if (file.startsWith('_core/')) rules.add(`/${file}`);
  }
  // Her sayfanın kullandığı dosyalar, çok sayıda olabilen diyagramlardan önce gelir.
  const isDiagram = (rule: string) => Number(rule.endsWith('.svg'));
  return [...rules]
    .sort((a, b) => isDiagram(a) - isDiagram(b))
    .slice(0, MAX_CACHE_RULES)
    .map((rule) => `\n${rule}\n  ${YEAR_CACHE}\n`)
    .join('');
}

/** Cloudflare `_redirects` dosyası. Boşluk veya satır sonu içeren yollar dosyayı bozar. */
export function redirectsFile(model: SiteModel): string {
  return model.snapshot.redirects
    .filter(({ fromPath, toPath }) => !/\s/.test(fromPath + toPath))
    .map(({ fromPath, toPath, code }) => `${fromPath} ${toPath} ${code}\n`)
    .join('');
}

async function sha256Base64(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
