import type { Parser, TokenizerAndRendererExtension } from 'marked';
import type { BlockSyntax, BlockToken } from './syntax/index.ts';

/** Ortak yazım tanımını marked eklentisine çevirir. */
export function tokenExtension<T extends BlockToken>(
  syntax: BlockSyntax<T>,
  render: (token: T, parser: Parser) => string,
): TokenizerAndRendererExtension {
  return {
    name: syntax.name,
    level: syntax.level,
    start: (source) => syntax.start(source),
    tokenizer(source) {
      const { lexer } = this;
      return syntax.tokenize(source, {
        blockTokens(body) {
          // Liste içinde marked paragraf üretmez; blokların içi her yerde aynı işlensin.
          const { top } = lexer.state;
          lexer.state.top = true;
          try {
            return lexer.blockTokens(body);
          } finally {
            lexer.state.top = top;
          }
        },
      });
    },
    renderer(token) {
      return render(token as unknown as T, this.parser);
    },
  };
}
