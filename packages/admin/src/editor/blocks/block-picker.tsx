import { Dialog } from '../../ui/dialog.tsx';
import type { InsertableBlock } from './block-tools.ts';

interface BlockPickerProps {
  readonly blocks: readonly InsertableBlock[];
  readonly onPick: (block: InsertableBlock) => void;
  readonly onClose: () => void;
}

export function BlockPicker({ blocks, onPick, onClose }: BlockPickerProps) {
  return (
    <Dialog title="Blok ekle" onClose={onClose}>
      <ul className="block-picker">
        {blocks.map((block) => (
          <li key={block.label}>
            <button type="button" onClick={() => onPick(block)}>
              {block.label}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
