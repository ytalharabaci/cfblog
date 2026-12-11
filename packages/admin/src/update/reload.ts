import { CORE_VERSION, fileUrlPath, type PackageFiles } from '@cfblog/core';
import { isModuleError, missingFile } from './module-error.ts';

const KEY = 'cfblog:updated';
const RETRY_KEY = 'cfblog:update-retries';
const WAIT_MS = 90_000;
const PAUSE_MS = 2000;
const MAX_RETRIES = 5;

/** Yeni panel yayılınca sayfayı yeniler; site de onunla yeniden derlenir. */
export async function reloadIntoNewPanel({ version, panel }: PackageFiles): Promise<void> {
  try {
    sessionStorage.setItem(KEY, version);
    sessionStorage.removeItem(RETRY_KEY);
  } catch {
    // Depolama kapalıysa kullanıcı siteyi kendisi yayınlar.
  }
  const html = new TextDecoder().decode(panel.get('/admin/index.html'));
  await waitForPanel(
    html,
    [...panel.keys()].filter((path) => !path.endsWith('.html')),
  );
  location.reload();
}

/**
 * Yeni sürüm Cloudflare'in bütün sunucularına aynı anda ulaşmaz: sayfa gelmişken dosyalarından
 * biri henüz bulunamayabilir. Bu yüzden hepsi görülene kadar beklenir.
 */
async function waitForPanel(html: string, files: readonly string[]): Promise<void> {
  const script = /<script[^>]+src="([^"]+)"/.exec(html)?.[1];
  const deadline = Date.now() + WAIT_MS;
  let isCurrent = script === undefined;
  let missing = files;
  while (Date.now() < deadline) {
    isCurrent ||= await hasScript(script);
    if (isCurrent) missing = await notServed(missing);
    if (isCurrent && missing.length === 0) return;
    await pause(PAUSE_MS);
  }
}

async function hasScript(script = ''): Promise<boolean> {
  try {
    const response = await fetch('/admin/', { cache: 'no-store' });
    return (await response.text()).includes(script);
  } catch {
    // Bağlantı gidip gelebilir; süre dolana kadar yeniden denenir.
    return false;
  }
}

/** Yanıtlar saklanmaz, yoksa "bulunamadı" yanıtı tarayıcıda kalırdı. */
async function notServed(paths: readonly string[]): Promise<readonly string[]> {
  const missing = await Promise.all(
    paths.map(async (path) => {
      try {
        const init = { method: 'HEAD', cache: 'no-store' } as const;
        return (await fetch(fileUrlPath(path), init)).ok ? [] : [path];
      } catch {
        return [path];
      }
    }),
  );
  return missing.flat();
}

/**
 * Panel az önce güncellendiyse siteyi yeniden derletir. Panelin bir parçası hâlâ yayılmadıysa
 * sayfa yenilenir, çünkü tarayıcı indiremediği parçayı aynı sayfada bir daha istemez.
 */
export async function resumeUpdate(
  loadModules: () => Promise<unknown>,
  rebuild: () => void,
): Promise<void> {
  if (!isUpdated()) return;
  try {
    await loadModules();
  } catch (error) {
    if (isModuleError(error) && countRetry()) {
      await pause(PAUSE_MS);
      const file = missingFile(error);
      // Tarayıcının sakladığı "bulunamadı" yanıtının yerine geçer.
      if (file !== null) await fetch(file, { cache: 'reload' }).catch(() => null);
      location.reload();
      return;
    }
  }
  finishUpdate();
  rebuild();
}

function isUpdated(): boolean {
  try {
    return sessionStorage.getItem(KEY) === CORE_VERSION;
  } catch {
    return false;
  }
}

/** Deneme hakkı kaldıysa bir tanesini kullanır. */
function countRetry(): boolean {
  const used = Number(sessionStorage.getItem(RETRY_KEY));
  if (used >= MAX_RETRIES) return false;
  sessionStorage.setItem(RETRY_KEY, String(used + 1));
  return true;
}

function finishUpdate(): void {
  sessionStorage.removeItem(KEY);
  sessionStorage.removeItem(RETRY_KEY);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
