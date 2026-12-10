import {
  type Clock,
  type CreatedWebhook,
  type Notifier,
  type OwnerEvent,
  UpstreamError,
  type WebhookSender,
  type WebhookStore,
} from '@cfblog/core';

const TIMEOUT_MS = 5000;

/** Gövdeyi imzalayarak gönderir; imza `<zaman>.<gövde>` metninin HMAC-SHA256 özetidir. */
export class HttpWebhookSender implements WebhookSender {
  readonly #clock: Clock;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  async send({ url, secret }: CreatedWebhook, event: string, data: object): Promise<void> {
    const sentAt = this.#clock.now().toISOString();
    const body = JSON.stringify({ event, sentAt, data });
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        body,
        // Yönlendirme izlenmez: imzalı veri başka bir adrese gitmesin.
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'cfblog-webhook',
          'X-Cfblog-Timestamp': sentAt,
          'X-Cfblog-Signature': `sha256=${await hmac(secret, `${sentAt}.${body}`)}`,
        },
      });
    } catch (error) {
      throw new UpstreamError('Webhook adresine ulaşılamadı.', { cause: error });
    }
    await response.body?.cancel();
    if (!response.ok) throw new UpstreamError(`Webhook adresi HTTP ${response.status} döndü.`);
  }
}

/** Olayı kayıtlı webhook'ların hepsine iletir; biri başarısız olsa da diğerlerine gider. */
export class WebhookNotifier implements Notifier {
  readonly name = 'webhook';
  readonly #store: WebhookStore;
  readonly #sender: WebhookSender;

  constructor(store: WebhookStore, sender: WebhookSender) {
    this.#store = store;
    this.#sender = sender;
  }

  async notify({ kind, ...data }: OwnerEvent): Promise<void> {
    const targets = await this.#store.targets();
    const results = await Promise.allSettled(
      targets.map((target) => this.#sender.send(target, kind, data)),
    );
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length > 0) {
      throw new AggregateError(failures.map(({ reason }) => reason as unknown));
    }
  }
}

async function hmac(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), algorithm, false, [
    'sign',
  ]);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
