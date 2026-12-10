/**
 * Metni karşılaştırma için sadeleştirir: küçük harf, aksansız, noktalı/noktasız i eşlenmiş.
 * `toLocaleLowerCase('tr')` kullanılmaz, çünkü "I" harfini "ı" yapar.
 */
export function foldText(input: string): string {
  return input
    .replace(/[İIı]/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o');
}

export function normalizeForSearch(input: string): string {
  return foldText(input)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
