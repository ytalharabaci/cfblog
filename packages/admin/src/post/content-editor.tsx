import { useRef, useState } from 'react';
import { survivesRichEditor } from '../editor/fidelity.ts';
import { RichEditor, type RichEditorHandle } from '../editor/rich-editor.tsx';
import { ImagePicker } from '../media/image-picker.tsx';
import type { MediaIndex } from '../media/media-index.ts';

interface ContentEditorProps {
  readonly markdown: string;
  readonly media: MediaIndex;
  readonly onChange: (markdown: string) => void;
}

const UNSAFE = 'Bu yazıda görsel editörün desteklemediği öğeler var. Markdown olarak düzenleyin.';

/** Görsel editör ile Markdown kaynağı arasında geçiş. */
export function ContentEditor({ markdown, media, onChange }: ContentEditorProps) {
  const [initiallySafe] = useState(() => survivesRichEditor(markdown));
  const [mode, setMode] = useState<'rich' | 'source'>(initiallySafe ? 'rich' : 'source');
  const [notice, setNotice] = useState(initiallySafe ? '' : UNSAFE);
  const [picking, setPicking] = useState(false);
  const rich = useRef<RichEditorHandle>(null);
  const source = useRef<HTMLTextAreaElement>(null);

  const switchMode = () => {
    if (mode === 'rich') {
      setMode('source');
    } else if (survivesRichEditor(markdown)) {
      setNotice('');
      setMode('rich');
    } else {
      setNotice(UNSAFE);
    }
  };

  const insertImage = (src: string, alt: string) => {
    if (mode === 'rich') {
      rich.current?.insertImage(src, alt);
      return;
    }
    const at = source.current?.selectionStart ?? markdown.length;
    const image = `![${alt.replace(/[[\]\\]/g, '\\$&')}](${src})`;
    onChange(`${markdown.slice(0, at)}${image}${markdown.slice(at)}`);
  };

  return (
    <div className="content-editor">
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="editor">
        <div className="editor-mode">
          <button type="button" aria-pressed={mode === 'source'} onClick={switchMode}>
            Markdown
          </button>
        </div>
        {mode === 'rich' ? (
          <RichEditor
            initialMarkdown={markdown}
            resolveImage={media.resolve}
            onChange={onChange}
            onPickImage={() => setPicking(true)}
            handle={rich}
          />
        ) : (
          <>
            <div className="toolbar">
              <button type="button" onClick={() => setPicking(true)}>
                Görsel
              </button>
            </div>
            <textarea
              ref={source}
              className="source editor-text"
              aria-label="İçerik (Markdown)"
              value={markdown}
              onChange={({ target }) => onChange(target.value)}
            />
          </>
        )}
      </div>
      {picking && (
        <ImagePicker
          onClose={() => setPicking(false)}
          onPick={(item, src, alt) => {
            setPicking(false);
            media.add(item);
            insertImage(src, alt);
          }}
        />
      )}
    </div>
  );
}
