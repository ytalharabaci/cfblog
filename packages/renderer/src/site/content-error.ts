/** Yazının içeriği yayınlanmaya uygun değil; mesajı blog sahibine gösterilir. */
export class ContentError extends Error {
  override readonly name = 'ContentError';
}
