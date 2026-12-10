import {
  type Media,
  type PackageManifest,
  type PackageSetting,
  type PackageValues,
  settingValue,
} from '@cfblog/core';
import { useState } from 'react';
import { mediaPreviewUrl } from '../api/admin-api.ts';
import { ImagePicker } from '../media/image-picker.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';

interface PackageSettingsProps {
  readonly manifest: PackageManifest;
  readonly initial: PackageValues;
  readonly media: readonly Media[];
  readonly onUploaded: (media: Media) => void;
  readonly onSave: (values: PackageValues) => void;
  readonly onClose: () => void;
}

/** Form, paketin `settings` tanımından üretilir. */
export function PackageSettings({
  manifest,
  initial,
  media,
  onUploaded,
  ...props
}: PackageSettingsProps) {
  const [values, setValues] = useState(initial);
  return (
    <Dialog title={`${manifest.title || manifest.name} ayarları`} onClose={props.onClose}>
      <div className="package-settings">
        {Object.entries(manifest.settings).map(([key, setting]) => (
          <SettingField
            key={key}
            setting={setting}
            value={settingValue(setting, values[key])}
            images={media}
            onUploaded={onUploaded}
            onChange={(value) => setValues({ ...values, [key]: value })}
          />
        ))}
        <div className="actions">
          <button type="button" className="primary" onClick={() => props.onSave(values)}>
            Kaydet
          </button>
          <button type="button" onClick={() => setValues({})}>
            Varsayılana dön
          </button>
        </div>
      </div>
    </Dialog>
  );
}

interface SettingFieldProps {
  readonly setting: PackageSetting;
  readonly value: string | number | boolean;
  readonly images: readonly Media[];
  readonly onUploaded: (media: Media) => void;
  readonly onChange: (value: string | number | boolean) => void;
}

function SettingField({ setting, value, images, onUploaded, onChange }: SettingFieldProps) {
  const { label, hint } = setting;
  if (setting.type === 'toggle') {
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value === true}
          onChange={({ target }) => onChange(target.checked)}
        />
        {label}
      </label>
    );
  }
  if (setting.type === 'image') {
    return (
      <ImageField
        label={label}
        value={images.find(({ id }) => id === value) ?? null}
        onChange={(media) => {
          if (media) onUploaded(media);
          onChange(media?.id ?? '');
        }}
      />
    );
  }
  const shown = setting.type === 'range' ? `${label}: ${String(value)}${setting.unit}` : label;
  return (
    <Field label={shown} {...(hint && { hint })}>
      {(props) => {
        switch (setting.type) {
          case 'select':
            return (
              <select
                {...props}
                value={String(value)}
                onChange={({ target }) => onChange(target.value)}
              >
                {setting.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            );
          case 'range':
            return (
              <input
                {...props}
                type="range"
                min={setting.min}
                max={setting.max}
                step={setting.step}
                value={Number(value)}
                onChange={({ target }) => onChange(target.valueAsNumber)}
              />
            );
          case 'color':
          case 'text':
            return (
              <input
                {...props}
                type={setting.type}
                maxLength={1000}
                value={String(value)}
                onChange={({ target }) => onChange(target.value)}
              />
            );
        }
      }}
    </Field>
  );
}

interface ImageFieldProps {
  readonly label: string;
  readonly value: Media | null;
  readonly onChange: (media: Media | null) => void;
}

/** Kitaplıktan seçilen tek görsel. */
export function ImageField({ label, value, onChange }: ImageFieldProps) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="field image-field" role="group" aria-label={label}>
      <span>{label}</span>
      {value && <img src={mediaPreviewUrl(value, 480)} alt={value.alt} />}
      <div className="actions">
        <button type="button" onClick={() => setPicking(true)}>
          {value ? 'Değiştir' : 'Görsel seç'}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(null)}>
            Kaldır
          </button>
        )}
      </div>
      {picking && (
        <ImagePicker
          confirmLabel="Seç"
          onClose={() => setPicking(false)}
          onPick={(media, _src, alt) => {
            setPicking(false);
            onChange({ ...media, alt });
          }}
        />
      )}
    </div>
  );
}
