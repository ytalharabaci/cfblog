// İlk iki dal kod bloklarını ve satır içi kodu yakalar; içlerindeki görsel yazımı yalnızca metindir.
const PATTERN =
  /^ *(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?^ *\1[`~]* *$|[\s\S]*$)|(?<!`)(`+)(?!`)(?:(?!\n\s*\n)[\s\S])*?(?<!`)\2(?!`)|!\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>\n]+>|(?:[^()\s]|\([^()\s]*\))+)(\s+(?:"[^"]*"|'[^']*'))?\s*\)/gm;

export interface MarkdownImage {
  readonly href: string;
  readonly alt: string;
}

/** Yazıdaki görseller, kod örnekleri hariç. */
export function markdownImages(markdown: string): readonly MarkdownImage[] {
  const images: MarkdownImage[] = [];
  replaceImages(markdown, (image) => {
    images.push(image);
    return null;
  });
  return images;
}

/** `replace` yeni adresi döner; `null` ise görsel olduğu gibi kalır. */
export function replaceImages(
  markdown: string,
  replace: (image: MarkdownImage) => string | null,
): string {
  return markdown.replace(
    PATTERN,
    (
      whole: string,
      _fence: string | undefined,
      _code: string | undefined,
      alt: string | undefined,
      target: string | undefined,
      title: string | undefined,
    ) => {
      if (alt === undefined || target === undefined) return whole;
      const href = target.replace(/^<|>$/g, '');
      const next = replace({ href, alt });
      return next === null ? whole : `![${alt}](${next}${title ?? ''})`;
    },
  );
}
