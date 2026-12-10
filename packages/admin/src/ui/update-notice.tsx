import { CORE_VERSION } from '@cfblog/core';
import { z } from 'zod';
import { useLoad } from './use-load.ts';

const latestSchema = z.object({ version: z.string().regex(/^\d+\.\d+\.\d+$/) });

/** Yayımlanan son sürüm kuruludan yeniyse döner. */
async function findUpdate(): Promise<string | null> {
  const response = await fetch('https://registry.npmjs.org/cfblog/latest');
  if (!response.ok) return null;
  const { version } = latestSchema.parse(await response.json());
  const isNewer = version.localeCompare(CORE_VERSION, 'en', { numeric: true }) > 0;
  return isNewer ? version : null;
}

/** Denetlenemezse görünmez; güncelleme haberi paneli engellememeli. */
export function UpdateNotice() {
  const { state } = useLoad(findUpdate);
  if (state.status !== 'ready' || state.data === null) return null;
  return (
    <div className="notice" role="status">
      <p>
        cfblog {state.data} çıktı. Güncellemek için bilgisayarınızda şu komutu çalıştırın:{' '}
        <code>npx cfblog@latest update</code>
      </p>
    </div>
  );
}
