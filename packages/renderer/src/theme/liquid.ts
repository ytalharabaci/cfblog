import type { SiteSettings } from '@cfblog/core';
import { Liquid } from 'liquidjs';
import type { Translate } from './theme-package.ts';

export interface LiquidOptions {
  readonly templates: Readonly<Record<string, string>>;
  readonly settings: SiteSettings;
  readonly t: Translate;
  /** `asset_url` süzgecinin başa eklediği yol. */
  readonly basePath: string;
}

export function createLiquid({ templates, settings, t, basePath }: LiquidOptions): Liquid {
  const liquid = new Liquid({
    templates,
    outputEscape: 'escape',
    ownPropertyOnly: true,
    strictFilters: true,
  });
  const dateFormat = new Intl.DateTimeFormat(settings.language, {
    dateStyle: 'long',
    timeZone: settings.timeZone,
  });
  liquid.registerFilter('localdate', (value: unknown) =>
    typeof value === 'string' ? dateFormat.format(new Date(value)) : '',
  );
  liquid.registerFilter('asset_url', (file: unknown) => basePath + String(file));
  liquid.registerFilter('t', (key: unknown, ...args: readonly [string, unknown][]) =>
    t(String(key), Object.fromEntries(args)),
  );
  return liquid;
}
