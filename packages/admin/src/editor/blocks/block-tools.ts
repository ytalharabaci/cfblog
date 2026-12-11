import { CALLOUT_KINDS, parseCodeInfo, parseEmbedUrl, writeCodeInfo } from '@cfblog/blocks/syntax';
import type { Editor, JSONContent } from '@tiptap/core';
import { findParentNode } from '@tiptap/core';
import type { FormField, FormValues } from '../../ui/form-dialog.tsx';
import { attribute, chain, type Tool } from '../tool.ts';

/** İmlecin bulunduğu bloğun ayarlarını değiştiren pencere. */
export interface BlockSettings {
  readonly label: string;
  readonly isActive: (editor: Editor) => boolean;
  readonly fields: readonly FormField[];
  readonly read: (editor: Editor) => FormValues;
  readonly write: (editor: Editor, values: FormValues) => void;
}

export interface InsertableBlock {
  readonly label: string;
  readonly insert: (editor: Editor) => void;
  /** Eklendikten sonra açılacak ayar penceresi. */
  readonly settings?: BlockSettings;
}

const KIND_LABELS = { not: 'Not', ipucu: 'İpucu', uyari: 'Uyarı', tehlike: 'Tehlike' };

const TITLE: FormField = { name: 'title', label: 'Başlık' };

/** Ayarları doğrudan düğümün nitelikleri olan bloklar. */
function attributeSettings(
  type: string,
  label: string,
  fields: readonly FormField[],
): BlockSettings {
  return {
    label,
    isActive: (editor) => editor.isActive(type),
    fields,
    read: (editor) =>
      Object.fromEntries(fields.map(({ name }) => [name, attribute(editor, type, name)])),
    write: (editor, values) => void chain(editor).updateAttributes(type, values).run(),
  };
}

const codeSettings: BlockSettings = {
  label: 'Kod ayarları',
  isActive: (editor) => editor.isActive('codeBlock'),
  fields: [
    { name: 'language', label: 'Dil', hint: 'Örneğin ts, python, bash. Diyagram için mermaid.' },
    { name: 'title', label: 'Dosya adı' },
    { name: 'highlighted', label: 'Vurgulanan satırlar', hint: 'Örneğin 2,4-6' },
    {
      name: 'diff',
      label: 'Değişiklik gösterimi',
      hint: 'Satır başındaki + ve − işaretlerini renklendirir.',
      options: [
        { value: '', label: 'Kapalı' },
        { value: 'diff', label: 'Açık' },
      ],
    },
    { name: 'alt', label: 'Diyagramın açıklaması', hint: 'Yalnızca mermaid için.' },
  ],
  read(editor) {
    const info = parseCodeInfo(attribute(editor, 'codeBlock', 'language'));
    return { ...info, diff: info.diff ? 'diff' : '' };
  },
  write(editor, { language = '', title = '', alt = '', diff = '', highlighted = '' }) {
    const info = writeCodeInfo({
      language: language.replace(/\s/g, ''),
      title,
      alt,
      diff: diff !== '',
      highlighted: highlighted.replace(/[^\d,-]/g, ''),
    });
    chain(editor)
      .updateAttributes('codeBlock', { language: info || null })
      .run();
  },
};

const embedFields: readonly FormField[] = [
  { name: 'url', label: 'Adres', hint: 'YouTube veya Vimeo videosu. Diğerleri bağlantı olur.' },
  TITLE,
];

const embedSettings: BlockSettings = {
  ...attributeSettings('embed', 'Video ayarları', embedFields),
  write(editor, values) {
    // Geçersiz adres bloğu bozar; eski adres kalır.
    if (parseEmbedUrl(values['url'] ?? '')) {
      chain(editor).updateAttributes('embed', values).run();
    }
  },
};

/** Blok, adresi geçerliyse eklenir. */
const newEmbed: BlockSettings = {
  label: 'Video ekle',
  isActive: () => false,
  fields: embedFields,
  read: () => ({ url: '', title: '' }),
  write(editor, values) {
    if (parseEmbedUrl(values['url'] ?? '')) {
      chain(editor).insertContent({ type: 'embed', attrs: values }).run();
    }
  },
};

