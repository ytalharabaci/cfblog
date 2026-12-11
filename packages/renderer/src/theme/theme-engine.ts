import type { SiteSettings } from '@cfblog/core';
import {
  type Context,
  type Emitter,
  type Liquid,
  type TagToken,
  Tag,
  type TopLevelToken,
} from 'liquidjs';
import type { Registry } from '../registry.ts';
import type { TemplateTag } from '../tags/template-tag.ts';
import type { CoreUrls } from '../site/core-file.ts';
import type { NavigationGroup, PageContext, PageView, SiteImages } from '../site/page-view.ts';
import { createLiquid } from './liquid.ts';
import type { PluginSet } from './plugin-set.ts';
import type { MountedPackage, Translate } from './theme-package.ts';

export interface ThemeEngine {
  render(view: PageView): Promise<string>;
}

export interface ThemeEngineOptions {
  readonly theme: MountedPackage;
  readonly settings: SiteSettings;
  /** Temanın ayarları; şablonda `settings.*`. */
  readonly themeSettings: Readonly<Record<string, unknown>>;
  readonly navigation: readonly NavigationGroup[];
  readonly images: SiteImages;
  readonly tags: Registry<TemplateTag>;
  readonly plugins: PluginSet | null;
  readonly core: CoreUrls | null;
  readonly t: Translate;
}

const PAGE_CONTEXT = '__cfblog';

export function createThemeEngine(options: ThemeEngineOptions): ThemeEngine {
  const { theme, settings, themeSettings, navigation, images, tags, plugins, core, t } = options;
  const { templates } = theme.pkg;
  const liquid = createLiquid({ templates, settings, t, basePath: theme.basePath });
  for (const tag of tags.all()) liquid.registerTag(tag.name, toLiquidTag(tag));

  return {
    async render(view) {
      const slot = (name: string) => plugins?.slot(name, view) ?? '';
      const pageContext: PageContext = { view, settings, images, t, core, slot };
      const { template, ...data } = view;
      const scope = { ...data, navigation, site: settings, settings: themeSettings };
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
