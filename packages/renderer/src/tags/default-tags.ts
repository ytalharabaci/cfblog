import { Registry } from '../registry.ts';
import { menuTag, readingTimeTag, themeInitTag, tocTag, widgetsTag } from './content-tags.ts';
import { commentsTag, likeButtonTag } from './interaction-tags.ts';
import { islandsTag, searchBoxTag } from './island-tags.ts';
import { authorBoxTag, readingProgressTag } from './reader-tags.ts';
import { socialLinksTag } from './social-links.ts';
import { seriesTag } from './series-tag.ts';
import { seoTag } from './seo.ts';
import { shareTag } from './share-tag.ts';
import type { TemplateTag } from './template-tag.ts';

export function createDefaultTags(): Registry<TemplateTag> {
  return new Registry([
    seoTag,
    themeInitTag,
    menuTag,
    tocTag,
    readingTimeTag,
    widgetsTag,
    islandsTag,
    searchBoxTag,
    commentsTag,
    likeButtonTag,
    shareTag,
    readingProgressTag,
    authorBoxTag,
    seriesTag,
    socialLinksTag,
  ]);
}
