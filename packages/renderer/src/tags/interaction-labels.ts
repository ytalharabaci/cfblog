import type { Island } from '../markdown/types.ts';
import type { Translate } from '../theme/theme-package.ts';

type Labels = Island['labels'];

const COMMENT_KEYS = [
  'comment_sending',
  'comment_sent',
  'comment_failed',
  'comment_waiting',
  'comment_reply',
  'comment_reply_to',
  'comment_edit',
  'comment_delete',
  'comment_save',
  'comment_cancel',
  'comment_deleted',
  'comment_text',
];

export function commentLabels(t: Translate): Labels {
  return Object.fromEntries(COMMENT_KEYS.map((key) => [key.replace('comment_', ''), t(key)]));
}

export function shareLabels(t: Translate): Labels {
  return { copy: t('share_copy'), copied: t('share_copied'), native: t('share_native') };
}

export function likeLabels(t: Translate): Labels {
  return { failed: t('like_failed') };
}
