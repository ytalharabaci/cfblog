import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { InstallInfo, Release } from '@cfblog/core';
import { DEV_CLOUD_URL } from './index.ts';
import { devCloudDir, root, stateDir } from './state-dir.ts';

const CF = join(root, 'node_modules', 'cf', 'bin', 'cf');

/** Gerçekte kurulum aracının yazdığı kayıt. Panel yerelde Vite'tan geldiği için dosyası yok. */
const release: Release = {
  id: 'dev',
  version: '0.0.0',
  bundleKey: 'system/worker/dev/index.js',
  mainModule: 'index.js',
  compatibilityDate: '2026-11-01',
  runWorkerFirst: ['/api/*', '/admin/api/*'],
  bindings: ['DB', 'BUCKET', 'MEDIA'],
  files: {},
};

const install: InstallInfo = {
  baseUrl: DEV_CLOUD_URL,
  mediaBaseUrl: DEV_CLOUD_URL,
  turnstileSiteKey: '',
};

mkdirSync(devCloudDir, { recursive: true });
put('system/release.json', JSON.stringify(release));
put('system/install.json', JSON.stringify(install));
put(release.bundleKey, 'export default {};');

/** Yerel R2'ye yazar; hesaba bağlanmaz. */
function put(key: string, content: string): void {
  const file = join(devCloudDir, 'seed.tmp');
  writeFileSync(file, content);
  const args = ['r2', 'objects', 'put', key, '--bucket-name', 'cfblog', '--file', file];
  execFileSync(process.execPath, [CF, ...args, '--local', '--persist-to', stateDir, '--quiet'], {
    cwd: root,
    stdio: 'pipe',
  });
}
