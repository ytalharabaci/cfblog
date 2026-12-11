import type { Media } from '@cfblog/core';
import type { AdminApi } from '../api/admin-api.ts';
import { type ProcessedImage, processImage } from './image-processing.ts';

export async function uploadImage(api: AdminApi, file: File): Promise<Media> {
  return uploadProcessed(api, await processImage(file));
}

export async function uploadProcessed(
  api: AdminApi,
  { input, files }: ProcessedImage,
): Promise<Media> {
  for (const [key, blob] of files) await api.uploadMediaFile(key, blob);
  return api.createMedia(input);
}
