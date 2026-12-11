import type { Term } from '../entities/term.ts';

export interface TermReader {
  getById(id: string): Promise<Term | null>;
  /** Sahibinin verdiği sırayla, sıra verilmemişse ada göre. */
  list(): Promise<readonly Term[]>;
}

export interface TermWriter {
  /**
   * Yoksa ekler, varsa günceller.
   * @throws ConflictError (taxonomy, slug) başka bir terimdeyse
   */
  save(term: Term): Promise<void>;
  /** Terimler bu sırayla listelenir. */
  reorder(ids: readonly string[]): Promise<void>;
  delete(id: string): Promise<void>;
}
