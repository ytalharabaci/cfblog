import { CORE_VERSION, type PackageFiles } from '@cfblog/core';

const KEY = 'cfblog:updated';
const WAIT_MS = 60_000;
const PAUSE_MS = 2000;

/** Yeni panel yayılınca sayfayı yeniler; site de onunla yeniden derlenir. */
export async function reloadIntoNewPanel({ version, panel }: PackageFiles): Promise<void> {
  try {
    sessionStorage.setItem(KEY, version);
  } catch {
    // Depolama kapalıysa kullanıcı siteyi kendisi yayınlar.
  }
  const html = new TextDecoder().decode(panel.get('/admin/index.html'));
  const script = /<script[^>]+src="([^"]+)"/.exec(html)?.[1];
  const deadline = Date.now() + WAIT_MS;
  while (script !== undefined && Date.now() < deadline) {
    try {
      const response = await fetch('/admin/', { cache: 'no-store' });
      if ((await response.text()).includes(script)) break;
    } catch {
      // Bağlantı gidip gelebilir; süre dolana kadar yeniden denenir.
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  location.reload();
}

/** Panel az önce güncellendiyse bir kez `true` döner. */
export function takeUpdated(): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== CORE_VERSION) return false;
    sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
