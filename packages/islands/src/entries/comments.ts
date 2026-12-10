import { parseCommentText } from '@cfblog/core/comment-text';
import type { PublicComment } from '@cfblog/core';
import { send } from '../api.ts';
import { createButton, type Labels, type Mount } from '../island.ts';
import { COMMENT_MAX } from '../limits.ts';
import { forgetOwnComment, type OwnComment, ownComments, saveOwnComment } from '../own-comments.ts';
import { humanToken, loadTurnstile } from '../turnstile.ts';
import { visitResponse } from '../visit.ts';

export const mount: Mount = (section, labels) => {
  const list = section.querySelector<HTMLElement>('.comment-list');
  const form = section.querySelector<HTMLFormElement>('.comment-form');
  if (!list) return;

  const hideEmpty = () => {
    const empty = section.querySelector<HTMLElement>('.comments-empty');
    if (empty) empty.hidden = list.childElementCount > 0;
  };

  void visitResponse().then((visit) => {
    const timeZone = section.dataset['timeZone'];
    const fresh = (visit?.newComments ?? []).toSorted(
      // Önce yorumlar, sonra yanıtları: yanıt, üstündeki yorumu sayfada bulabilsin.
      (a, b) =>
        Number(a.parentId !== null) - Number(b.parentId !== null) ||
        a.createdAt.localeCompare(b.createdAt),
    );
    for (const comment of fresh) addComment(list, comment, timeZone, labels);
    hideEmpty();

    const isOpen = visit?.commentsEnabled === true;
    const closed = section.querySelector<HTMLElement>('.comments-closed');
    if (closed && visit) closed.hidden = isOpen;
    if (form && isOpen) setUpForm(section, form, list, labels);
    for (const own of ownComments(section.dataset['post'] ?? '')) {
      if (!document.getElementById(`comment-${own.id}`)) showOwn(list, own, labels, hideEmpty);
    }
    hideEmpty();
  });
};

function addComment(
  list: HTMLElement,
  comment: PublicComment,
  timeZone: string | undefined,
  labels: Labels,
): void {
  if (document.getElementById(`comment-${comment.id}`)) return;
  const date = document.createElement('time');
  date.dateTime = comment.createdAt;
  date.textContent = new Intl.DateTimeFormat(document.documentElement.lang, {
    dateStyle: 'long',
    timeZone,
  }).format(new Date(comment.createdAt));
  const article = commentArticle(comment, date);
  const item = document.createElement('li');
  item.append(article);

  if (comment.parentId === null) {
    const reply = createButton(labels['reply'] ?? '', () => undefined);
    reply.className = 'comment-reply';
    reply.hidden = true;
    article.append(reply);
    list.append(item);
    return;
  }
  const parent = document.getElementById(`comment-${comment.parentId}`)?.closest('li');
  if (!parent) return;
  let replies = parent.querySelector('.comment-replies');
  if (!replies) {
    replies = document.createElement('ol');
    replies.className = 'comment-replies';
    parent.append(replies);
  }
  replies.append(item);
}

function commentArticle(
  { id, authorName, content }: Pick<PublicComment, 'id' | 'authorName' | 'content'>,
  note: HTMLElement,
): HTMLElement {
  const article = document.createElement('article');
  article.className = 'comment';
  article.id = `comment-${id}`;
  const header = document.createElement('header');
  const author = document.createElement('strong');
  author.className = 'comment-author';
  author.textContent = authorName;
  header.append(author, ' ', note);
  const text = document.createElement('div');
  text.className = 'comment-text';
  fillText(text, content);
  article.append(header, text);
  return article;
}

/** Yorum asla HTML olarak yorumlanmaz. */
function fillText(element: HTMLElement, content: string): void {
  element.replaceChildren(
    ...parseCommentText(content).map((segments) => {
      const paragraph = document.createElement('p');
      for (const { text, url } of segments) {
        if (url === undefined) {
          paragraph.append(text);
          continue;
        }
        const link = document.createElement('a');
        link.href = url;
        link.rel = 'nofollow ugc noopener';
        link.textContent = text;
        paragraph.append(link);
      }
      return paragraph;
    }),
  );
}

