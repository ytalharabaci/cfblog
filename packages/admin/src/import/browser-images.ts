import { canCrop, COVER_CROP, cropRect, INITIAL_CROP } from '../media/crop.ts';
import { cropImage, openImage, processImage } from '../media/image-processing.ts';
import type { ImageProcessor } from './import-posts.ts';

const MAX_ALT_LENGTH = 1000;

export const browserImages: ImageProcessor = {
  async image({ path, file }, alt) {
    const { input, files } = await processImage(new File([file], path));
    return { files, input: { ...input, alt: alt.slice(0, MAX_ALT_LENGTH) } };
  },
  async cover({ path, file }, alt) {
    const bitmap = await openImage(file, path);
    try {
      if (!canCrop(bitmap, COVER_CROP)) {
        throw new Error(
          `Kapak eklenmedi, en az ${COVER_CROP.width} × ${COVER_CROP.height} px olmalı.`,
        );
      }
      const rect = cropRect(bitmap, COVER_CROP, INITIAL_CROP);
      return await cropImage(bitmap, rect, COVER_CROP, alt.slice(0, MAX_ALT_LENGTH));
    } finally {
      bitmap.close();
    }
  },
};
