import { CORE_VERSION, type SiteSettings } from '@cfblog/core';
import { z } from 'zod';
import { loadActivePackages } from '../packages/package-loader.ts';
import { applyPanelColors, panelColorsOf, panelColorsSchema } from './panel-colors.ts';

const KEY = 'cfblog:panel-colors';
const savedSchema = z.object({ source: z.string(), colors: panelColorsSchema.nullable() });

/** Son bilinen renkler; panel çizilmeden önce uygulanır ki renk yanıp sönmesin. */
export function restoreSiteColors(): void {
  applyPanelColors(read()?.colors ?? null);
}

/** Paneli etkin temanın renklerine geçirir. Tema ancak değişmişse yüklenir. */
export async function followSiteColors(settings: SiteSettings): Promise<void> {
  const { theme, packageSettings } = settings;
  const source = JSON.stringify([CORE_VERSION, theme, packageSettings[theme.name] ?? {}]);
  if (read()?.source === source) return;
  const [{ settingsCss, stylesOf }, { theme: pkg }] = await Promise.all([
    import('@cfblog/renderer'),
    loadActivePackages({ ...settings, plugins: [] }),
  ]);
  const colors = panelColorsOf(`${stylesOf(pkg.assets)}\n${settingsCss(pkg.manifest, settings)}`);
  applyPanelColors(colors);
  try {
    localStorage.setItem(KEY, JSON.stringify({ source, colors }));
  } catch {
    // Depolama kapalıysa renkler her açılışta yeniden okunur.
  }
}

function read() {
  try {
    return savedSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null')).data ?? null;
  } catch {
    return null;
  }
}
