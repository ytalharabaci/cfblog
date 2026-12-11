import type { Media } from '@cfblog/core';
import { useEffect, useState } from 'react';
import { mediaPreviewUrl } from '../api/admin-api.ts';
import { container } from '../container.ts';
import { Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';
import { canCrop, type CropTarget } from './crop.ts';
import { CropDialog } from './crop-dialog.tsx';
import { openImage } from './image-processing.ts';
import { MediaGrid } from './media-grid.tsx';

interface CroppedImageFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly target: CropTarget;
  readonly value: Media | null;
  /** Alt metin sorulsun mu? */
  readonly withAlt?: boolean;
  readonly onChange: (media: Media | null) => void;
}

interface Source {
  readonly bitmap: ImageBitmap;
  readonly alt: string;
}

const loadMedia = async () => (await container.api.siteData()).media;

/** Seçilen görsel hedef ölçüye kırpılmadan kullanılamaz. */
export function CroppedImageField({
  label,
  hint,
  target,
  value,
  withAlt = false,
  onChange,
}: CroppedImageFieldProps) {
  const [picking, setPicking] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');

  useEffect(() => () => source?.bitmap.close(), [source]);

  const open = async (file: Blob, name: string, alt: string) => {
    setError('');
    try {
      const bitmap = await openImage(file, name);
      if (!canCrop(bitmap, target)) {
        const size = `${bitmap.width} × ${bitmap.height}`;
        bitmap.close();
        throw new Error(
          `Görsel en az ${target.width} × ${target.height} px olmalı. Seçtiğiniz ${size} px.`,
        );
      }
      setPicking(false);
      setSource({ bitmap, alt });
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const openMedia = async (media: Media) => {
    if (isCropped(media, target)) {
      setPicking(false);
      onChange(media);
      return;
    }
    await cropExisting(media);
  };
  const cropExisting = async (media: Media) => {
    const response = await fetch(mediaPreviewUrl(media, Infinity)).catch(() => null);
    if (!response?.ok) {
      setError('Görsel açılamadı. Yeniden deneyin.');
      return;
    }
    await open(await response.blob(), media.alt || 'Görsel', media.alt);
  };
  const problem = error && (
    <p className="notice notice-error" role="alert">
      {error}
    </p>
  );

  return (
    <div className="field image-field cropped-field" role="group" aria-label={label}>
      <span>{label}</span>
      {hint && <span className="hint">{hint}</span>}
      {value && (
        <img
          className={target.width === target.height ? 'cropped-square' : 'cropped-wide'}
          src={mediaPreviewUrl(value, 480)}
          alt={value.alt}
        />
      )}
      {value && !isCropped(value, target) && (
        <p className="notice">
          Bu görsel {target.width} × {target.height} px değil, paylaşımlarda kenarları kesilebilir.
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            setError('');
            setPicking(true);
          }}
        >
          {value ? 'Değiştir' : 'Görsel seç'}
        </button>
        {value && !isCropped(value, target) && (
          <button type="button" onClick={() => void cropExisting(value)}>
            Kırp
          </button>
        )}
        {value && (
          <button type="button" onClick={() => onChange(null)}>
            Kaldır
          </button>
        )}
      </div>
      {!picking && problem}
      {picking && (
        <Dialog title="Görsel seç" wide onClose={() => setPicking(false)}>
          <Field
            label="Bilgisayardan seç"
            hint={`En az ${target.width} × ${target.height} px. Sonraki adımda kırpabilirsiniz.`}
          >
            {(props) => (
              <input
                {...props}
                type="file"
                accept="image/*"
                onChange={({ target: input }) => {
                  const file = input.files?.[0];
                  input.value = '';
                  if (file) void open(file, file.name, '');
                }}
              />
            )}
          </Field>
          {problem}
          <LoadView load={loadMedia}>
            {(media) => (
              <MediaGrid
                media={media}
                actionLabel="Seç"
                onAction={(item) => void openMedia(item)}
                emptyText="Kitaplıkta görsel yok."
              />
            )}
          </LoadView>
        </Dialog>
      )}
      {source && (
        <CropDialog
          bitmap={source.bitmap}
          target={target}
          alt={withAlt ? source.alt : null}
          onDone={(media) => {
            setSource(null);
            onChange(media);
          }}
          onClose={() => setSource(null)}
        />
      )}
    </div>
  );
}

function isCropped(media: Media, { width, height, fallback }: CropTarget): boolean {
  return media.width === width && media.height === height && media.fallback === fallback;
}
