import type { Media } from '../entities/media.ts';

export interface MediaReader {
  getById(id: string): Promise<Media | null>;
}

export interface MediaWriter {
  insert(media: Media): Promise<void>;
  updateAlt(id: string, alt: string): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface MediaFileStore {
  exists(key: string): Promise<boolean>;
  delete(keys: readonly string[]): Promise<void>;
}
