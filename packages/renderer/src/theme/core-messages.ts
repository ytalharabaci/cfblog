const tr = {
  comments: 'Yorumlar',
  comments_none: 'Henüz yorum yok.',
  comments_closed: 'Yorumlar kapalı.',
  comments_noscript: 'Yorum yazmak için JavaScript gerekir.',
  comment_write: 'Yorum yaz',
  comment_name: 'Adınız',
  comment_text: 'Yorumunuz',
  comment_send: 'Gönder',
  comment_privacy:
    'Adınız ve yorumunuz onaylanınca sitede yayınlanır. IP adresiniz saklanmaz; kötüye kullanımı önlemek için yalnızca özeti tutulur.',
  comment_sending: 'Gönderiliyor…',
  comment_sent: 'Teşekkürler! Yorumunuz onaylanınca görünecek.',
  comment_failed: 'Gönderilemedi. Yeniden deneyin.',
  comment_waiting: 'Onay bekliyor',
  comment_reply: 'Yanıtla',
  comment_reply_to: '{name} adlı kişiye yanıt yazıyorsunuz.',
  comment_edit: 'Düzenle',
  comment_delete: 'Sil',
  comment_save: 'Kaydet',
  comment_cancel: 'Vazgeç',
  comment_deleted: 'Yorumunuz silindi.',
  like: 'Beğen',
  like_failed: 'Beğeni kaydedilemedi. Yeniden deneyin.',
};

const en: typeof tr = {
  comments: 'Comments',
  comments_none: 'No comments yet.',
  comments_closed: 'Comments are closed.',
  comments_noscript: 'Commenting requires JavaScript.',
  comment_write: 'Write a comment',
  comment_name: 'Your name',
  comment_text: 'Your comment',
  comment_send: 'Send',
  comment_privacy:
    'Your name and comment are published after approval. Your IP address is not stored; only a hash is kept to prevent abuse.',
  comment_sending: 'Sending…',
  comment_sent: 'Thank you! Your comment will appear after approval.',
  comment_failed: 'Could not send. Please try again.',
  comment_waiting: 'Waiting for approval',
  comment_reply: 'Reply',
  comment_reply_to: 'Replying to {name}.',
  comment_edit: 'Edit',
  comment_delete: 'Delete',
  comment_save: 'Save',
  comment_cancel: 'Cancel',
  comment_deleted: 'Your comment was deleted.',
  like: 'Like',
  like_failed: 'Could not save your like. Please try again.',
};

/** Çekirdek etiketlerinin metinleri. Tema aynı anahtarla kendi metnini verebilir. */
export const CORE_MESSAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = { tr, en };
