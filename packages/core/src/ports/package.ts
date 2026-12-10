import type { PackageManifest, StoredPackage } from '../entities/package.ts';

export interface PackageReader {
  list(): Promise<readonly StoredPackage[]>;
  has(name: string, version: string): Promise<boolean>;
}

export interface PackageWriter {
  insert(manifest: PackageManifest, createdAt: string): Promise<void>;
  delete(name: string, version: string): Promise<void>;
}

export interface PackageFileStore {
  exists(name: string, version: string): Promise<boolean>;
  delete(name: string, version: string): Promise<void>;
}
