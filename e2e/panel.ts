import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { createServer } from 'vite';

export interface Panel {
  readonly browser: Browser;
  readonly admin: string;
  readonly close: () => Promise<void>;
}

/** Boş bir kurulumu ve onu kullanacak tarayıcıyı başlatır. */
export async function startPanel(): Promise<Panel> {
  // Yapılandırma yüklenmeden önce: geliştirme verisine dokunulmasın.
  process.env['CFBLOG_STATE_DIR'] = '.cloudflare/e2e';
  const { root, stateDir } = await import('../scripts/dev-cloud/state-dir.ts');
  rmSync(stateDir, { recursive: true, force: true });

  const tsx = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  execFileSync(process.execPath, [tsx, 'scripts/dev-cloud/seed.ts'], {
    cwd: root,
    stdio: 'inherit',
  });

  const server = await createServer({ root, logLevel: 'warn', server: { port: 5199 } });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome' });
  return {
    browser,
    admin: `${server.resolvedUrls?.local[0] ?? ''}admin/`,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
