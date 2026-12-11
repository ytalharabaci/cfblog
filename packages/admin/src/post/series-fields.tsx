import type { PostSeries } from '@cfblog/core';
import { useEffect, useId, useState } from 'react';
import { container } from '../container.ts';
import { Field } from '../ui/field.tsx';

interface SeriesFieldsProps {
  readonly postId: string;
  readonly value: PostSeries | null;
  readonly onChange: (series: PostSeries | null) => void;
}

/** Yazının hangi serinin kaçıncı bölümü olduğu. */
export function SeriesFields({ postId, value, onChange }: SeriesFieldsProps) {
  const listId = useId();
  const [known, setKnown] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    let isCurrent = true;
    // Yalnızca öneri; alınamazsa ad elle yazılır.
    container.api.seriesParts(postId).then(
      (parts) => isCurrent && setKnown(parts),
      () => undefined,
    );
    return () => {
      isCurrent = false;
    };
  }, [postId]);

  const rename = (name: string) => {
    const last = known.get(name);
    const part = last === undefined ? (value?.part ?? 1) : last + 1;
    onChange(name === '' ? null : { name, part });
  };
  return (
    <fieldset>
      <legend>Yazı serisi</legend>
      <Field label="Seri adı" hint="Aynı adı verdiğiniz yazılar birbirine bağlanır.">
        {(field) => (
          <>
            <input
              {...field}
              list={listId}
              maxLength={100}
              value={value?.name ?? ''}
              onChange={({ target }) => rename(target.value)}
            />
            <datalist id={listId}>
              {[...known.keys()].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      {value && (
        <Field label="Bölüm">
          {(field) => (
            <input
              {...field}
              type="number"
              min={1}
              max={999}
              required
              value={value.part}
              onChange={({ target }) => {
                const part = Math.trunc(target.valueAsNumber);
                if (part >= 1 && part <= 999) onChange({ ...value, part });
              }}
            />
          )}
        </Field>
      )}
    </fieldset>
  );
}
