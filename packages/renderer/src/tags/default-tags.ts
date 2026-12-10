import { Registry } from '../registry.ts';
import { menuTag, readingTimeTag, themeInitTag, tocTag } from './content-tags.ts';
import { commentsTag, likeButtonTag } from './interaction-tags.ts';
import { islandsTag, searchBoxTag } from './island-tags.ts';
import { seoTag } from './seo.ts';
import type { TemplateTag } from './template-tag.ts';

export function createDefaultTags(): Registry<TemplateTag> {
  return new Registry([
    seoTag,
    themeInitTag,
    menuTag,
    tocTag,
    readingTimeTag,
    islandsTag,
    searchBoxTag,
    commentsTag,
    likeButtonTag,
  ]);
}
