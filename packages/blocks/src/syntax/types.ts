import type { Token } from 'marked';

/**
 * Bir bloğun Markdown yazımı. Yayın (marked) ve editör (Tiptap) aynı tanımı kullanır;
 * böylece ikisi farklı ayrıştıramaz.
 */
export interface BlockSyntax<T extends BlockToken> {
  readonly name: T['type'];
  readonly level: 'block' | 'inline';
  /** Bloğun başlayabileceği yer; bulunamazsa -1. */
  start(source: string): number;
  tokenize(source: string, lexer: BlockLexer): T | undefined;
}

export interface BlockToken {
  readonly type: string;
  readonly raw: string;
}

export interface BlockLexer {
  blockTokens(source: string): Token[];
}
