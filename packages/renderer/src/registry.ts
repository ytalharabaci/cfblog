/** Ada göre kayıt tutar. Yeni yetenekler çekirdeği değiştirmeden buraya eklenir. */
export class Registry<T extends { readonly name: string }> {
  readonly #items = new Map<string, T>();

  constructor(items: Iterable<T> = []) {
    for (const item of items) this.register(item);
  }

  register(item: T): this {
    if (this.#items.has(item.name)) throw new Error(`"${item.name}" zaten kayıtlı.`);
    this.#items.set(item.name, item);
    return this;
  }

  get(name: string): T | undefined {
    return this.#items.get(name);
  }

  all(): readonly T[] {
    return [...this.#items.values()];
  }
}
