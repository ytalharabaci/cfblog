import type { Token } from 'marked';
import { containerStart, readContainer, writeContainer } from './container.ts';
import type { BlockSyntax } from './types.ts';

export const CALLOUT_KINDS = ['not', 'ipucu', 'uyari', 'tehlike'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

export interface CalloutToken {
  readonly type: 'callout';
  readonly raw: string;
  readonly kind: CalloutKind;
  readonly title: string;
  readonly plainText: string;
  readonly tokens: Token[];
}

export const calloutSyntax: BlockSyntax<CalloutToken> = {
  name: 'callout',
  level: 'block',
  start: containerStart(CALLOUT_KINDS),
  tokenize(source, lexer) {
    const container = readContainer(source, CALLOUT_KINDS);
    if (!container || !isCalloutKind(container.name)) return undefined;
    const { raw, name, title, body } = container;
    return {
      type: 'callout',
      raw,
      kind: name,
      title,
      plainText: title,
      tokens: lexer.blockTokens(body),
    };
  },
};

export function isCalloutKind(value: unknown): value is CalloutKind {
  return CALLOUT_KINDS.some((kind) => kind === value);
}

export function writeCallout(kind: CalloutKind, title: string, body: string): string {
  return writeContainer(kind, title, body);
}
