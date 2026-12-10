import { postPath, termPath } from '@cfblog/core';
import type { NavigationGroup } from './page-view.ts';
import type { SiteModel } from './site-model.ts';

/** Yazılar kategorilerine göre, eskiden yeniye. Kategorisizler başta, adsız bir grupta durur. */
export function buildNavigation(model: SiteModel): readonly NavigationGroup[] {
  const categories = model.terms
    .filter(({ taxonomy }) => taxonomy === 'category')
    .sort((a, b) => a.name.localeCompare(b.name));
  const grouped = Map.groupBy(
    model.posts.toReversed(),
    (post) => categories.find(({ id }) => post.termIds.includes(id))?.id ?? '',
  );
  const links = (id: string) =>
    (grouped.get(id) ?? []).map((post) => ({ title: post.title, url: postPath(post) }));
  return [
    { name: '', url: '', links: links('') },
    ...categories.map((term) => ({
      name: term.name,
      url: termPath(term),
      links: links(term.id),
    })),
  ].filter((group) => group.links.length > 0);
}
