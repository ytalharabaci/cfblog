import type { Taxonomy, Term } from '@cfblog/core';
import { type KeyboardEvent, useState } from 'react';
import { container } from '../container.ts';
import { Field } from '../ui/field.tsx';
import { errorMessage } from '../ui/use-load.ts';

interface TermPickerProps {
  readonly terms: readonly Term[];
  readonly selected: readonly string[];
  readonly onChange: (termIds: string[]) => void;
}

const GROUPS = [
  { taxonomy: 'category', title: 'Kategoriler', newLabel: 'Yeni kategori' },
  { taxonomy: 'tag', title: 'Etiketler', newLabel: 'Yeni etiket' },
] as const;

export function TermPicker({ terms, selected, onChange }: TermPickerProps) {
  const [added, setAdded] = useState<readonly Term[]>([]);
  const all = [...terms, ...added];
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...selected, id] : selected.filter((other) => other !== id));

  return GROUPS.map(({ taxonomy, title, newLabel }) => (
    <fieldset key={taxonomy}>
      <legend>{title}</legend>
      {all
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
      <NewTerm
        taxonomy={taxonomy}
        label={newLabel}
        onCreated={(term) => {
          setAdded([...added, term]);
          toggle(term.id, true);
        }}
      />
      <a href="#/terms">Sırala ve düzenle</a>
    </fieldset>
  ));
}

interface NewTermProps {
  readonly taxonomy: Taxonomy;
  readonly label: string;
  readonly onCreated: (term: Term) => void;
}

/** Yazı ekranından ayrılmadan ekleme. */
function NewTerm({ taxonomy, label, onCreated }: NewTermProps) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      onCreated(await container.api.createTerm({ taxonomy, name }));
      setName('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void create();
  };

  return (
    <div className="new-term">
      <Field label={label}>
        {(props) => (
          <input
            {...props}
            maxLength={100}
            value={name}
            onChange={({ target }) => setName(target.value)}
            onKeyDown={onKeyDown}
          />
        )}
      </Field>
      <button
        type="button"
        aria-label={`${label} ekle`}
        disabled={busy || !name.trim()}
        onClick={() => void create()}
      >
        Ekle
      </button>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
