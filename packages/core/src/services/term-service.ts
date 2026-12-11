import type { CreateTermInput, Term, UpdateTermInput } from '../entities/term.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors/domain-error.ts';
import type { IdGenerator } from '../ports/system.ts';
import type { TermReader, TermWriter } from '../ports/term.ts';
import { slugify } from '../text/slug.ts';

export interface TermServiceDeps {
  readonly reader: TermReader;
  readonly writer: TermWriter;
  readonly ids: IdGenerator;
}

export class TermService {
  readonly #deps: TermServiceDeps;

  constructor(deps: TermServiceDeps) {
    this.#deps = deps;
  }

  list(): Promise<readonly Term[]> {
    return this.#deps.reader.list();
  }

  async create(input: CreateTermInput): Promise<Term> {
    return this.#save({
      id: this.#deps.ids.next(),
      taxonomy: input.taxonomy,
      slug: input.slug ?? slugify(input.name),
      name: input.name,
      parentId: input.parentId ?? null,
      description: input.description ?? '',
    });
  }

  async update(id: string, input: UpdateTermInput): Promise<Term> {
    const current = await this.#get(id);
    return this.#save({
      ...current,
      name: input.name ?? current.name,
      slug: input.slug ?? current.slug,
      description: input.description ?? current.description,
      parentId: input.parentId === undefined ? current.parentId : input.parentId,
    });
  }

  async reorder(ids: readonly string[]): Promise<void> {
    await this.#deps.writer.reorder(ids);
  }

  async delete(id: string): Promise<void> {
    await this.#get(id);
    await this.#deps.writer.delete(id);
  }

  async #get(id: string): Promise<Term> {
    const term = await this.#deps.reader.getById(id);
    if (!term) throw new NotFoundError('Kategori veya etiket bulunamadı.');
    return term;
  }

  async #save(term: Term): Promise<Term> {
    if (!term.slug) throw new ValidationError('Bu addan adres üretilemedi. Adresi elle girin.');
    const all = await this.#deps.reader.list();
    if (all.some((t) => t.id !== term.id && t.taxonomy === term.taxonomy && t.slug === term.slug)) {
      throw new ConflictError('Bu adres başka bir kategoride veya etikette kullanılıyor.');
    }
    this.#assertParent(term, all);
    await this.#deps.writer.save(term);
    return term;
  }

  #assertParent(term: Term, all: readonly Term[]): void {
    const visited = new Set([term.id]);
    for (let parentId = term.parentId; parentId !== null;) {
      const parent = all.find((t) => t.id === parentId);
      if (term.taxonomy !== 'category' || parent?.taxonomy !== 'category') {
        throw new ValidationError('Üst kategori geçersiz.');
      }
      if (visited.has(parent.id)) throw new ValidationError('Kategori kendi altına taşınamaz.');
      visited.add(parent.id);
      parentId = parent.parentId;
    }
  }
}
