import { COMMENT_EDIT_WINDOW_MS } from './limits.ts';

/** Ziyaretçinin bu tarayıcıdan gönderdiği, hâlâ düzeltebileceği yorum. */
export interface OwnComment {
  readonly id: string;
  readonly editKey: string;
  readonly postId: string;
  readonly authorName: string;
  readonly content: string;
  readonly sentAt: number;
}

const KEY = 'cfblog:comments';
// Depolama kapalıysa kayıtlar yalnızca bu sayfada durur.
let memory: readonly OwnComment[] = [];

export function ownComments(postId: string): readonly OwnComment[] {
  return read().filter((comment) => comment.postId === postId);
}

export function saveOwnComment(comment: OwnComment): void {
  write([...read().filter(({ id }) => id !== comment.id), comment]);
}

export function forgetOwnComment(id: string): void {
  write(read().filter((comment) => comment.id !== id));
}

function read(): readonly OwnComment[] {
  let list = memory;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(stored)) list = stored as OwnComment[];
  } catch {
    // Depolama kapalı veya bozuk.
  }
  return list.filter(({ sentAt }) => Date.now() - sentAt < COMMENT_EDIT_WINDOW_MS);
}

function write(list: readonly OwnComment[]): void {
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Depolama kapalı.
  }
}
