import type { DeployKind, InstallInfo, Release, SiteManifest } from '../entities/deploy.ts';

/** Derlenen dosyalar. Anahtarlar başında `/` olmayan yollardır: `blog/merhaba/index.html`. */
export type SiteFiles = ReadonlyMap<string, string | Uint8Array<ArrayBuffer>>;

/** Yayına başlamadan önce tarayıcının bilmesi gerekenler. */
export interface DeployBase {
  readonly baseDeployId: string | null;
  readonly releaseId: string;
  readonly protectedFiles: SiteManifest;
  /** Kurulu Worker'ın binding'leri. */
  readonly bindings: readonly string[];
}

export interface DeployStart {
  readonly id: string;
  readonly kind: DeployKind;
  readonly baseDeployId: string | null;
  readonly filesChanged: number;
  readonly startedAt: string;
  /** Bu tarihten önce başlayıp bitmemiş yayınlar ölü sayılır. */
  readonly staleBefore: string;
}

export interface DeployLog {
  /** Son başarılı yayın. */
  latestId(): Promise<string | null>;
  /** Başka yayın sürüyorsa veya `baseDeployId` artık son yayın değilse `false` döner. */
  begin(start: DeployStart): Promise<boolean>;
  finish(id: string, finishedAt: string, error: string | null): Promise<void>;
}

export interface ReleaseReader {
  current(): Promise<Release | null>;
  install(): Promise<InstallInfo | null>;
}

export interface ReleaseWriter {
  writeRelease(release: Release): Promise<void>;
}

export interface ManifestReader {
  exists(deployId: string): Promise<boolean>;
}

export interface VersionUpload {
  readonly completionToken: string;
  readonly headers: string;
  readonly redirects: string;
}

export interface VersionDeployer {
  /** Kurulu Worker'ı yeni dosyalarla yükler, yayına almaz. Sürümün kimliğini döner. */
  upload(release: Release, upload: VersionUpload): Promise<string>;
  /** Yüklenmiş sürümü yayına alır. Hata verirse canlı site değişmemiştir. */
  activate(versionId: string): Promise<void>;
}
