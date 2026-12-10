import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');

/** Yerel veritabanı ve dosyalar. Uçtan uca test, geliştirme verisine dokunmamak için değiştirir. */
export const stateDir = join(ROOT, process.env['CFBLOG_STATE_DIR'] ?? '.cloudflare/state');
export const devCloudDir = join(stateDir, 'dev-cloud');
export const root = ROOT;
