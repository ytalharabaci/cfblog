import { Registry, type RenderBlock } from '@cfblog/renderer';
import { codeBlock } from './code/code-block.ts';
import type { Highlighter } from './code/highlighter.ts';
import { calloutBlock, detailsBlock, tabsBlock } from './container-blocks.ts';
import { embedBlock } from './embed-block.ts';
import { footnoteBlock } from './footnote-block.ts';
import { blockLabels } from './labels.ts';
import { type DiagramRenderer, mermaidBlock } from './mermaid-block.ts';
import { pluginBlock, type PluginBlocks } from './plugin-block.ts';

export type { Highlighter } from './code/highlighter.ts';
export type { Diagram, DiagramRenderer } from './mermaid-block.ts';

export interface BlockDeps {
  readonly language: string;
  readonly highlight: Highlighter;
  /** Tarayıcı gerektirir; verilmezse diyagramlar kaynak kodu olarak gösterilir. */
  readonly drawDiagram?: DiagramRenderer;
  readonly plugins?: PluginBlocks;
}

export function createBlocks({ language, highlight, drawDiagram, plugins }: BlockDeps) {
  const labels = blockLabels(language);
  return new Registry<RenderBlock>([
    calloutBlock(labels),
    detailsBlock(labels),
    tabsBlock,
    embedBlock(labels),
    footnoteBlock(labels),
    codeBlock(labels, highlight),
    // Koddan sonra: aynı öğeyi önce diyagram dener.
    ...(drawDiagram ? [mermaidBlock(labels, drawDiagram)] : []),
    ...(plugins ? [pluginBlock(plugins)] : []),
  ]);
}
