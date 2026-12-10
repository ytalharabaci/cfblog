import { type CreateMediaInput, MEDIA_MIME, MEDIA_WIDTHS } from '@cfblog/core';

const QUALITY = 0.82;

export interface ProcessedImage {
  readonly input: CreateMediaInput;
  readonly files: ReadonlyMap<number, Blob>;
}

/** Üretilecek genişlikler; küçük görsel büyütülmez. */
export function targetWidths(originalWidth: number): readonly number[] {
  const largest = Math.min(originalWidth, MEDIA_WIDTHS[MEDIA_WIDTHS.length - 1] ?? originalWidth);
  return [...new Set([...MEDIA_WIDTHS.filter((width) => width < largest), largest])];
}

/** Görseli tarayıcıda WebP'ye çevirir. Yeniden kodlama, dosyadaki konum bilgisini de siler. */
export async function processImage(file: File): Promise<ProcessedImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (error) {
    throw new Error(`"${file.name}" bir görsel olarak açılamadı.`, { cause: error });
  }
  try {
    const files = new Map<number, Blob>();
    const variants: { width: number; height: number }[] = [];
    for (const width of targetWidths(bitmap.width)) {
      const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
      files.set(width, await encode(bitmap, width, height));
      variants.push({ width, height });
    }
    return { input: { baseKey: newBaseKey(new Date()), variants, alt: '' }, files };
  } finally {
    bitmap.close();
  }
}

async function encode(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Tarayıcı görsel işleyemiyor.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: MEDIA_MIME, quality: QUALITY });
  // Bazı tarayıcılar WebP yazamaz ve sessizce PNG üretir.
  if (blob.type !== MEDIA_MIME) {
    throw new Error('Bu tarayıcı WebP üretemiyor. Chrome, Edge veya Firefox kullanın.');
  }
  return blob;
}

function newBaseKey(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `media/${now.getUTCFullYear()}/${month}/${crypto.randomUUID()}`;
}
