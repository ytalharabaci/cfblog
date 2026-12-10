import type { Token } from 'marked';
import { containerStart, readContainer, writeContainer } from './container.ts';
import type { BlockSyntax } from './types.ts';

const NAMES = ['detay'];

export interface DetailsToken {
  readonly type: 'details';
  readonly raw: string;
  readonly title: string;
  readonly plainText: string;
  readonly tokens: Token[];
}

export const detailsSyntax: BlockSyntax<DetailsToken> = {
  name: 'details',
  level: 'block',
  start: containerStart(NAMES),
  tokenize(source, lexer) {
    const container = readContainer(source, NAMES);
    if (!container) return undefined;
    const { raw, title, body } = container;
    return { type: 'details', raw, title, plainText: title, tokens: lexer.blockTokens(body) };
  },
};

export function writeDetails(title: string, body: string): string {
  return writeContainer('detay', title, body);
}
