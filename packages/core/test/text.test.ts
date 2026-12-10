import { describe, expect, it } from 'vitest';
import {
  findFreeSlug,
  foldText,
  MAX_SLUG_LENGTH,
  normalizeForSearch,
  slugify,
} from '../src/index.ts';

describe('slugify', () => {
  it.each([
    ['Işıklı Şehir', 'isikli-sehir'],
    ['İSTANBUL’un Çağı', 'istanbulun-cagi'],
    ['ğüşıöç ĞÜŞİÖÇ', 'gusioc-gusioc'],
    ['  --C++ & Rust!  ', 'c-rust'],
    ['Crème brûlée', 'creme-brulee'],
    ['日本', ''],
  ])('%s → %s', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('uzun başlığı kelime sınırından keser', () => {
    const slug = slugify('kelime '.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    expect(slug).toMatch(/kelime$/);
  });
});

describe('findFreeSlug', () => {
  it('ilk boş eki bulur', async () => {
    const taken = new Set(['a', 'a-2']);
    expect(await findFreeSlug('a', async (s) => taken.has(s))).toBe('a-3');
  });

  it('deneme hakkı bitince null döner', async () => {
    expect(await findFreeSlug('a', async () => true, 3)).toBeNull();
  });
});

describe('arama normalizasyonu', () => {
  it('ı/i ve İ/I harflerini eşler', () => {
    expect(new Set(['IŞIK', 'ışık', 'İŞİK', 'isik'].map(foldText))).toEqual(new Set(['isik']));
  });

  it('noktalama işaretlerini atar', () => {
    expect(normalizeForSearch('Türkçe, "arama"!')).toBe('turkce arama');
  });
});
