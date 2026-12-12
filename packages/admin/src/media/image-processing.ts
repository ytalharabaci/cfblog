import {
  type CreateMediaInput,
  MEDIA_MIME,
  MEDIA_WIDTHS,
  mediaFileKey,
  type MediaFallback,
} from '@cfblog/core';
import type { CropTarget, Rect } from './crop.ts';

const QUALITY = 0.82;
const FALLBACK_MIME: Readonly<Record<MediaFallback, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
};

export interface ProcessedImage {
  readonly input: CreateMediaInput;
  /** Anahtar: depodaki yol. */
  readonly files: ReadonlyMap<string, Blob>;
}

/** Üretilecek genişlikler; küçük görsel büyütülmez. */
export function targetWidths(originalWidth: number): readonly number[] {
  const largest = Math.min(originalWidth, MEDIA_WIDTHS[MEDIA_WIDTHS.length - 1] ?? originalWidth);
  return [...new Set([...MEDIA_WIDTHS.filter((width) => width < largest), largest])];
}

export async function openImage(file: Blob, name = 'Dosya'): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch (error) {
    // Tarayıcılar SVG dosyasını doğrudan createImageBitmap ile açamaz; img üzerinden çizilir.
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(name)) {
      try {
        return await openSvg(file);
      } catch {
        // Aşağıdaki ortak hataya düşer.
      }
    }
    throw new Error(`"${name}" bir görsel olarak açılamadı.`, { cause: error });
  }
}

async function openSvg(file: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('SVG yüklenemedi.'));
      image.src = url;
    });
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Görseli tarayıcıda WebP'ye çevirir. Yeniden kodlama, dosyadaki konum bilgisini de siler. */
export async function processImage(file: File): Promise<ProcessedImage> {
  const bitmap = await openImage(file, file.name);
  try {
    const whole = { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
    return await encodeAll(bitmap, whole, targetWidths(bitmap.width), null, '');
  } finally {
    bitmap.close();
  }
}

/** Görselin bir parçasını hedefin ölçülerinde üretir. */
export function cropImage(
  bitmap: ImageBitmap,
  rect: Rect,
  { widths, fallback }: CropTarget,
  alt: string,
): Promise<ProcessedImage> {
  return encodeAll(bitmap, rect, widths, fallback, alt);
}

async function encodeAll(
  bitmap: ImageBitmap,
  rect: Rect,
  widths: readonly number[],
  fallback: MediaFallback | null,
  alt: string,
): Promise<ProcessedImage> {
  const baseKey = newBaseKey(new Date());
  const files = new Map<string, Blob>();
  const variants: { width: number; height: number }[] = [];
  for (const width of widths) {
    const height = Math.max(1, Math.round((rect.height * width) / rect.width));
    files.set(
      mediaFileKey(baseKey, width),
      await encode(draw(bitmap, rect, width, height), MEDIA_MIME),
    );
    variants.push({ width, height });
  }
  const largest = variants.at(-1);
  if (fallback && largest) {
    // JPEG saydamlık tutmaz; saydam yerler siyah değil beyaz olsun.
    const background = fallback === 'jpg' ? '#ffffff' : null;
    const canvas = draw(bitmap, rect, largest.width, largest.height, background);
    files.set(
      mediaFileKey(baseKey, largest.width, fallback),
      await encode(canvas, FALLBACK_MIME[fallback]),
    );
  }
  return { input: { baseKey, variants, alt, fallback }, files };
}

function draw(
  bitmap: ImageBitmap,
  rect: Rect,
  width: number,
  height: number,
  background: string | null = null,
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Tarayıcı görsel işleyemiyor.');
  if (background !== null) {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
  return canvas;
}

async function encode(canvas: OffscreenCanvas, type: string): Promise<Blob> {
  const blob = await canvas.convertToBlob({ type, quality: QUALITY });
  // Bazı tarayıcılar WebP yazamaz ve sessizce PNG üretir.
  if (blob.type !== type) {
    throw new Error('Bu tarayıcı WebP üretemiyor. Chrome, Edge veya Firefox kullanın.');
  }
  return blob;
}

function newBaseKey(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `media/${now.getUTCFullYear()}/${month}/${crypto.randomUUID()}`;
}
