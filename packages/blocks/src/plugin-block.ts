import type { PluginSet, RenderBlock } from '@cfblog/renderer';
import { parseAttributes, type PluginToken, pluginSyntax } from './syntax/index.ts';
import { tokenExtension } from './token-extension.ts';

export type PluginBlocks = Pick<PluginSet, 'hasBlock' | 'renderBlock'>;

/** Eklenti şablonlarıyla çizilen bloklar. Kapalı bir eklentinin bloğu düz metin olarak kalır. */
export function pluginBlock(plugins: PluginBlocks): RenderBlock {
  const syntax: typeof pluginSyntax = {
    ...pluginSyntax,
    tokenize(source, lexer) {
      const token = pluginSyntax.tokenize(source, lexer);
      return token && plugins.hasBlock(token.name) ? token : undefined;
    },
  };
  return {
    name: 'plugin',
    extension: () => ({
      extensions: [
        tokenExtension<PluginToken>(syntax, ({ name, attributes }) =>
          plugins.renderBlock(name, parseAttributes(attributes)),
        ),
      ],
    }),
  };
}
