import type { MediaFallback } from '@cfblog/core';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/** Görselin zorla uydurulduğu ölçü ve üretilecek dosyalar. */
export interface CropTarget extends Size {
  readonly widths: readonly number[];
  readonly fallback: MediaFallback | null;
}

/** Sosyal ağların büyük önizleme kartı için önerdiği ölçü (1.91:1). */
export const COVER_CROP: CropTarget = {
  width: 1200,
  height: 630,
  widths: [480, 800, 1200],
  fallback: 'jpg',
};
export const ICON_CROP: CropTarget = { width: 192, height: 192, widths: [192], fallback: 'png' };
export const PHOTO_CROP: CropTarget = { width: 256, height: 256, widths: [256], fallback: null };

/** Görselin hangi parçasının alınacağı. Konumlar 0 (sol, üst) ile 1 (sağ, alt) arasındadır. */
export interface CropState {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}

export const INITIAL_CROP: CropState = { zoom: 1, x: 0.5, y: 0.5 };

/** Büyütmeden kırpılabilir mi? */
export function canCrop(image: Size, target: Size): boolean {
  return image.width >= target.width && image.height >= target.height;
}

/** Daha fazla yaklaşılırsa çıktı bulanıklaşır. */
export function maxZoom(image: Size, target: Size): number {
  return Math.max(1, Math.min(image.width / target.width, image.height / target.height));
}

/** Alınacak parça: oranı hep hedefinkidir, görselin dışına taşmaz. */
export function cropRect(image: Size, target: Size, { zoom, x, y }: CropState): Rect {
  const fit = Math.min(image.width / target.width, image.height / target.height);
  const scale = fit / Math.min(Math.max(zoom, 1), maxZoom(image, target));
  const width = target.width * scale;
  const height = target.height * scale;
  return {
    width,
    height,
    x: (image.width - width) * clamp(x),
    y: (image.height - height) * clamp(y),
  };
}

/** Görsel, verilen miktarda (görselin kendi pikseliyle) sürüklenince oluşan durum. */
export function moveCrop(
  image: Size,
  target: Size,
  state: CropState,
  dx: number,
  dy: number,
): CropState {
  const { width, height } = cropRect(image, target, state);
  const move = (position: number, delta: number, slack: number) =>
    slack > 0.5 ? clamp(position - delta / slack) : position;
  return {
    ...state,
    x: move(state.x, dx, image.width - width),
    y: move(state.y, dy, image.height - height),
  };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
