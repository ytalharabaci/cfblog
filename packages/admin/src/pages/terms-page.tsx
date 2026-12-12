import type { Taxonomy, Term } from '@cfblog/core';
import { useState } from 'react';
import { container } from '../container.ts';
import { ConfirmDialog, Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const load = () => container.api.siteData();
const EMPTY_SET: ReadonlySet<string> = new Set();

async function setCategoryHidden(id: string, hidden: boolean): Promise<void> {
  const current = await container.api.settings();
  const next = hidden
    ? [...new Set([...current.hiddenHomeCategoryIds, id])]
    : current.hiddenHomeCategoryIds.filter((item) => item !== id);
  await container.api.saveSettings({ ...current, hiddenHomeCategoryIds: next });
}

const GROUPS: readonly { readonly taxonomy: Taxonomy; readonly title: string }[] = [
  { taxonomy: 'category', title: 'Kategoriler' },
  { taxonomy: 'tag', title: 'Etiketler' },
];

export function TermsPage() {
  return (
    <>
      <div className="page-title">
        <h1>Kategoriler ve etiketler</h1>
      </div>
      <LoadView load={load}>
        {({ terms, settings }, reload) =>
          GROUPS.map(({ taxonomy, title }) => (
            <TermGroup
              key={taxonomy}
              taxonomy={taxonomy}
              title={title}
              terms={terms.filter((term) => term.taxonomy === taxonomy)}
              hiddenCategoryIds={
                taxonomy === 'category' ? new Set(settings.hiddenHomeCategoryIds) : EMPTY_SET
              }
              onChange={reload}
            />
          ))
        }
      </LoadView>
    </>
  );
}

interface TermGroupProps {
  readonly taxonomy: Taxonomy;
  readonly title: string;
  readonly terms: readonly Term[];
  readonly hiddenCategoryIds: ReadonlySet<string>;
  readonly onChange: () => void;
}

function TermGroup({ taxonomy, title, terms, hiddenCategoryIds, onChange }: TermGroupProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Term | null>(null);
  const [deleting, setDeleting] = useState<Term | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      setName('');
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const move = (index: number, step: -1 | 1) => {
    const ids = terms.map(({ id }) => id);
    ids.splice(index + step, 0, ...ids.splice(index, 1));
    void run(() => container.api.reorderTerms(ids));
  };

  return (
    <section className="card">
      <h2>{title}</h2>
      {taxonomy === 'category' && terms.length > 1 && (
        <p className="hint">Kategoriler sitede bu sırayla görünür.</p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <ul className="list">
        {terms.map((term, index) => (
          <li key={term.id}>
            <span>{term.name}</span>
            {hiddenCategoryIds.has(term.id) && <span className="badge">Ana akıştan ayrı</span>}
            <code>{term.slug}</code>
            <span className="actions">
              {taxonomy === 'category' && (
                <>
                  <button
                    type="button"
                    aria-label={`Yukarı taşı: ${term.name}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Aşağı taşı: ${term.name}`}
                    disabled={index === terms.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={`Düzenle: ${term.name}`}
                onClick={() => setEditing(term)}
              >
                Düzenle
              </button>
              <button
                type="button"
                aria-label={`Sil: ${term.name}`}
                onClick={() => setDeleting(term)}
              >
                Sil
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => container.api.createTerm({ taxonomy, name }));
        }}
      >
        <Field label={taxonomy === 'category' ? 'Yeni kategori' : 'Yeni etiket'}>
          {(props) => (
            <input
              {...props}
              required
              maxLength={100}
              value={name}
              onChange={({ target }) => setName(target.value)}
            />
          )}
        </Field>
        <button type="submit">Ekle</button>
      </form>
      {editing && (
        <TermDialog
          term={editing}
          parents={taxonomy === 'category' ? terms.filter(({ id }) => id !== editing.id) : []}
          hiddenFromHome={hiddenCategoryIds.has(editing.id)}
          onSave={(changes, hiddenFromHome) =>
            void run(async () => {
              await container.api.updateTerm(editing.id, changes);
              if (taxonomy === 'category' && hiddenFromHome !== hiddenCategoryIds.has(editing.id)) {
                await setCategoryHidden(editing.id, hiddenFromHome);
              }
            })
          }
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Sil"
          message={`"${deleting.name}" silinir. İçindeki yazılar silinmez.`}
          confirmLabel="Sil"
          onConfirm={() =>
            void run(async () => {
              await container.api.deleteTerm(deleting.id);
              if (hiddenCategoryIds.has(deleting.id)) {
                await setCategoryHidden(deleting.id, false);
              }
            })
          }
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  );
}

interface TermDialogProps {
  readonly term: Term;
  readonly parents: readonly Term[];
  readonly hiddenFromHome: boolean;
  readonly onSave: (
    changes: Pick<Term, 'name' | 'slug' | 'description' | 'parentId'>,
    hiddenFromHome: boolean,
  ) => void;
  readonly onClose: () => void;
}

function TermDialog({ term, parents, hiddenFromHome, onSave, onClose }: TermDialogProps) {
  const [form, setForm] = useState(term);
  const [hidden, setHidden] = useState(hiddenFromHome);
  return (
    <Dialog title={`Düzenle: ${term.name}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const { name, slug, description, parentId } = form;
          onClose();
          onSave({ name, slug, description, parentId }, hidden);
        }}
      >
        <Field label="Ad">
          {(props) => (
            <input
              {...props}
              required
              maxLength={100}
              value={form.name}
              onChange={({ target }) => setForm({ ...form, name: target.value })}
            />
          )}
        </Field>
        <Field label="Adres" hint="Küçük harf, rakam ve tire.">
          {(props) => (
            <input
              {...props}
              required
              value={form.slug}
              onChange={({ target }) => setForm({ ...form, slug: target.value })}
            />
          )}
        </Field>
        {parents.length > 0 && (
          <Field label="Üst kategori">
            {(props) => (
              <select
                {...props}
                value={form.parentId ?? ''}
                onChange={({ target }) => setForm({ ...form, parentId: target.value || null })}
              >
                <option value="">Yok</option>
                {parents.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Açıklama">
          {(props) => (
            <textarea
              {...props}
              rows={3}
              maxLength={1000}
              value={form.description}
              onChange={({ target }) => setForm({ ...form, description: target.value })}
            />
          )}
        </Field>
        {term.taxonomy === 'category' && (
          <div className="field">
            <label className="check">
              <input
                type="checkbox"
                checked={hidden}
                onChange={({ target }) => setHidden(target.checked)}
              />
              Ana akıştan ayır
            </label>
            <p className="hint">
              Bu kategorideki yazılar ana sayfada görünmez, kendi adresinde (/category/
              {form.slug || term.slug}/) listelenir.
            </p>
          </div>
        )}
        <button type="submit" className="primary">
          Kaydet
        </button>
      </form>
    </Dialog>
  );
}
