import { commentLabels, likeLabels, shareLabels } from '../tags/interaction-labels.ts';
import type { Island } from '../markdown/types.ts';
import { paginatedPath, postPath, seriesPath, type Term, termPath } from '@cfblog/core';
import type { Translate } from '../theme/theme-package.ts';
import type { PageView } from './page-view.ts';
import type { SiteModel } from './site-model.ts';
import type { Series } from './series.ts';
import type { PublishedPost } from './snapshot.ts';

export interface PlannedPage {
  /** Başında `/` olmayan dosya yolu. */
  readonly file: string;
  view(): PageView;
}

/** `/blog/x/` → `blog/x/index.html` */
export function pathToFile(path: string): string {
  return path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1);
}

export function planPages(model: SiteModel, t: Translate): readonly PlannedPage[] {
  return [
    ...planHome(model),
    ...model.all.map((post) => planPost(model, post, t)),
    ...model.terms.flatMap((term) => planTerm(model, term)),
    ...model.series.flatMap((series) => planSeries(model, series)),
    planSearch(t),
    {
      file: '404.html',
      view: () => ({
        template: '404',
        path: '/404.html',
        page_title: t('not_found_title'),
        description: '',
        noindex: true,
      }),
    },
  ];
}

function planSearch(t: Translate): PlannedPage {
  return {
    file: 'search/index.html',
    view: () => ({
      template: 'search',
      path: '/search/',
      page_title: t('search'),
      description: '',
      noindex: true,
    }),
  };
}

function planPost(model: SiteModel, post: PublishedPost, t: Translate): PlannedPage {
  const path = postPath(post);
  const interactions = model.interactions(post);
  const islands: Island[] = [];
  if (post.type === 'post') {
    islands.push({ name: 'reading', labels: {} }, { name: 'share', labels: shareLabels(t) });
  }
  if (interactions.likes) islands.push({ name: 'like', labels: likeLabels(t) });
  if (interactions.comments || interactions.threads.length > 0) {
    islands.push({ name: 'comments', labels: commentLabels(t) });
  }
  return {
    file: pathToFile(path),
    view: () => ({
      template: post.type,
      path,
      page_title: post.title,
      description: model.excerpt(post),
      noindex: false,
      post: model.postView(post),
      block_styles: model.rendered(post).usesBlocks,
      islands: [...model.rendered(post).islands, ...islands],
      interactions,
      visit: { post_id: post.id, since: interactions.newest },
    }),
  };
}

function planHome(model: SiteModel): readonly PlannedPage[] {
  const { title, description } = model.snapshot.settings;
  const { homePosts } = model;
  return planList(model, '/', homePosts, (path) => ({
    template: 'index',
    path,
    page_title: title,
    description,
    noindex: false,
    categories: model.categoryViews(null),
  }));
}

function planTerm(model: SiteModel, term: Term): readonly PlannedPage[] {
  return planList(model, termPath(term), model.postsIn(term), (path) => ({
    template: 'archive',
    path,
    page_title: term.name,
    description: term.description,
    noindex: false,
    categories: model.categoryViews(term),
    term: { name: term.name, description: term.description, taxonomy: term.taxonomy },
  }));
}

function planSeries(model: SiteModel, { name, slug, posts }: Series): readonly PlannedPage[] {
  return planList(model, seriesPath(slug), posts, (path) => ({
    template: 'archive',
    path,
    page_title: name,
    description: '',
    noindex: false,
    categories: model.categoryViews(null),
    term: { name, description: '', taxonomy: 'series' },
  }));
}

function planList(
  model: SiteModel,
  basePath: string,
  posts: readonly PublishedPost[],
  baseView: (path: string) => PageView,
): readonly PlannedPage[] {
  const perPage = model.snapshot.settings.postsPerPage;
  const total = Math.max(1, Math.ceil(posts.length / perPage));

  return Array.from({ length: total }, (_, index) => {
    const current = index + 1;
    const path = paginatedPath(basePath, current);
    return {
      file: pathToFile(path),
      view: () => ({
        ...baseView(path),
        posts: posts
          .slice(index * perPage, current * perPage)
          .map((post) => (basePath === '/' ? model.homeCard(post) : model.card(post))),
        pagination: {
          current,
          total,
          previous_url: current > 1 ? paginatedPath(basePath, current - 1) : null,
          next_url: current < total ? paginatedPath(basePath, current + 1) : null,
        },
      }),
    };
  });
}
