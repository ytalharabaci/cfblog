import type { HumanVerifier } from '@cfblog/core';
import { z } from 'zod';

const resultSchema = z.object({ success: z.boolean() });

export class TurnstileVerifier implements HumanVerifier {
  readonly #url: string;
  readonly #secret: string;

  constructor(url: string, secret: string) {
    this.#url = url;
    this.#secret = secret;
  }

  async verify(token: string): Promise<boolean> {
    try {
      const response = await fetch(this.#url, {
        method: 'POST',
        body: new URLSearchParams({ secret: this.#secret, response: token }),
      });
      return resultSchema.parse(await response.json()).success;
    } catch (error) {
      // Doğrulanamayan istek reddedilir.
      console.error(error);
      return false;
    }
  }
}
