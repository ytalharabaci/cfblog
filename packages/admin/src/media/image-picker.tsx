import { type Media, MEDIA_SCHEME } from '@cfblog/core';
import { useState } from 'react';
import { container } from '../container.ts';
import { Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { MediaGrid } from './media-grid.tsx';
import { MediaUpload } from './media-upload.tsx';

interface ImagePickerProps {
  readonly onPick: (media: Media, src: string, alt: string) => void;
  readonly onClose: () => void;
}

const load = async () => (await container.api.siteData()).media;

export function ImagePicker({ onPick, onClose }: ImagePickerProps) {
  const [chosen, setChosen] = useState<Media | null>(null);
  return (
    <Dialog title={chosen ? 'Alt metin' : 'Görsel seç'} wide={!chosen} onClose={onClose}>
      {chosen ? (
        <AltForm media={chosen} onSubmit={(alt) => onPick(chosen, MEDIA_SCHEME + chosen.id, alt)} />
      ) : (
        <>
          <MediaUpload onUploaded={setChosen} />
          <LoadView load={load}>
            {(media) => (
              <MediaGrid
                media={media}
                actionLabel="Seç"
                onAction={setChosen}
                emptyText="Kitaplıkta görsel yok."
              />
            )}
          </LoadView>
        </>
      )}
    </Dialog>
  );
}

interface AltFormProps {
  readonly media: Media;
  readonly onSubmit: (alt: string) => void;
}

function AltForm({ media, onSubmit }: AltFormProps) {
  const [alt, setAlt] = useState(media.alt);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const value = alt.trim();
        // Kitaplıkta da dursun; kaydedilemezse yazıya eklemeyi engellemez.
        if (value !== media.alt) {
          container.api.updateMediaAlt(media.id, value).catch(() => undefined);
        }
        onSubmit(value);
      }}
    >
      <Field
        label="Görselde ne var?"
        hint="Görseli göremeyen okuyucular için. Görsel yalnızca süsse boş bırakın."
      >
        {(props) => (
          <input {...props} value={alt} onChange={({ target }) => setAlt(target.value)} />
        )}
      </Field>
      <button type="submit" className="primary">
        Yazıya ekle
      </button>
    </form>
  );
}
