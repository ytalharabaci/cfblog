import type { Media } from '@cfblog/core';
import type { AdminApi } from '../api/admin-api.ts';
import { processImage } from './image-processing.ts';

export async function uploadImage(api: AdminApi, file: File): Promise<Media> {
  const { input, files } = await processImage(file);
  for (const [width, blob] of files) await api.uploadMediaFile(input.baseKey, width, blob);
  return api.createMedia(input);
}
