import type { Web } from './web.ts';

const ATTEMPTS = 30;
const PAUSE_MS = 10_000;

interface Installation {
  readonly host: string;
  readonly mediaHost: string;
  readonly team: string;
}

/** Kurulumun güvenli olduğunu dışarıdan, giriş yapmadan denetler. Sorunları döner. */
export async function checkInstallation(
  web: Web,
  { host, mediaHost, team }: Installation,
): Promise<readonly string[]> {
  const problems: string[] = [];
  for (const path of ['/admin/', '/admin/api/deploy/base']) {
    const problem = await checkLocked(web, `https://${host}${path}`, team);
    if (problem) problems.push(problem);
  }
  const system = await tryFetch(web, `https://${mediaHost}/system/release.json`);
  if (system?.ok) problems.push(`Kurulum dosyaları dışarıdan okunabiliyor: https://${mediaHost}`);
  return problems;
}

async function checkLocked(web: Web, url: string, team: string): Promise<string | null> {
  let status: number | null = null;
  for (let i = 0; i < ATTEMPTS; i += 1) {
    const response = await tryFetch(web, url);
    if (response) {
      status = response.status;
      const location = response.headers.get('Location') ?? '';
      const isRedirect = status >= 300 && status < 400;
      if (isRedirect && URL.canParse(location) && new URL(location).host === team) return null;
    }
    await web.wait(PAUSE_MS);
  }
  return status === null
    ? `${url} henüz açılmadı. DNS birkaç dakika sürebilir. Biraz sonra tarayıcıda deneyin.`
    : `${url} Cloudflare girişine yönlenmiyor (HTTP ${status}). Access ayarını denetleyin.`;
}

async function tryFetch(web: Web, url: string): Promise<Response | null> {
  try {
    const response = await web.fetch(url, { redirect: 'manual' });
    await response.body?.cancel();
    return response;
  } catch {
    return null;
  }
}
