import type { Token, Tokens } from 'marked';

const WORDS_PER_MINUTE = 200;

export function tokensToPlainText(tokens: readonly Token[]): string {
  return collect(tokens).replace(/\s+/g, ' ').trim();
}

function collect(tokens: readonly Token[]): string {
  return tokens.map(tokenText).join('');
}

function tokenText(token: Token): string {
  switch (token.type) {
    case 'html':
    case 'space':
    case 'hr':
      return ' ';
    case 'br':
      return ' ';
    case 'image':
      return ` ${token.text} `;
    case 'list':
      return `${(token as Tokens.List).items.map((item) => collect(item.tokens)).join(' ')} `;
    case 'table': {
      const table = token as Tokens.Table;
      const cells = [...table.header, ...table.rows.flat()];
      return `${cells.map((cell) => collect(cell.tokens)).join(' ')} `;
    }
  }
  // Blokların kendi metni: kutu başlığı, diyagramın alt metni…
  const own = 'plainText' in token ? ` ${String(token.plainText)} ` : '';
  if ('tokens' in token && Array.isArray(token.tokens)) {
    const isBlock = ['paragraph', 'heading', 'blockquote'].includes(token.type);
    return own + collect(token.tokens) + (isBlock ? ' ' : '');
  }
  if (own) return own;
  if ('text' in token && typeof token.text === 'string') {
    return token.type === 'code' ? `${token.text} ` : token.text;
  }
  return '';
}

export function readingMinutes(plainText: string): number {
  const words = plainText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
