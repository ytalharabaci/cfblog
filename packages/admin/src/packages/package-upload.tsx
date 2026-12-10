import type { SitePackage } from '@cfblog/renderer';
import { useState } from 'react';
import { container } from '../container.ts';
import { ConfirmDialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { errorMessage } from '../ui/use-load.ts';

interface Pending {
  readonly file: File;
  readonly pkg: SitePackage;
}

export function PackageUpload({ onUploaded }: { readonly onUploaded: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Script içeren paket, yüklenmeden önce onay ister. */
  const [pending, setPending] = useState<Pending | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const upload = async ({ file, pkg }: Pending) => {
    await container.api.uploadPackage(pkg.manifest, file);
    onUploaded();
  };
  const choose = (file: File) =>
    run(async () => {
      const { hasScripts, readPackage } = await import('./read-package.ts');
      const pkg = readPackage(new Uint8Array(await file.arrayBuffer()));
      if (hasScripts(pkg)) setPending({ file, pkg });
      else await upload({ file, pkg });
    });

  return (
    <section className="card">
      <Field label="Tema veya eklenti yükle" hint="cfblog paketi, .zip olarak.">
        {(props) => (
          <input
            {...props}
            type="file"
            accept=".zip,application/zip"
            disabled={busy}
            onChange={({ target }) => {
              const file = target.files?.[0];
              if (file) void choose(file);
              target.value = '';
            }}
          />
        )}
      </Field>
      <p role="status">{busy ? 'Yükleniyor…' : ''}</p>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <ConfirmDialog
          title="Paket script içeriyor"
          message={`"${pending.pkg.manifest.name}" paketinin scriptleri sitenizi ziyaret edenlerin tarayıcısında çalışır. Yalnızca güvendiğiniz bir kaynaktan geldiyse yükleyin.`}
          confirmLabel="Yine de yükle"
          onConfirm={() => void run(() => upload(pending))}
          onClose={() => setPending(null)}
        />
      )}
    </section>
  );
}
