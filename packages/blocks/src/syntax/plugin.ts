import { lineStart, oneLine } from './container.ts';
import type { BlockSyntax } from './types.ts';

/** Bir eklentinin bloğu: `::galeri{ad="değer"}` */
export interface PluginToken {
  readonly type: 'plugin';
  readonly raw: string;
  readonly name: string;
  readonly attributes: string;
  readonly plainText: string;
}

export const pluginSyntax: BlockSyntax<PluginToken> = {
  name: 'plugin',
  level: 'block',
  start: lineStart('::[a-z][a-z0-9-]*\\{'),
  tokenize(source) {
    const match = /^::([a-z][a-z0-9-]*)\{([^\n]*)\}[ \t]*(?:\n|$)/.exec(source);
    const name = match?.[1];
    if (!match || name === undefined || name === 'youtube' || name === 'embed') return undefined;
    return { type: 'plugin', raw: match[0], name, attributes: match[2] ?? '', plainText: '' };
  },
};

export function writePlugin(name: string, attributes: string): string {
  return `::${name}{${oneLine(attributes)}}`;
}

export function writeAttributes(values: Readonly<Record<string, string>>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => `${key}="${oneLine(value).replaceAll('"', "'")}"`)
    .join(' ');
}
