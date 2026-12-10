import type { Notifier, OwnerEvent } from '@cfblog/core';

export interface Mailer {
  send(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

const SUBJECT_MAX = 150;

/** Yalnızca blog sahibinin doğrulanmış adresine gönderir. */
export class EmailNotifier implements Notifier {
  readonly name = 'email';
  readonly #mailer: Mailer;
  readonly #from: string;
  readonly #to: string;

  constructor(mailer: Mailer, from: string, to: string) {
    this.#mailer = mailer;
    this.#from = from;
    this.#to = to;
  }

  async notify(event: OwnerEvent): Promise<void> {
    const message = compose(event);
    if (!message) return;
    const { subject, text } = message;
    await this.#mailer.send({
      from: this.#from,
      to: this.#to,
      // Satır sonu, başlığa başka e-posta alanları eklenmesine yol açabilir.
      subject: subject.replace(/\s+/g, ' ').slice(0, SUBJECT_MAX),
      text,
    });
  }
}

/** `null`: bu olay için e-posta gönderilmez. */
function compose(event: OwnerEvent): { subject: string; text: string } | null {
  switch (event.kind) {
    case 'comment':
      return {
        subject: `Yeni yorum: ${event.postTitle}`,
        text:
          `${event.authorName} yazdı:\n\n${event.content}\n\n` +
          'Onaylamak için paneldeki Yorumlar sayfasını açın.',
      };
    case 'schedule_failed':
      return {
        subject: `Zamanlanmış yazı yayınlanamadı: ${event.postTitle}`,
        text: `${event.reason}\n\nYazı beklemede. Sitenin kalanı etkilenmedi.`,
      };
    case 'published':
      return null;
  }
}
