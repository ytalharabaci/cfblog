import type { SiteSettings } from '@cfblog/core';
import { Field } from './field.tsx';

const TIME_ZONES = Intl.supportedValuesOf('timeZone');

type Locale = Pick<SiteSettings, 'language' | 'timeZone'>;

interface LocaleFieldsProps {
  readonly value: Locale;
  readonly onChange: (key: keyof Locale, value: string) => void;
}

export function LocaleFields({ value: { language, timeZone }, onChange }: LocaleFieldsProps) {
  return (
    <>
      <Field label="Dil">
        {(p) => (
          <select
            {...p}
            value={language}
            onChange={({ target }) => onChange('language', target.value)}
          >
            {!['tr', 'en'].includes(language) && <option>{language}</option>}
            <option value="tr">Türkçe</option>
            <option value="en">English</option>
          </select>
        )}
      </Field>
      <Field label="Saat dilimi">
        {(p) => (
          <select
            {...p}
            value={timeZone}
            onChange={({ target }) => onChange('timeZone', target.value)}
          >
            {!TIME_ZONES.includes(timeZone) && <option>{timeZone}</option>}
            {TIME_ZONES.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        )}
      </Field>
    </>
  );
}
