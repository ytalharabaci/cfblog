export interface Container {
  readonly raw: string;
  readonly name: string;
  readonly title: string;
  readonly body: string;
}

/** `:::ad Başlık` ile `:::` arasındaki bölüm. Kapanmamışsa blok sayılmaz. */
export function readContainer(source: string, names: readonly string[]): Container | undefined {
  const opening = /^:::(\p{L}+)(?:[ \t]+([^\n]*))?\n/u.exec(source);
  const name = opening?.[1];
  if (!opening || name === undefined || !names.includes(name)) return undefined;

  let depth = 1;
  let offset = opening[0].length;
  const insideFence = createFenceTracker();
  while (offset < source.length) {
    const newline = source.indexOf('\n', offset);
    const lineEnd = newline === -1 ? source.length : newline;
    const next = newline === -1 ? source.length : newline + 1;
    const line = source.slice(offset, lineEnd);
    if (!insideFence(line)) depth += depthChange(line);
    if (depth === 0) {
      return {
        raw: source.slice(0, next),
        name,
        title: (opening[2] ?? '').trim(),
        body: source.slice(opening[0].length, offset),
      };
    }
    offset = next;
  }
  return undefined;
}

export function depthChange(line: string): -1 | 0 | 1 {
  if (/^:::\p{L}/u.test(line)) return 1;
  return /^:::[ \t]*$/.test(line) ? -1 : 0;
}

export function containerStart(names: readonly string[]): (source: string) => number {
  return lineStart(`:::(?:${names.join('|')})(?![\\p{L}\\p{N}])`);
}

/**
 * Kalıbın satır başında geçtiği ilk yer. marked metni ilk karakteri atılmış olarak verir;
 * baştaki eşleşme bu yüzden satır başı sayılmaz (ör. `\:::` kaçışı).
 */
export function lineStart(pattern: string): (source: string) => number {
  const atLineStart = new RegExp(`\\n(?=${pattern})`, 'u');
  return (source) => {
    const index = source.search(atLineStart);
    return index === -1 ? -1 : index + 1;
  };
}

/** Satırları sırayla alır; kod bloğunun içindeki işaretler blok sayılmasın. */
export function createFenceTracker(): (line: string) => boolean {
  let fence: string | null = null;
  return (line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    const run = marker?.[1];
    const rest = marker?.[2] ?? '';
    if (fence !== null) {
      if (run?.startsWith(fence) && rest.trim() === '') fence = null;
      return true;
    }
    // Açılış satırında ters tırnak varsa bu bir kod bloğu değil, satır içi koddur.
    if (run === undefined || (run.startsWith('`') && rest.includes('`'))) return false;
    fence = run;
    return true;
  };
}

export function writeContainer(name: string, title: string, body: string): string {
  return `:::${title ? `${name} ${oneLine(title)}` : name}\n\n${body.trim()}\n\n:::`;
}

export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
