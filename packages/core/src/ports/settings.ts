import type { SiteSettings } from '../entities/settings.ts';

export interface SettingsReader {
  get(): Promise<SiteSettings>;
}

export interface SettingsWriter {
  save(settings: SiteSettings): Promise<void>;
}
