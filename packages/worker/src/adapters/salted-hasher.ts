import type { VisitorHasher } from '@cfblog/core';

export class SaltedHasher implements VisitorHasher {
  readonly #salt: string;

  constructor(salt: string) {
    this.#salt = salt;
  }

  async hash(...parts: readonly string[]): Promise<string> {
    // JSON, parçaların birbirine karışmasını önler.
    const input = new TextEncoder().encode(JSON.stringify([this.#salt, ...parts]));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
}
