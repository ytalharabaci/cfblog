import {
  type BlockSyntax,
  type BlockToken,
  type CalloutToken,
  calloutSyntax,
  type DetailsToken,
  detailsSyntax,
  embedHref,
  embedSyntax,
  embedThumbnail,
  type EmbedToken,
  footnoteRefSyntax,
  type FootnoteRefToken,
  footnoteSyntax,
  type FootnoteToken,
  isCalloutKind,
  parseEmbedUrl,
  tabsSyntax,
  type PluginToken,
  pluginSyntax,
  type TabsToken,
  writeCallout,
  writeDetails,
  writeEmbed,
  writeFootnote,
  writePlugin,
  writeTab,
  writeTabs,
} from '@cfblog/blocks/syntax';
import {
  type JSONContent,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type MarkdownTokenizer,
  mergeAttributes,
  Node,
} from '@tiptap/core';
import type { Token } from 'marked';

/** Yayındaki ayrıştırıcının aynısını editöre tanıtır. */
function tokenizer<T extends BlockToken>(syntax: BlockSyntax<T>): MarkdownTokenizer {
  return {
    name: syntax.name,
    level: syntax.level,
    start: (source) => syntax.start(source),
    tokenize: (source, _tokens, lexer) =>
      syntax.tokenize(source, {
        blockTokens: (body) => lexer.blockTokens(body) as Token[],
      }),
  };
}

