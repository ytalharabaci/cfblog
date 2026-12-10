import type { SiteSettings } from '@cfblog/core';
import {
  type Context,
  type Emitter,
  Liquid,
  type TagToken,
  Tag,
  type TopLevelToken,
} from 'liquidjs';
import type { Registry } from '../registry.ts';
import type { TemplateTag } from '../tags/template-tag.ts';
import type { CoreUrls } from '../site/core-file.ts';
import type { PageContext, PageView } from '../site/page-view.ts';
import { createTranslator, themeBasePath, type ThemePackage } from './theme-package.ts';

export interface ThemeEngine {
  render(view: PageView): Promise<string>;
}

const PAGE_CONTEXT = '__cfblog';

export function createThemeEngine(
  theme: ThemePackage,
  settings: SiteSettings,
  tags: Registry<TemplateTag>,
  core: CoreUrls | null,
): ThemeEngine {
  const t = createTranslator(theme, settings.language);
  const liquid = new Liquid({
    templates: theme.templates,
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
  liquid.registerFilter('asset_url', (file: unknown) => themeBasePath(theme) + String(file));
  liquid.registerFilter('t', (key: unknown, ...args: readonly [string, unknown][]) =>
    t(String(key), Object.fromEntries(args)),
  );
  for (const tag of tags.all()) liquid.registerTag(tag.name, toLiquidTag(tag));

  return {
    async render(view) {
      const pageContext: PageContext = { view, settings, t, core };
      const { template, ...data } = view;
      const scope = { ...data, site: settings };
      const html: unknown = await liquid.renderFile(template, scope, {
        globals: { [PAGE_CONTEXT]: pageContext },
      });
      return String(html);
    },
  };
}

function toLiquidTag(definition: TemplateTag) {
  return class extends Tag {
    readonly #argument: string;

    constructor(token: TagToken, remaining: TopLevelToken[], liquid: Liquid) {
      super(token, remaining, liquid);
      this.#argument = token.args.trim().replace(/^(["'])(.*)\1$/, '$2');
    }

    override render(context: Context, emitter: Emitter): void {
      const globals = context.globals as Record<string, unknown>;
      emitter.write(definition.render(globals[PAGE_CONTEXT] as PageContext, this.#argument));
    }
  };
}
