import type { Media, SiteSettings } from '@cfblog/core';
import { useState } from 'react';
import { type CropTarget, ICON_CROP, PHOTO_CROP, COVER_CROP } from '../media/crop.ts';
import { CroppedImageField } from '../media/cropped-image-field.tsx';
import { Field } from '../ui/field.tsx';
import { MenuEditor } from './menu-editor.tsx';

interface IdentitySettingsProps {
  readonly form: SiteSettings;
  readonly media: readonly Media[];
  readonly onChange: <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => void;
}

type ImageKey = 'shareImageId' | 'iconMediaId' | 'authorImageId';

/** Sitenin görselleri ve yazıların sonundaki yazar kutusu. */
export function IdentitySettings({ form, media, onChange }: IdentitySettingsProps) {
  const [added, setAdded] = useState<readonly Media[]>([]);
  const image = (key: ImageKey, target: CropTarget) => ({
    target,
    value: [...media, ...added].find(({ id }) => id === form[key]) ?? null,
    onChange: (chosen: Media | null) => {
      if (chosen) setAdded((current) => [...current, chosen]);
      onChange(key, chosen?.id ?? '');
    },
  });

  return (
    <>
      <section className="card">
        <h2>Site görselleri</h2>
        <CroppedImageField
          label="Paylaşım görseli"
          hint="Ana sayfa veya kapağı olmayan bir yazı paylaşılınca görünür. 1200 × 630 px."
          withAlt
          {...image('shareImageId', COVER_CROP)}
        />
        <CroppedImageField
          label="Site simgesi"
          hint="Tarayıcı sekmesinde görünür. Kare bir görsel seçin."
          {...image('iconMediaId', ICON_CROP)}
        />
      </section>
      <section className="card">
        <h2>Yazar kutusu</h2>
        <p className="hint">
          Yazıların sonunda görünür. Tanıtım yazısı ve bağlantılar boşsa hiç görünmez.
        </p>
        <Field label="Tanıtım yazısı">
          {(props) => (
            <textarea
              {...props}
              rows={3}
              maxLength={500}
              value={form.authorBio}
              onChange={({ target }) => onChange('authorBio', target.value)}
            />
          )}
        </Field>
        <CroppedImageField label="Fotoğraf" {...image('authorImageId', PHOTO_CROP)} />
      </section>
      <MenuEditor
        title="Sosyal hesaplar"
        items={form.socialLinks}
        onChange={(items) => onChange('socialLinks', [...items])}
      />
    </>
  );
}
