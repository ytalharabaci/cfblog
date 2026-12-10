import { type CommentParagraph, parseCommentText, type PublicComment } from '@cfblog/core';
import { escapeHtml } from '../html.ts';
import type { PageContext } from '../site/page-view.ts';
import type { TemplateTag } from './template-tag.ts';

/** Düğme gizli başlar; sunucu beğeninin açık olduğunu söyleyince island gösterir. */
export const likeButtonTag: TemplateTag = {
  name: 'like_button',
  render({ view, settings, t }) {
    if (!view.interactions?.likes) return '';
    return (
      `<div class="like" data-island="like" data-post="${escapeHtml(view.interactions.post_id)}"` +
      ` data-site-key="${escapeHtml(settings.turnstileSiteKey)}">` +
      `<button type="button" class="like-button" aria-pressed="false" hidden>` +
      `<span aria-hidden="true">♥</span> ${escapeHtml(t('like'))} <span class="like-count"></span>` +
      `</button><div class="like-check"></div><p class="like-status" role="status"></p></div>`
    );
  },
};

export const commentsTag: TemplateTag = {
  name: 'comments',
  render(context) {
    const { view, settings, t } = context;
    const { interactions } = view;
    if (!interactions) return '';
    const { comments: isOpen, threads, post_id: postId } = interactions;
    if (!isOpen && threads.length === 0) return '';

    const items = threads.map(({ comment, replies }) => {
      const nested = replies.map((reply) => `<li>${article(reply, context)}</li>`).join('');
      const list = nested && `<ol class="comment-replies">${nested}</ol>`;
      return `<li>${article(comment, context)}${list}</li>`;
    });
    const empty = threads.length > 0 ? ' hidden' : '';
    return (
      `<section class="comments" id="comments" aria-labelledby="comments-title"` +
      ` data-island="comments" data-post="${escapeHtml(postId)}"` +
      ` data-site-key="${escapeHtml(settings.turnstileSiteKey)}"` +
      ` data-time-zone="${escapeHtml(settings.timeZone)}">` +
      `<h2 id="comments-title">${escapeHtml(t('comments'))}</h2>` +
      `<p class="comments-empty"${empty}>${escapeHtml(t('comments_none'))}</p>` +
      `<ol class="comment-list">${items.join('')}</ol>` +
      `<p class="comments-closed"${isOpen ? ' hidden' : ''}>${escapeHtml(t('comments_closed'))}</p>` +
      (isOpen ? form(context) : '') +
      `</section>`
    );
  },
};

function article(comment: PublicComment, { t, settings }: PageContext): string {
  const date = new Intl.DateTimeFormat(settings.language, {
    dateStyle: 'long',
    timeZone: settings.timeZone,
  }).format(new Date(comment.createdAt));
  const reply =
    comment.parentId === null
      ? `<button type="button" class="comment-reply" hidden>${escapeHtml(t('comment_reply'))}</button>`
      : '';
  return (
    `<article class="comment" id="comment-${escapeHtml(comment.id)}">` +
    `<header><strong class="comment-author">${escapeHtml(comment.authorName)}</strong> ` +
    `<time datetime="${comment.createdAt}">${escapeHtml(date)}</time></header>` +
    `<div class="comment-text">${parseCommentText(comment.content).map(paragraph).join('')}</div>` +
    `${reply}</article>`
  );
}

function paragraph(segments: CommentParagraph): string {
  const html = segments.map(({ text, url }) =>
    url === undefined
      ? escapeHtml(text)
      : `<a href="${escapeHtml(url)}" rel="nofollow ugc noopener">${escapeHtml(text)}</a>`,
  );
  return `<p>${html.join('')}</p>`;
}

function form({ t, settings }: PageContext): string {
  const text = (key: string) => escapeHtml(t(key));
  const privacy = settings.privacyUrl
    ? ` <a href="${escapeHtml(settings.privacyUrl)}">${text('privacy_policy')}</a>`
    : '';
  return (
    `<noscript><p>${text('comments_noscript')}</p></noscript>` +
    `<form class="comment-form" hidden><h3>${text('comment_write')}</h3>` +
    `<p class="comment-target" hidden></p>` +
    `<p><label for="comment-name">${text('comment_name')}</label>` +
    `<input id="comment-name" name="name" autocomplete="name" maxlength="60" required></p>` +
    `<p><label for="comment-text">${text('comment_text')}</label>` +
    `<textarea id="comment-text" name="text" rows="5" maxlength="3000" required` +
    ` aria-describedby="comment-privacy"></textarea></p>` +
    `<p class="comment-privacy" id="comment-privacy">${text('comment_privacy')}${privacy}</p>` +
    `<div class="comment-check"></div>` +
    `<button type="submit">${text('comment_send')}</button>` +
    `<p class="comment-status" role="status"></p></form>`
  );
}
