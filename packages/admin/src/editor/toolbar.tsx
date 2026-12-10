import { type Editor, useEditorState } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { loadPluginBlocks } from '../packages/plugin-blocks.ts';
import { FormDialog } from '../ui/form-dialog.tsx';
import {
  type BlockSettings,
  type InsertableBlock,
  INSERTABLE_BLOCKS,
  SETTINGS,
  TAB_TOOLS,
} from './blocks/block-tools.ts';
import { BlockPicker } from './blocks/block-picker.tsx';
import { attribute, chain, type Tool } from './tool.ts';

interface ToolbarProps {
  readonly editor: Editor;
  readonly onPickImage: () => void;
}

const TOOLS: readonly Tool[] = [
  {
    label: 'Kalın',
    text: 'B',
    active: (e) => e.isActive('bold'),
    run: (e) => chain(e).toggleBold().run(),
  },
  {
    label: 'Eğik',
    text: 'I',
    active: (e) => e.isActive('italic'),
    run: (e) => chain(e).toggleItalic().run(),
  },
  {
    label: 'Üstü çizili',
    text: 'S',
    active: (e) => e.isActive('strike'),
    run: (e) => chain(e).toggleStrike().run(),
  },
  {
    label: 'Satır içi kod',
    text: '<>',
    active: (e) => e.isActive('code'),
    run: (e) => chain(e).toggleCode().run(),
  },
  ...([2, 3] as const).map((level) => ({
    label: `H${level} başlık`,
    text: `H${level}`,
    active: (e: Editor) => e.isActive('heading', { level }),
    run: (e: Editor) => void chain(e).toggleHeading({ level }).run(),
  })),
  {
    label: 'Madde listesi',
    text: '•',
    active: (e) => e.isActive('bulletList'),
    run: (e) => chain(e).toggleBulletList().run(),
  },
  {
    label: 'Numaralı liste',
    text: 'Numaralı',
    active: (e) => e.isActive('orderedList'),
    run: (e) => chain(e).toggleOrderedList().run(),
  },
  {
    label: 'Görev listesi',
    text: '☑',
    active: (e) => e.isActive('taskList'),
    run: (e) => chain(e).toggleTaskList().run(),
  },
  {
    label: 'Alıntı',
    text: '❝',
    active: (e) => e.isActive('blockquote'),
    run: (e) => chain(e).toggleBlockquote().run(),
  },
  {
    label: 'Kod bloğu',
    text: '{ }',
    active: (e) => e.isActive('codeBlock'),
    run: (e) => chain(e).toggleCodeBlock().run(),
  },
  {
    label: 'Tablo ekle',
    text: '▦',
    run: (e) => chain(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  { label: 'Ayırıcı çizgi', text: '―', run: (e) => chain(e).setHorizontalRule().run() },
];

const TABLE_TOOLS: readonly Tool[] = [
  { label: 'Satır ekle', text: 'Satır ekle', run: (e) => chain(e).addRowAfter().run() },
  { label: 'Sütun ekle', text: 'Sütun ekle', run: (e) => chain(e).addColumnAfter().run() },
  { label: 'Satırı sil', text: 'Satırı sil', run: (e) => chain(e).deleteRow().run() },
  { label: 'Sütunu sil', text: 'Sütunu sil', run: (e) => chain(e).deleteColumn().run() },
  { label: 'Tabloyu sil', text: 'Tabloyu sil', run: (e) => chain(e).deleteTable().run() },
];

const LINK: BlockSettings = {
  label: 'Bağlantı',
  isActive: () => true,
  fields: [{ name: 'href', label: 'Adres', hint: 'Kaldırmak için boş bırakın.' }],
  read: (e) => ({ href: attribute(e, 'link', 'href') }),
  write: (e, { href }) => {
    if (href) chain(e).extendMarkRange('link').setLink({ href }).run();
    else chain(e).extendMarkRange('link').unsetLink().run();
  },
};

const ALT_TEXT: BlockSettings = {
  label: 'Alt metin',
  isActive: (e) => e.isActive('image'),
  fields: [
    {
      name: 'alt',
      label: 'Görselde ne var?',
      hint: 'Görseli göremeyen okuyucular ve arama motorları için.',
    },
  ],
  read: (e) => ({ alt: attribute(e, 'image', 'alt') }),
  write: (e, { alt }) =>
    void chain(e)
      .updateAttributes('image', { alt: alt ?? '' })
      .run(),
};

const ALL_SETTINGS: readonly BlockSettings[] = [ALT_TEXT, ...SETTINGS];

export function Toolbar({ editor, onPickImage }: ToolbarProps) {
  const [settings, setSettings] = useState<BlockSettings | null>(null);
  const [picking, setPicking] = useState(false);
  const [pluginBlocks, setPluginBlocks] = useState<readonly InsertableBlock[]>([]);
  useEffect(() => {
    // Yüklenemezse yalnızca eklenti blokları listede görünmez.
    loadPluginBlocks().then(setPluginBlocks, () => undefined);
  }, []);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      active: TOOLS.map((tool) => tool.active?.(e) ?? false),
      link: e.isActive('link'),
      settings: ALL_SETTINGS.map(({ isActive }) => isActive(e)),
      tabs: e.isActive('tabs'),
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  return (
    <div className="toolbar" role="group" aria-label="Biçimlendirme">
      {TOOLS.map((tool, index) => (
        <button
          key={tool.label}
          type="button"
          aria-label={tool.label}
          title={tool.label}
          {...(tool.active && { 'aria-pressed': state.active[index] ?? false })}
          onClick={() => tool.run(editor)}
        >
          {tool.text}
        </button>
      ))}
      <button type="button" aria-pressed={state.link} onClick={() => setSettings(LINK)}>
        Bağlantı
      </button>
      <button type="button" onClick={onPickImage}>
        Görsel
      </button>
      <button type="button" onClick={() => setPicking(true)}>
        Blok ekle
      </button>
      {ALL_SETTINGS.filter((_, index) => state.settings[index]).map((item) => (
        <button key={item.label} type="button" onClick={() => setSettings(item)}>
          {item.label}
        </button>
      ))}
      {state.tabs && <ToolButtons tools={TAB_TOOLS} editor={editor} />}
      {state.table && <ToolButtons tools={TABLE_TOOLS} editor={editor} />}
      <button
        type="button"
        aria-label="Geri al"
        title="Geri al"
        disabled={!state.canUndo}
        onClick={() => chain(editor).undo().run()}
      >
        ↶
      </button>
      <button
        type="button"
        aria-label="Yinele"
        title="Yinele"
        disabled={!state.canRedo}
        onClick={() => chain(editor).redo().run()}
      >
        ↷
      </button>
      {settings && (
        <FormDialog
          title={settings.label}
          fields={settings.fields}
          initial={settings.read(editor)}
          onSubmit={(values) => {
            setSettings(null);
            settings.write(editor, values);
          }}
          onClose={() => setSettings(null)}
        />
      )}
      {picking && (
        <BlockPicker
          blocks={[...INSERTABLE_BLOCKS, ...pluginBlocks]}
          onPick={(block) => {
            setPicking(false);
            block.insert(editor);
            if (block.settings) setSettings(block.settings);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

function ToolButtons({ tools, editor }: { tools: readonly Tool[]; editor: Editor }) {
  return tools.map((tool) => (
    <button key={tool.label} type="button" onClick={() => tool.run(editor)}>
      {tool.text}
    </button>
  ));
}
