import type { Media } from '@cfblog/core';
import { useState } from 'react';
import { container } from '../container.ts';
import { Field } from '../ui/field.tsx';
import { errorMessage } from '../ui/use-load.ts';
import { uploadImage } from './upload-image.ts';

export function MediaUpload({ onUploaded }: { readonly onUploaded: (media: Media) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = async (files: readonly File[]) => {
    setBusy(true);
    setError('');
    try {
      for (const file of files) onUploaded(await uploadImage(container.api, file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="media-upload">
      <Field label="Görsel yükle" hint="Tarayıcıda küçültülür ve WebP'ye çevrilir.">
        {(props) => (
          <input
            {...props}
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={({ target }) => {
              void upload([...(target.files ?? [])]);
              target.value = '';
            }}
          />
        )}
      </Field>
      <p role="status">{busy ? 'Yükleniyor…' : ''}</p>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
