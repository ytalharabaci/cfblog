import type { Term } from '../entities/term.ts';

export interface TermReader {
  getById(id: string): Promise<Term | null>;
  /** Ada göre sıralı. */
  list(): Promise<readonly Term[]>;
}

export interface TermWriter {
  /**
   * Yoksa ekler, varsa günceller.
   * @throws ConflictError (taxonomy, slug) başka bir terimdeyse
   */
  save(term: Term): Promise<void>;
  delete(id: string): Promise<void>;
}
