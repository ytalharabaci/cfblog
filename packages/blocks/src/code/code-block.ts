import { escapeHtml, type RenderBlock } from '@cfblog/renderer';
import type { Tokens } from 'marked';
import type { BlockLabels } from '../labels.ts';
import { type CodeInfo, lineMatcher, parseCodeInfo } from '../syntax/index.ts';
import type { HighlightedLine, Highlighter } from './highlighter.ts';

type Sign = '+' | '-' | ' ';

export function codeBlock(labels: BlockLabels, highlight: Highlighter): RenderBlock {
  return {
    name: 'code',
    island: {
      name: 'code',
      labels: { copy: labels.copy, copied: labels.copied, wrap: labels.wrap },
    },
    extension(context) {
      const colored = new Map<object, readonly HighlightedLine[] | null>();
      return {
        async walkTokens(token) {
          if (token.type !== 'code') return;
          const { text, lang } = token as Tokens.Code;
          const info = parseCodeInfo(lang ?? '');
          const source = info.diff ? withoutSigns(text) : text;
          colored.set(token, await highlight(source, info.language));
        },
        renderer: {
          code(token: Tokens.Code) {
            context.use();
            return codeHtml(
              token.text,
              parseCodeInfo(token.lang ?? ''),
              colored.get(token) ?? null,
            );
          },
        },
      };
    },
  };
}

function codeHtml(
  text: string,
  info: CodeInfo,
  colored: readonly HighlightedLine[] | null,
): string {
  const isHighlighted = lineMatcher(info.highlighted);
  const lines = text.split('\n').map((line, index) => {
    const sign = info.diff ? diffSign(line) : null;
    const coloredLine = colored?.[index];
    const html = coloredLine
      ? coloredLine.map(tokenHtml).join('')
      : escapeHtml(sign === null ? line : line.slice(1));
    return lineHtml(html, sign, isHighlighted(index + 1));
  });

  const className = info.language ? ` class="language-${escapeHtml(info.language)}"` : '';
  const pre = `<pre tabindex="0"><code${className}>${lines.join('\n')}\n</code></pre>`;
  return info.title
    ? `<figure class="code" data-island="code">` +
        `<figcaption>${escapeHtml(info.title)}</figcaption>${pre}</figure>\n`
    : `<div class="code" data-island="code">${pre}</div>\n`;
}

function tokenHtml({ text, className }: HighlightedLine[number]): string {
  return className === null || text.trim() === ''
    ? escapeHtml(text)
    : `<span class="${className}">${escapeHtml(text)}</span>`;
}

/** İşaretler metin olarak kalır; değişiklik yalnızca renkle anlatılmaz. */
function lineHtml(html: string, sign: Sign | null, highlighted: boolean): string {
  const classes = [
    highlighted && 'line-highlighted',
    sign === '+' && 'line-added',
    sign === '-' && 'line-removed',
  ].filter(Boolean);
  const content = (sign ?? '') + html;
  return classes.length > 0 ? `<span class="line ${classes.join(' ')}">${content}</span>` : content;
}

function diffSign(line: string): Sign | null {
  const first = line[0];
  return first === '+' || first === '-' || first === ' ' ? first : null;
}

function withoutSigns(text: string): string {
  return text
    .split('\n')
    .map((line) => (diffSign(line) === null ? line : line.slice(1)))
    .join('\n');
}
