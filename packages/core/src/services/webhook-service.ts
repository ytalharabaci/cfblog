import { type CreatedWebhook, MAX_WEBHOOKS, type Webhook } from '../entities/webhook.ts';
import { NotFoundError, ValidationError } from '../errors/domain-error.ts';
import type { IdGenerator } from '../ports/system.ts';
import type { WebhookSender, WebhookStore } from '../ports/webhook.ts';

export interface WebhookServiceDeps {
  readonly store: WebhookStore;
  readonly sender: WebhookSender;
  readonly ids: IdGenerator;
}

export class WebhookService {
  readonly #deps: WebhookServiceDeps;

  constructor(deps: WebhookServiceDeps) {
    this.#deps = deps;
  }

  list(): Promise<readonly Webhook[]> {
    return this.#deps.store.list();
  }

  async create(url: string): Promise<CreatedWebhook> {
    const { store, ids } = this.#deps;
    if ((await store.list()).length >= MAX_WEBHOOKS) {
      throw new ValidationError(`En fazla ${MAX_WEBHOOKS} webhook eklenebilir.`);
    }
    const secret = (ids.next() + ids.next()).replaceAll('-', '');
    const webhook = { id: ids.next(), url, secret };
    await store.insert(webhook);
    return webhook;
  }

  async delete(id: string): Promise<void> {
    await this.#deps.store.delete(id);
  }

  async test(id: string): Promise<void> {
    const target = (await this.#deps.store.targets()).find((item) => item.id === id);
    if (!target) throw new NotFoundError('Webhook bulunamadı.');
    await this.#deps.sender.send(target, 'test', {});
  }
}
