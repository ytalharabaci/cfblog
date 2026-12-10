import type { PackageManifest } from '@cfblog/core';
import { writeAttributes } from '@cfblog/blocks/syntax';
import { container } from '../container.ts';
import type { InsertableBlock } from '../editor/blocks/block-tools.ts';
import { chain } from '../editor/tool.ts';

/** Açık eklentilerin editöre eklenebilen blokları. */
export async function loadPluginBlocks(): Promise<readonly InsertableBlock[]> {
  const { plugins } = await container.api.settings();
  if (plugins.length === 0) return [];
  const stored = await container.api.packages();
  return stored
    .map(({ manifest }) => manifest)
    .filter(({ name, version }) =>
      plugins.some((ref) => ref.name === name && ref.version === version),
    )
    .flatMap(({ blocks }) =>
      Object.entries(blocks).map(([name, block]) => insertable(name, block)),
    );
}

function insertable(
  name: string,
  { label, fields }: PackageManifest['blocks'][string],
): InsertableBlock {
  const insert =
    (values: Readonly<Record<string, string>>) => (editor: Parameters<typeof chain>[0]) =>
      void chain(editor)
        .insertContent({ type: 'plugin', attrs: { name, attributes: writeAttributes(values) } })
        .run();
  const names = Object.keys(fields);
  if (names.length === 0) return { label, insert: insert({}) };
  return {
    label,
    insert: () => undefined,
    settings: {
      label,
      isActive: () => false,
      fields: Object.entries(fields).map(([key, field]) => ({
        name: key,
        label: field.label,
        ...(field.hint && { hint: field.hint }),
      })),
      read: () => Object.fromEntries(names.map((key) => [key, ''])),
      write: (editor, values) => insert(values)(editor),
    },
  };
}
