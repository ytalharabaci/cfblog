import { EditorContent, useEditor } from '@tiptap/react';
import { type RefObject, useImperativeHandle } from 'react';
import { drawDiagram } from '../publish/diagrams.ts';
import { createExtensions, type ResolveImage } from './extensions.ts';
import { Toolbar } from './toolbar.tsx';

export interface RichEditorHandle {
  insertImage(src: string, alt: string): void;
}

interface RichEditorProps {
  /** Yalnızca ilk değer kullanılır; sonrasında metnin sahibi editördür. */
  readonly initialMarkdown: string;
  readonly resolveImage: ResolveImage;
  readonly onChange: (markdown: string) => void;
  readonly onPickImage: () => void;
  readonly handle: RefObject<RichEditorHandle | null>;
}

export function RichEditor(props: RichEditorProps) {
  const { initialMarkdown, resolveImage, onChange, onPickImage, handle } = props;
  const editor = useEditor({
    extensions: createExtensions(resolveImage, drawDiagram),
    content: initialMarkdown,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        class: 'rich-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'İçerik',
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getMarkdown().trim()),
  });

  useImperativeHandle(handle, () => ({
    insertImage: (src, alt) => {
      editor.chain().focus().setImage({ src, alt }).run();
    },
  }));

  return (
    <div className="editor">
      <Toolbar editor={editor} onPickImage={onPickImage} />
      <EditorContent editor={editor} />
    </div>
  );
}