const calloutSettings = attributeSettings('callout', 'Kutu ayarları', [
  {
    name: 'kind',
    label: 'Tür',
    options: CALLOUT_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] })),
  },
  TITLE,
]);
const detailsSettings = attributeSettings('details', 'Akordeon ayarları', [TITLE]);
const tabSettings = attributeSettings('tab', 'Sekme adı', [TITLE]);

export const SETTINGS: readonly BlockSettings[] = [
  codeSettings,
  calloutSettings,
  detailsSettings,
  tabSettings,
  embedSettings,
  attributeSettings('plugin', 'Eklenti bloğu ayarları', [
    { name: 'attributes', label: 'Değerler', hint: 'Örneğin ad="değer" sayi=3' },
  ]),
];

const paragraph: JSONContent = { type: 'paragraph' };
const tab = (title: string): JSONContent => ({
  type: 'tab',
  attrs: { title },
  content: [paragraph],
});

const insert = (content: JSONContent) => (editor: Editor) =>
  void chain(editor).insertContent(content).run();

export const INSERTABLE_BLOCKS: readonly InsertableBlock[] = [
  ...CALLOUT_KINDS.map((kind) => ({
    label: `${KIND_LABELS[kind]} kutusu`,
    insert: wrapOrInsert('callout', { kind }),
  })),
  { label: 'Akordeon', insert: wrapOrInsert('details', {}), settings: detailsSettings },
  {
    label: 'Sekmeler',
    insert: insert({ type: 'tabs', content: [tab('Sekme 1'), tab('Sekme 2')] }),
  },
  {
    label: 'Mermaid diyagramı',
    insert: insert({
      type: 'codeBlock',
      attrs: { language: 'mermaid' },
      content: [{ type: 'text', text: 'flowchart LR\n  A[Başla] --> B[Bitir]' }],
    }),
  },
  { label: 'Dipnot', insert: insertFootnote },
  { label: 'Video', insert: () => undefined, settings: newEmbed },
];

/** Bulunulan paragrafı bloğun içine alır. */
function wrapOrInsert(type: string, attrs: Record<string, string>) {
  return (editor: Editor) => {
    if (!chain(editor).wrapIn(type, attrs).run()) {
      chain(editor)
        .insertContent({ type, attrs, content: [paragraph] })
        .run();
    }
  };
}

function insertFootnote(editor: Editor): void {
  const used = new Set<string>();
  editor.state.doc.descendants((node) => {
    if (node.type.name.startsWith('footnote')) used.add(String(node.attrs['id']));
  });
  let id = 1;
  while (used.has(String(id))) id += 1;
  const attrs = { id: String(id) };
  chain(editor)
    .insertContent({ type: 'footnoteRef', attrs })
    .command(({ tr, commands }) =>
      commands.insertContentAt(tr.doc.content.size, {
        type: 'footnote',
        attrs,
        content: [paragraph],
      }),
    )
    .run();
}

export const TAB_TOOLS: readonly Tool[] = [
  {
    label: 'Sekme ekle',
    text: 'Sekme ekle',
    run(editor) {
      const tabs = findParentNode(({ type }) => type.name === 'tabs')(editor.state.selection);
      if (!tabs) return;
      const end = tabs.pos + tabs.node.nodeSize - 1;
      chain(editor)
        .insertContentAt(end, tab(`Sekme ${tabs.node.childCount + 1}`))
        .run();
    },
  },
  {
    label: 'Sekmeyi sil',
    text: 'Sekmeyi sil',
    run(editor) {
      const tabs = findParentNode(({ type }) => type.name === 'tabs')(editor.state.selection);
      const isLast = tabs?.node.childCount === 1;
      chain(editor)
        .deleteNode(isLast ? 'tabs' : 'tab')
        .run();
    },
  },
];