function setUpForm(
  section: HTMLElement,
  form: HTMLFormElement,
  list: HTMLElement,
  labels: Labels,
): void {
  const { post: postId = '', siteKey = '' } = section.dataset;
  const name = form.querySelector('input');
  const text = form.querySelector('textarea');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const check = form.querySelector<HTMLElement>('.comment-check');
  const status = form.querySelector<HTMLElement>('.comment-status');
  const target = form.querySelector<HTMLElement>('.comment-target');
  if (!name || !text || !submit || !check || !status || !target) return;

  let parentId: string | null = null;
  const replyTo = (id: string | null, authorName = '') => {
    parentId = id;
    target.hidden = id === null;
    target.replaceChildren(
      (labels['reply_to'] ?? '').replace('{name}', () => authorName),
      ' ',
      createButton(labels['cancel'] ?? '', () => {
        replyTo(null);
        text.focus();
      }),
    );
  };

  for (const button of list.querySelectorAll<HTMLButtonElement>('.comment-reply')) {
    button.hidden = false;
  }
  list.addEventListener('click', ({ target: clicked }) => {
    const button = (clicked as HTMLElement).closest('.comment-reply');
    const article = button?.closest('.comment');
    if (!article) return;
    replyTo(
      article.id.slice('comment-'.length),
      article.querySelector('.comment-author')?.textContent ?? '',
    );
    (name.value ? text : name).focus();
  });

  form.hidden = false;
  form.addEventListener('focusin', () => void loadTurnstile().catch(() => undefined), {
    once: true,
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = labels['sending'] ?? '';
    sendComment()
      .then((own) => {
        saveOwnComment(own);
        showOwn(list, own, labels, () => undefined);
        section.querySelector('.comments-empty')?.setAttribute('hidden', '');
        text.value = '';
        replyTo(null);
        status.textContent = labels['sent'] ?? '';
      })
      .catch(() => {
        status.textContent = labels['failed'] ?? '';
      })
      .finally(() => {
        submit.disabled = false;
      });
  });

  async function sendComment(): Promise<OwnComment> {
    const authorName = name?.value.trim() ?? '';
    const content = text?.value.trim() ?? '';
    const turnstileToken = await humanToken(check as HTMLElement, siteKey);
    const body = { postId, parentId, authorName, content, turnstileToken };
    const response = await send('POST', '/comments', body);
    const { id, editKey } = (await response.json()) as { id: string; editKey: string };
    return { id, editKey, postId, authorName, content, sentAt: Date.now() };
  }
}

/** Ziyaretçinin onay bekleyen yorumu; yalnızca kendisi görür. */
function showOwn(list: HTMLElement, own: OwnComment, labels: Labels, onRemove: () => void): void {
  let current = own;
  const note = document.createElement('em');
  note.textContent = labels['waiting'] ?? '';
  const article = commentArticle(own, note);
  const text = article.querySelector<HTMLElement>('.comment-text');
  const item = document.createElement('li');
  const actions = document.createElement('div');
  actions.className = 'comment-actions';
  const status = document.createElement('p');
  status.className = 'comment-status';
  status.setAttribute('role', 'status');
  const fail = () => {
    status.textContent = labels['failed'] ?? '';
  };

  const showActions = () =>
    actions.replaceChildren(
      createButton(labels['edit'] ?? '', startEditing),
      createButton(labels['delete'] ?? '', (button) => {
        button.disabled = true;
        send('DELETE', `/comments/${own.id}`, undefined, own.editKey)
          .then(() => {
            forgetOwnComment(own.id);
            const removed = document.createElement('p');
            removed.setAttribute('role', 'status');
            removed.textContent = labels['deleted'] ?? '';
            list.after(removed);
            item.remove();
            onRemove();
          })
          .catch(() => {
            button.disabled = false;
            fail();
          });
      }),
    );

  const startEditing = () => {
    if (!text) return;
    const input = document.createElement('textarea');
    input.value = current.content;
    input.maxLength = COMMENT_MAX;
    input.rows = 5;
    input.setAttribute('aria-label', labels['text'] ?? '');
    const finish = (content: string) => {
      fillText(text, content);
      showActions();
    };
    text.replaceChildren(input);
    input.focus();
    actions.replaceChildren(
      createButton(labels['save'] ?? '', () => {
        const content = input.value.trim();
        if (!content) return;
        send('PATCH', `/comments/${own.id}`, { content }, own.editKey)
          .then(() => {
            current = { ...current, content };
            saveOwnComment(current);
            status.textContent = '';
            finish(content);
          })
          .catch(fail);
      }),
      createButton(labels['cancel'] ?? '', () => finish(current.content)),
    );
  };

  showActions();
  article.append(actions, status);
  article.classList.add('comment-own');
  item.append(article);
  list.append(item);
}
