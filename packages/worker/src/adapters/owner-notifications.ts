import type { Notifier, OwnerEvent, OwnerNotifications, Registry } from '@cfblog/core';

/** Olayı kayıtlı tüm kanallara arka planda gönderir. */
export class BackgroundNotifications implements OwnerNotifications {
  readonly #notifiers: Registry<Notifier>;
  readonly #defer: (task: Promise<unknown>) => void;

  constructor(notifiers: Registry<Notifier>, defer: (task: Promise<unknown>) => void) {
    this.#notifiers = notifiers;
    this.#defer = defer;
  }

  send(event: OwnerEvent): void {
    for (const notifier of this.#notifiers.all()) {
      this.#defer(
        notifier.notify(event).catch((error: unknown) => {
          console.error(`Bildirim gönderilemedi (${notifier.name})`, error);
        }),
      );
    }
  }
}
