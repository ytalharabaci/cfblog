import { useState } from 'react';
import { Dialog } from './dialog.tsx';
import { Field } from './field.tsx';

export type FormValues = Readonly<Record<string, string>>;

export interface FormField {
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly type?: 'text' | 'datetime-local';
  /** Verilirse açılır liste gösterilir. */
  readonly options?: readonly { readonly value: string; readonly label: string }[];
}

interface FormDialogProps {
  readonly title: string;
  readonly fields: readonly FormField[];
  readonly initial: FormValues;
  readonly onSubmit: (values: FormValues) => void;
  readonly onClose: () => void;
}

export function FormDialog({ title, fields, initial, onSubmit, onClose }: FormDialogProps) {
  const [values, setValues] = useState(initial);
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = Object.entries(values).map(([name, value]) => [name, value.trim()]);
          onSubmit(Object.fromEntries(trimmed) as FormValues);
        }}
      >
        {fields.map(({ name, label, hint, options, type = 'text' }) => {
          const set = (value: string) => setValues({ ...values, [name]: value });
          return (
            <Field key={name} label={label} {...(hint && { hint })}>
              {(props) =>
                options ? (
                  <select
                    {...props}
                    value={values[name]}
                    onChange={({ target }) => set(target.value)}
                  >
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...props}
                    type={type}
                    required={type !== 'text'}
                    value={values[name] ?? ''}
                    onChange={({ target }) => set(target.value)}
                  />
                )
              }
            </Field>
          );
        })}
        <button type="submit" className="primary">
          Tamam
        </button>
      </form>
    </Dialog>
  );
}
