import { CONTRACT_TERMS, definePostRepositoryContract } from '@cfblog/core/testing';
import { describe, expect, it } from 'vitest';
import { D1PostRepository } from '../src/adapters/d1-post-repository.ts';
import { db, resetDatabase } from './helpers.ts';

definePostRepositoryContract(
  'D1',
  {
    describe,
    it,
    equal: (actual, expected) => expect(actual).toEqual(expected),
    rejects: (promise, name) => expect(promise).rejects.toMatchObject({ name }),
  },
  async () => {
    await resetDatabase();
    for (const id of CONTRACT_TERMS) {
      await db
        .prepare("INSERT INTO terms (id, taxonomy, slug, name) VALUES (?, 'tag', ?, ?)")
        .bind(id, id, id)
        .run();
    }
    return {
      repo: new D1PostRepository(db),
      listRedirects: async () => {
        const { results } = await db
          .prepare('SELECT from_path AS fromPath, to_path AS toPath, code FROM redirects')
          .all<{ fromPath: string; toPath: string; code: 301 | 302 }>();
        return results;
      },
    };
  },
);
