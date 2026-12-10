import type { Taxonomy, Term } from '@cfblog/core';

interface TermPickerProps {
  readonly terms: readonly Term[];
  readonly selected: readonly string[];
  readonly onChange: (termIds: string[]) => void;
}

const GROUPS: readonly { readonly taxonomy: Taxonomy; readonly title: string }[] = [
  { taxonomy: 'category', title: 'Kategoriler' },
  { taxonomy: 'tag', title: 'Etiketler' },
];

export function TermPicker({ terms, selected, onChange }: TermPickerProps) {
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...selected, id] : selected.filter((other) => other !== id));
  return GROUPS.map(({ taxonomy, title }) => (
    <fieldset key={taxonomy}>
      <legend>{title}</legend>
      {terms
        .filter((term) => term.taxonomy === taxonomy)
        .map((term) => (
          <label key={term.id} className="check">
            <input
              type="checkbox"
              checked={selected.includes(term.id)}
              onChange={({ target }) => toggle(term.id, target.checked)}
            />
            {term.name}
          </label>
        ))}
      <a href="#/terms">Düzenle</a>
    </fieldset>
  ));
}
