import type { Token } from 'marked';
import { lineStart } from './container.ts';
import type { BlockSyntax } from './types.ts';

export interface FootnoteRefToken {
  readonly type: 'footnoteRef';
  readonly raw: string;
  readonly id: string;
}

export interface FootnoteToken {
  readonly type: 'footnote';
  readonly raw: string;
  readonly id: string;
  readonly tokens: Token[];
}

const ID = '[\\p{L}\\p{N}_-]{1,64}';
const REFERENCE = new RegExp(`^\\[\\^(${ID})\\](?!:)`, 'u');
const DEFINITION = new RegExp(`^\\[\\^(${ID})\\]:[ \\t]*`, 'u');

export function isFootnoteId(value: string): boolean {
  return new RegExp(`^${ID}$`, 'u').test(value);
}

export const footnoteRefSyntax: BlockSyntax<FootnoteRefToken> = {
  name: 'footnoteRef',
  level: 'inline',
  start: (source) => source.indexOf('[^'),
  tokenize(source) {
    const match = REFERENCE.exec(source);
    const id = match?.[1];
    return match && id !== undefined ? { type: 'footnoteRef', raw: match[0], id } : undefined;
  },
};

export const footnoteSyntax: BlockSyntax<FootnoteToken> = {
  name: 'footnote',
  level: 'block',
  start: lineStart(`\\[\\^${ID}\\]:`),
  tokenize(source, lexer) {
    const match = DEFINITION.exec(source);
    const id = match?.[1];
    if (!match || id === undefined) return undefined;

    // İlk satır, ardından girintili satırlar; araya giren boş satırlar da dahildir.
    const lines = source.split('\n');
    let count = 1;
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      if (/^(?: {2,}|\t)\S/.test(line)) count = i + 1;
      else if (line.trim() !== '') break;
    }
    const taken = lines.slice(0, count);
    const body = [
      (taken[0] ?? '').slice(match[0].length),
      ...taken.slice(1).map((line) => line.replace(/^(?: {1,4}|\t)/, '')),
    ].join('\n');
    return {
      type: 'footnote',
      raw: taken.join('\n') + (count < lines.length ? '\n' : ''),
      id,
      tokens: lexer.blockTokens(body),
    };
  },
};

export function writeFootnote(id: string, body: string): string {
  const [first = '', ...rest] = body.trim().split('\n');
  return [`[^${id}]: ${first}`, ...rest.map((line) => (line ? `    ${line}` : ''))].join('\n');
}
