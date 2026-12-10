export type OwnerEvent =
  | {
      readonly kind: 'comment';
      readonly postTitle: string;
      readonly authorName: string;
      readonly content: string;
    }
  | { readonly kind: 'schedule_failed'; readonly postTitle: string; readonly reason: string }
  | { readonly kind: 'published'; readonly filesChanged: number };

/** Bildirim kanalı (e-posta, webhook…). Yeni kanal kayıt defterine eklenir. */
export interface Notifier {
  readonly name: string;
  notify(event: OwnerEvent): Promise<void>;
}

/** Gönderim arka planda yapılır; başarısız olması asıl işi etkilemez. */
export interface OwnerNotifications {
  send(event: OwnerEvent): void;
}
