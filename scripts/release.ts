import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORE_VERSION, siteSettingsSchema } from '@cfblog/core';
import { headersFile } from '@cfblog/renderer';
import { build, createBuilder } from 'vite';
import { root } from './dev-cloud/state-dir.ts';

// npm'e yüklenecek paketi hazırlar; yüklemez.

const target = join(root, 'packages', 'cli', 'release');
const files = join(target, 'files');
const output = join(root, '.cloudflare', 'output', 'v1', 'workers', 'default');

mkdirSync(target, { recursive: true });
// Klasörün kendisi silinmez: içinde terminal açıksa Windows izin vermez.
for (const name of readdirSync(target)) {
  rmSync(join(target, name), { recursive: true, force: true });
}
mkdirSync(files, { recursive: true });

// Eski bir derleme pakete karışmasın.
rmSync(output, { recursive: true, force: true });
// Worker ile paneli birlikte derler; `build` yalnızca paneli derlerdi.
await (await createBuilder({ root, logLevel: 'error' })).buildApp();
const modules = readdirSync(join(output, 'bundle'));
if (modules.join() !== 'index.js') {
  throw new Error(`Worker tek dosya olmalı: ${modules.join(', ')}`);
}
cpSync(join(output, 'bundle', 'index.js'), join(files, 'worker.js'));
cpSync(join(output, 'worker.config.json'), join(files, 'worker.config.json'));
// Panelden bu pakete geçebilen en eski sürüm. Yeni bir Cloudflare kaynağı, cron veya panelin
// yapamadığı başka bir adım gerektiren sürümde, o sürümün numarasına yükseltilir.
writeFileSync(join(files, 'update.json'), JSON.stringify({ panelFrom: '0.1.2' }));
cpSync(join(output, 'assets'), join(files, 'panel'), { recursive: true });
writeFileSync(join(files, 'headers.txt'), await headersFile(siteSettingsSchema.parse({})));

await build({
  root,
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'packages/cli/src/main.ts',
    outDir: target,
    emptyOutDir: false,
    target: 'node22',
    rolldownOptions: {
      output: { entryFileNames: 'cfblog.js', banner: '#!/usr/bin/env node' },
    },
  },
});

interface Manifest {
  readonly license: string;
  readonly engines: Readonly<Record<string, string>>;
  readonly dependencies: Readonly<Record<string, string>>;
}
const readManifest = (path: string) =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as Manifest;
const { license, engines } = readManifest('package.json');
// Panel, güncelleme kutusundaki açıklamayı npm kaydındaki bu alandan okur.
const releaseNotes = JSON.parse(
  readFileSync(join(root, 'packages/cli/release-notes.json'), 'utf8'),
) as readonly { readonly version: string; readonly notes: readonly string[] }[];
if (releaseNotes[0]?.version !== CORE_VERSION) {
  throw new Error(`packages/cli/release-notes.json dosyasına ${CORE_VERSION} notlarını ekleyin.`);
}
const { cf } = readManifest('packages/cli/package.json').dependencies;
const manifest = {
  name: 'cfblog',
  version: CORE_VERSION,
  description: 'Cloudflare üzerinde çalışan statik blog ve CMS',
  license,
  type: 'module',
  repository: { type: 'git', url: 'git+https://github.com/ytalharabaci/cfblog.git' },
  bin: { cfblog: 'cfblog.js' },
  files: ['cfblog.js', 'files'],
  engines,
  dependencies: { cf },
  releaseNotes,
};
writeFileSync(join(target, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
cpSync(join(root, 'LICENSE'), join(target, 'LICENSE'));
cpSync(join(root, 'docs', 'kurulum.md'), join(target, 'README.md'));

execFileSync('npm pack --pack-destination .', { cwd: target, shell: true, stdio: 'pipe' });
console.log(`Hazır: packages/cli/release/cfblog-${CORE_VERSION}.tgz`);
