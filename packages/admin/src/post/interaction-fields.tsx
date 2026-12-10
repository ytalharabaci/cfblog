import { Field } from '../ui/field.tsx';
import type { DraftForm } from './draft-session.ts';

type Interactions = Pick<DraftForm, 'commentsEnabled' | 'likesEnabled'>;

interface InteractionFieldsProps {
  readonly value: Interactions;
  /** Genel ayar devralınırsa ne olacağı. */
  readonly inheritLabel: string;
  readonly onChange: (changes: Partial<Interactions>) => void;
}

const FIELDS = [
  { key: 'commentsEnabled', label: 'Yorumlar' },
  { key: 'likesEnabled', label: 'Beğeni' },
] as const;

export function InteractionFields({ value, inheritLabel, onChange }: InteractionFieldsProps) {
  return FIELDS.map(({ key, label }) => (
    <Field key={key} label={label}>
      {(props) => (
        <select
          {...props}
          value={String(value[key])}
          onChange={({ target }) =>
            onChange({ [key]: target.value === 'null' ? null : target.value === 'true' })
          }
        >
          <option value="null">{inheritLabel}</option>
          <option value="true">Açık</option>
          <option value="false">Kapalı</option>
        </select>
      )}
    </Field>
  ));
}