/** HTML'de `data-*` olarak taşınan metin niteliği; kopyala-yapıştırda korunur. */
function dataAttribute(name: string, fallback = '') {
  return {
    default: fallback,
    parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`) ?? fallback,
    renderHTML: (attributes: Record<string, unknown>) => ({
      [`data-${name}`]: asText(attributes[name]),
    }),
  };
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Bu düğümlerin içi boş olamaz. */
function children(tokens: unknown, helpers: MarkdownParseHelpers): JSONContent[] {
  const content = helpers.parseChildren(tokens as MarkdownToken[]);
  return content.length > 0 ? content : [{ type: 'paragraph' }];
}

const inner = (node: JSONContent, helpers: MarkdownRendererHelpers): string =>
  helpers.renderChildren(node.content ?? [], '\n\n');

export const Callout = Node.create({
  name: calloutSyntax.name,
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ kind: dataAttribute('kind', 'not'), title: dataAttribute('title') }),
  parseHTML: () => [{ tag: 'div.block-callout' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ class: 'block-callout' }, HTMLAttributes),
    0,
  ],
  markdownTokenizer: tokenizer(calloutSyntax),
  parseMarkdown(token, helpers) {
    const { kind, title, tokens } = token as unknown as CalloutToken;
    return helpers.createNode('callout', { kind, title }, children(tokens, helpers));
  },
  renderMarkdown(node, helpers) {
    const kind: unknown = node.attrs?.['kind'];
    const title = asText(node.attrs?.['title']);
    return writeCallout(isCalloutKind(kind) ? kind : 'not', title, inner(node, helpers));
  },
});

export const Details = Node.create({
  name: detailsSyntax.name,
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ title: dataAttribute('title') }),
  parseHTML: () => [{ tag: 'div.block-details' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ class: 'block-details' }, HTMLAttributes),
    0,
  ],
  markdownTokenizer: tokenizer(detailsSyntax),
  parseMarkdown(token, helpers) {
    const { title, tokens } = token as unknown as DetailsToken;
    return helpers.createNode('details', { title }, children(tokens, helpers));
  },
  renderMarkdown: (node, helpers) =>
    writeDetails(asText(node.attrs?.['title']), inner(node, helpers)),
});

export const Tabs = Node.create({
  name: tabsSyntax.name,
  group: 'block',
  content: 'tab+',
  parseHTML: () => [{ tag: 'div.block-tabs' }],
  renderHTML: () => ['div', { class: 'block-tabs' }, 0],
  markdownTokenizer: tokenizer(tabsSyntax),
  parseMarkdown(token, helpers) {
    const { tokens } = token as unknown as TabsToken;
    const tabs = tokens.map((tab) =>
      helpers.createNode('tab', { title: tab.title }, children(tab.tokens, helpers)),
    );
    return helpers.createNode('tabs', {}, tabs);
  },
  renderMarkdown: (node, helpers) => writeTabs(inner(node, helpers)),
});

export const Tab = Node.create({
  name: 'tab',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ title: dataAttribute('title') }),
  parseHTML: () => [{ tag: 'div.block-tab' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ class: 'block-tab' }, HTMLAttributes),
    0,
  ],
  renderMarkdown: (node, helpers) => writeTab(asText(node.attrs?.['title']), inner(node, helpers)),
});

export const Embed = Node.create({
  name: embedSyntax.name,
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ url: dataAttribute('url'), title: dataAttribute('title') }),
  parseHTML: () => [{ tag: 'div.block-embed' }],
  renderHTML({ HTMLAttributes, node }) {
    const url = asText(node.attrs['url']);
    const target = parseEmbedUrl(url);
    const thumbnail = target && embedThumbnail(target);
    const label = `▶ ${asText(node.attrs['title']) || url}`;
    return [
      'div',
      mergeAttributes({ class: 'block-embed' }, HTMLAttributes),
      ...(thumbnail
        ? [['img', { src: thumbnail, alt: '', referrerpolicy: 'no-referrer' }] as const]
        : []),
      ['span', {}, label],
    ];
  },
  markdownTokenizer: tokenizer(embedSyntax),
  parseMarkdown(token, helpers) {
    const { target, title } = token as unknown as EmbedToken;
    return helpers.createNode('embed', { url: embedHref(target), title });
  },
  renderMarkdown(node) {
    const target = parseEmbedUrl(asText(node.attrs?.['url']));
    return target ? writeEmbed(target, asText(node.attrs?.['title'])) : '';
  },
});

/** Eklenti bloğu: şablonu yayınlarken işlenir, editörde yalnızca adı ve değerleri görünür. */
export const PluginBlock = Node.create({
  name: pluginSyntax.name,
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ name: dataAttribute('name'), attributes: dataAttribute('attributes') }),
  parseHTML: () => [{ tag: 'div.block-plugin' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'div',
    mergeAttributes({ class: 'block-plugin' }, HTMLAttributes),
    `⧉ ${asText(node.attrs['name'])} ${asText(node.attrs['attributes'])}`,
  ],
  markdownTokenizer: tokenizer(pluginSyntax),
  parseMarkdown(token, helpers) {
    const { name, attributes } = token as unknown as PluginToken;
    return helpers.createNode('plugin', { name, attributes });
  },
  renderMarkdown: (node) =>
    writePlugin(asText(node.attrs?.['name']), asText(node.attrs?.['attributes'])),
});

export const FootnoteRef = Node.create({
  name: footnoteRefSyntax.name,
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ id: dataAttribute('id') }),
  parseHTML: () => [{ tag: 'sup.block-footnote-ref' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'sup',
    mergeAttributes({ class: 'block-footnote-ref' }, HTMLAttributes),
    `[${asText(node.attrs['id'])}]`,
  ],
  markdownTokenizer: tokenizer(footnoteRefSyntax),
  parseMarkdown: (token, helpers) =>
    helpers.createNode('footnoteRef', { id: (token as unknown as FootnoteRefToken).id }),
  renderMarkdown: (node) => `[^${asText(node.attrs?.['id'])}]`,
});

export const Footnote = Node.create({
  name: footnoteSyntax.name,
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ id: dataAttribute('id') }),
  parseHTML: () => [{ tag: 'div.block-footnote' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ class: 'block-footnote' }, HTMLAttributes),
    0,
  ],
  markdownTokenizer: tokenizer(footnoteSyntax),
  parseMarkdown(token, helpers) {
    const { id, tokens } = token as unknown as FootnoteToken;
    return helpers.createNode('footnote', { id }, children(tokens, helpers));
  },
  renderMarkdown: (node, helpers) =>
    writeFootnote(asText(node.attrs?.['id']), inner(node, helpers)),
});

export const blockNodes = [Callout, Details, Tabs, Tab, Embed, PluginBlock, FootnoteRef, Footnote];
