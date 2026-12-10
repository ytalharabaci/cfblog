import type { Token } from 'marked';
import {
  containerStart,
  createFenceTracker,
  depthChange,
  oneLine,
  readContainer,
} from './container.ts';
import type { BlockSyntax } from './types.ts';

const NAMES = ['tabs'];

export interface TabToken {
  readonly type: 'tab';
  readonly raw: string;
  readonly title: string;
  readonly plainText: string;
  readonly tokens: Token[];
}

export interface TabsToken {
  readonly type: 'tabs';
  readonly raw: string;
  readonly tokens: TabToken[];
}

export const tabsSyntax: BlockSyntax<TabsToken> = {
  name: 'tabs',
  level: 'block',
  start: containerStart(NAMES),
  tokenize(source, lexer) {
    const container = readContainer(source, NAMES);
    const tabs = container && splitTabs(container.body);
    if (!container || !tabs) return undefined;
    return {
      type: 'tabs',
      raw: container.raw,
      tokens: tabs.map(({ title, body }) => ({
        type: 'tab',
        raw: body,
        title,
        plainText: title,
        tokens: lexer.blockTokens(body),
      })),
    };
  },
};

/** İlk `@tab` satırından önce metin varsa sekme sayılmaz; metin sessizce kaybolmasın. */
function splitTabs(source: string): readonly { title: string; body: string }[] | undefined {
  const tabs: { title: string; lines: string[] }[] = [];
  const insideFence = createFenceTracker();
  let depth = 0;
  for (const line of source.split('\n')) {
    const isCode = insideFence(line);
    const title = !isCode && depth === 0 ? /^@tab[ \t]+(\S.*)$/.exec(line)?.[1] : undefined;
    if (title !== undefined) {
      tabs.push({ title: title.trim(), lines: [] });
      continue;
    }
    if (!isCode) depth += depthChange(line);

    const current = tabs.at(-1);
    if (current) current.lines.push(line);
    else if (line.trim()) return undefined;
  }
  if (tabs.length === 0) return undefined;
  return tabs.map(({ title, lines }) => ({ title, body: lines.join('\n') }));
}

export function writeTabs(tabs: string): string {
  return `:::tabs\n\n${tabs.trim()}\n\n:::`;
}

export function writeTab(title: string, body: string): string {
  return `@tab ${oneLine(title) || 'Sekme'}\n\n${body.trim()}`.trim();
}
