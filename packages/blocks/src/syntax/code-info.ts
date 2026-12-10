export interface CodeInfo {
  readonly language: string;
  readonly title: string;
  /** Diyagramın alt metni. */
  readonly alt: string;
  /** Satır başındaki `+` ve `-` işaretleri değişikliği gösterir. */
  readonly diff: boolean;
  /** Vurgulanan satırlar: `2,4-6` */
  readonly highlighted: string;
}

/** Kod bloğunun açılış satırı: `ts title="x.ts" diff {2,4-6}` */
export function parseCodeInfo(info: string): CodeInfo {
  const language = /^[\w+#-]+(?=\s|\{|$)/.exec(info)?.[0] ?? '';
  let rest = info.slice(language.length);
  const take = (pattern: RegExp): string => {
    const match = pattern.exec(rest);
    if (!match) return '';
    rest = rest.replace(match[0], ' ');
    return match[1] ?? '';
  };
  return {
    language: language.toLowerCase(),
    title: take(/\stitle="([^"]*)"/).trim(),
    alt: take(/\salt="([^"]*)"/).trim(),
    highlighted: take(/\{([\d,\s-]+)\}/).replace(/\s/g, ''),
    diff: /(?:^|\s)diff(?:\s|$)/.test(rest),
  };
}

export function writeCodeInfo(info: CodeInfo): string {
  const quoted = (name: string, value: string) => {
    const safe = value.replace(/["`\s]+/g, ' ').trim();
    return safe && `${name}="${safe}"`;
  };
  const details = [
    quoted('title', info.title),
    quoted('alt', info.alt),
    info.diff && 'diff',
    info.highlighted && `{${info.highlighted}}`,
  ].filter(Boolean);
  // Dil yazılmazsa sonraki alan dil sanılırdı.
  const language = info.language || (details.length > 0 ? 'text' : '');
  return [language, ...details].join(' ');
}

/** `2,4-6` → satır numarasının (1'den başlar) vurgulanıp vurgulanmadığını söyler. */
export function lineMatcher(ranges: string): (line: number) => boolean {
  const parsed = ranges
    .split(',')
    .map((range) => /^(\d+)(?:-(\d+))?$/.exec(range.trim()))
    .filter((match) => match !== null)
    .map((match) => [Number(match[1]), Number(match[2] ?? match[1])] as const);
  return (line) => parsed.some(([from, to]) => line >= from && line <= to);
}
