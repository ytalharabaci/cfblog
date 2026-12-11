import { Field } from './field.tsx';

const TIME_ZONES = Intl.supportedValuesOf('timeZone');

interface TimeZoneFieldProps {
  readonly value: string;
  readonly onChange: (timeZone: string) => void;
}

export function TimeZoneField({ value, onChange }: TimeZoneFieldProps) {
  return (
    <Field label="Saat dilimi">
      {(p) => (
        <select {...p} value={value} onChange={({ target }) => onChange(target.value)}>
          {!TIME_ZONES.includes(value) && <option>{value}</option>}
          {TIME_ZONES.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      )}
    </Field>
  );
}
