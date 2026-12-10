import type { CreatedWebhook, Webhook } from '../entities/webhook.ts';

export interface WebhookStore {
  list(): Promise<readonly Webhook[]>;
  /** İmza anahtarlarıyla birlikte; yalnızca gönderim için. */
  targets(): Promise<readonly CreatedWebhook[]>;
  insert(webhook: CreatedWebhook): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface WebhookSender {
  /** Karşı taraf 2xx dönmezse hata verir. */
  send(target: CreatedWebhook, event: string, data: object): Promise<void>;
}
