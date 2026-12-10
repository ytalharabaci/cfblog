import { describe, expect, it } from 'vitest';
import {
  CONTRACT_TERMS,
  definePostRepositoryContract,
  InMemoryPostRepository,
} from '../src/testing/index.ts';

definePostRepositoryContract(
  'InMemory',
  {
    describe,
    it,
    equal: (actual, expected) => expect(actual).toEqual(expected),
    rejects: (promise, name) => expect(promise).rejects.toMatchObject({ name }),
  },
  async () => {
    const repo = new InMemoryPostRepository({
      knownTermIds: CONTRACT_TERMS,
    });
    return { repo, listRedirects: async () => repo.redirects };
  },
);
