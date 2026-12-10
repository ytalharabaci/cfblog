import type { Editor } from '@tiptap/core';

export interface Tool {
  readonly label: string;
  readonly text: string;
  readonly active?: (editor: Editor) => boolean;
  readonly run: (editor: Editor) => void;
}

export const chain = (editor: Editor) => editor.chain().focus();

export function attribute(editor: Editor, type: string, name: string): string {
  const value: unknown = editor.getAttributes(type)[name];
  return typeof value === 'string' ? value : '';
}
