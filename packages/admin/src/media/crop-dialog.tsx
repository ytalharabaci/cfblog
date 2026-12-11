import type { Media } from '@cfblog/core';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { container } from '../container.ts';
import { Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { errorMessage } from '../ui/use-load.ts';
import {
  cropRect,
  type CropState,
  type CropTarget,
  INITIAL_CROP,
  maxZoom,
  moveCrop,
} from './crop.ts';
import { cropImage } from './image-processing.ts';
import { uploadProcessed } from './upload-image.ts';

interface CropDialogProps {
  readonly bitmap: ImageBitmap;
  readonly target: CropTarget;
  /** `null`: alt metin sorulmaz, görsel yalnızca süstür. */
  readonly alt: string | null;
  readonly onDone: (media: Media) => void;
  readonly onClose: () => void;
}

/** Oranı kilitli kırpma. Fareyle sürüklenir, klavyeyle kaydırıcılardan ayarlanır. */
export function CropDialog({ bitmap, target, alt, onDone, onClose }: CropDialogProps) {
  const [state, setState] = useState(INITIAL_CROP);
  const [altText, setAltText] = useState(alt ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rect = cropRect(bitmap, target, state);
  const zoomLimit = maxZoom(bitmap, target);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const image = await cropImage(bitmap, rect, target, altText.trim());
      onDone(await uploadProcessed(container.api, image));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Görseli kırp" wide onClose={onClose}>
      <div className="crop">
        <CropView bitmap={bitmap} target={target} state={state} onChange={setState} />
        <p className="hint">
          {target.width} × {target.height} px. Görünen parça kullanılır, sürükleyerek
          kaydırabilirsiniz.
        </p>
        <div className="crop-sliders">
          <Slider
            label="Yakınlaştır"
            value={(state.zoom - 1) / (zoomLimit - 1 || 1)}
            disabled={zoomLimit < 1.01}
            onChange={(value) => setState({ ...state, zoom: 1 + value * (zoomLimit - 1) })}
          />
          <Slider
            label="Yatay konum"
            value={state.x}
            disabled={bitmap.width - rect.width < 1}
            onChange={(x) => setState({ ...state, x })}
          />
          <Slider
            label="Dikey konum"
            value={state.y}
            disabled={bitmap.height - rect.height < 1}
            onChange={(y) => setState({ ...state, y })}
          />
        </div>
        {alt !== null && (
          <Field label="Görselde ne var?" hint="Görseli göremeyen okuyucular ve sosyal ağlar için.">
            {(props) => (
              <input
                {...props}
                maxLength={1000}
                value={altText}
                onChange={({ target: input }) => setAltText(input.value)}
                onKeyDown={(event) => {
                  // Pencere bir formun içinde açılmış olabilir.
                  if (event.key === 'Enter') event.preventDefault();
                }}
              />
            )}
          </Field>
        )}
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
            {busy ? 'Yükleniyor…' : 'Kırp ve kullan'}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            Vazgeç
          </button>
        </div>
      </div>
    </Dialog>
  );
}

interface CropViewProps {
  readonly bitmap: ImageBitmap;
  readonly target: CropTarget;
  readonly state: CropState;
  readonly onChange: (state: CropState) => void;
}

function CropView({ bitmap, target, state, onChange }: CropViewProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    const { x, y, width, height } = cropRect(bitmap, target, state);
    context.clearRect(0, 0, target.width, target.height);
    context.drawImage(bitmap, x, y, width, height, 0, 0, target.width, target.height);
  }, [bitmap, target, state]);

  const drag = ({ clientX, clientY, currentTarget }: PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const perPixel = cropRect(bitmap, target, state).width / currentTarget.clientWidth;
    const dx = (clientX - last.current.x) * perPixel;
    const dy = (clientY - last.current.y) * perPixel;
    last.current = { x: clientX, y: clientY };
    onChange(moveCrop(bitmap, target, state, dx, dy));
  };
  const stop = () => {
    last.current = null;
  };

  return (
    <canvas
      ref={ref}
      className="crop-view"
      width={target.width}
      height={target.height}
      role="img"
      aria-label="Kırpılmış görselin önizlemesi"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        last.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={drag}
      onPointerUp={stop}
      onPointerCancel={stop}
    />
  );
}

interface SliderProps {
  readonly label: string;
  /** 0 ile 1 arası. */
  readonly value: number;
  readonly disabled: boolean;
  readonly onChange: (value: number) => void;
}

function Slider({ label, value, disabled, onChange }: SliderProps) {
  return (
    <Field label={label}>
      {(props) => (
        <input
          {...props}
          type="range"
          min={0}
          max={100}
          value={Math.round(value * 100)}
          disabled={disabled}
          onChange={({ target }) => onChange(target.valueAsNumber / 100)}
        />
      )}
    </Field>
  );
}
