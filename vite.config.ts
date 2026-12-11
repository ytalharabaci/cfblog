import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { bindings } from 'cf/config';
import { defineConfig } from 'vite';
import { islandsPlugin } from '@cfblog/islands/vite';
import { stateDir } from './scripts/dev-cloud/state-dir.ts';
import { DEV_CLOUD_URL, devCloud, devEnvironment } from './scripts/dev-cloud/index.ts';

export default defineConfig(({ command, isPreview }) => {
  const isDev = command === 'serve' && !isPreview;
  // Worker'ın yerel secret'ları ortam değişkenlerinden okunur.
  if (isDev) Object.assign(process.env, devEnvironment);

  return {
    plugins: [
      ...(isDev ? [devCloud()] : []),
      islandsPlugin(),
      react(),
      cloudflare({
        remoteBindings: false,
        // Seçtiği port Node.js'in yasakladığı bir porta denk gelip sunucuyu düşürebiliyor.
        inspectorPort: false,
        persistState: { path: stateDir },
        ...(isDev && {
          config: (config) => ({
            ...config,
            worker: {
              ...config.worker,
              env: { ...config.worker.env, CF_API_URL: bindings.text(DEV_CLOUD_URL) },
            },
          }),
        }),
      }),
    ],
    publicDir: false,
    // "localhost" Linux'ta yalnızca IPv6'ya bağlanabiliyor, yerel istekler sunucuyu bulamıyor.
    server: { host: '127.0.0.1' },
    build: { assetsDir: 'admin/assets' },
    environments: {
      client: { build: { rolldownOptions: { input: 'admin/index.html' } } },
    },
  };
});
