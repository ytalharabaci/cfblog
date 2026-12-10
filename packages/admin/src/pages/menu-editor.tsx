import type { MenuItem } from '@cfblog/core';

interface MenuEditorProps {
  readonly title: string;
  readonly items: readonly MenuItem[];
  readonly onChange: (items: readonly MenuItem[]) => void;
}

export function MenuEditor({ title, items, onChange }: MenuEditorProps) {
  const update = (index: number, changes: Partial<MenuItem>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...changes } : item)));
  const moveUp = (index: number) =>
    onChange([
      ...items.slice(0, index - 1),
      ...items.slice(index, index + 1),
      ...items.slice(index - 1, index),
      ...items.slice(index + 1),
    ]);

  return (
    <fieldset className="card">
      <legend>{title}</legend>
      {items.map((item, index) => (
        <div className="menu-row" key={index}>
          <input
            aria-label={`${title}, ${index + 1}. bağlantının adı`}
            placeholder="Ad"
            required
            value={item.label}
            onChange={({ target }) => update(index, { label: target.value })}
          />
          <input
            aria-label={`${title}, ${index + 1}. bağlantının adresi`}
            placeholder="/hakkinda/ veya https://…"
            required
            value={item.url}
            onChange={({ target }) => update(index, { url: target.value })}
          />
          <button
            type="button"
            aria-label={`${index + 1}. bağlantıyı yukarı taşı`}
            disabled={index === 0}
            onClick={() => moveUp(index)}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={`${index + 1}. bağlantıyı kaldır`}
            onClick={() => onChange(items.filter((_, i) => i !== index))}
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { label: '', url: '' }])}>
        Bağlantı ekle
      </button>
    </fieldset>
  );
}
