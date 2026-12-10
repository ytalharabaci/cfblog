import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { CliError } from './account.ts';

/** Kullanıcıyla konuşma. */
export interface Prompter {
  say(text: string): void;
  ask(question: string, fallback?: string): Promise<string>;
  /** Yazılan ekranda görünmez. */
  askSecret(question: string): Promise<string>;
  confirm(question: string): Promise<boolean>;
}

export class TerminalPrompter implements Prompter {
  say(text: string): void {
    console.log(text);
  }

  async ask(question: string, fallback = ''): Promise<string> {
    const hint = fallback === '' ? '' : ` [${fallback}]`;
    return (await this.#read(`${question}${hint}: `)).trim() || fallback;
  }

  async askSecret(question: string): Promise<string> {
    return (await this.#read(`${question} (yazdığınız görünmez): `, { hidden: true })).trim();
  }

  async confirm(question: string): Promise<boolean> {
    return /^(?:e|evet|y|yes)$/i.test((await this.#read(`${question} (e/h): `)).trim());
  }

  async #read(question: string, { hidden = false } = {}): Promise<string> {
    if (!process.stdin.isTTY) throw new CliError('Bu komut bir terminal penceresinde çalışır.');
    process.stdout.write(question);
    const output = new Writable({
      write(chunk: Buffer, _encoding, done) {
        if (!hidden) process.stdout.write(chunk);
        done();
      },
    });
    const reader = createInterface({ input: process.stdin, output, terminal: true });
    try {
      return await new Promise<string>((resolve, reject) => {
        reader.once('SIGINT', () => reject(new CliError('Vazgeçildi.')));
        reader.once('close', () => reject(new CliError('Vazgeçildi.')));
        // Satır yeniden çizilirken soru silinmesin.
        if (!hidden) reader.setPrompt(question);
        reader.once('line', resolve);
      });
    } finally {
      reader.close();
      if (hidden) process.stdout.write('\n');
    }
  }
}
