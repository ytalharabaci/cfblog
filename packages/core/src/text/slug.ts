import { foldText } from './normalize.ts';

export const MAX_SLUG_LENGTH = 96;

/** Başlıktan URL parçası üretir. Kullanılabilir karakter kalmazsa boş metin döner. */
export function slugify(input: string): string {
  const slug = foldText(input)
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= MAX_SLUG_LENGTH) return slug;

  const cut = slug.slice(0, MAX_SLUG_LENGTH);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
}

/** Taban slug doluysa `-2`, `-3`… ekleyerek boş olan ilk slug'ı bulur. */
export async function findFreeSlug(
  base: string,
  isTaken: (candidate: string) => Promise<boolean>,
  maxAttempts = 40,
): Promise<string | null> {
  for (let n = 1; n <= maxAttempts; n += 1) {
    const suffix = n === 1 ? '' : `-${n}`;
    const candidate = base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '') + suffix;
    if (!(await isTaken(candidate))) return candidate;
  }
  return null;
}
