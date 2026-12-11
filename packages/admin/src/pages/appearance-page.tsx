import type { PackageManifest, PackageRef, SiteData, SiteSettings } from '@cfblog/core';
import { useEffect, useState } from 'react';
import { container } from '../container.ts';
import { builtInThemes, forgetPackage, loadPackage } from '../packages/package-loader.ts';
import { PackageSettings } from '../packages/package-settings.tsx';
import { PackageUpload } from '../packages/package-upload.tsx';
import { ThemePreview } from '../packages/theme-preview.tsx';
import { ConfirmDialog } from '../ui/dialog.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { followSiteColors } from '../ui/site-colors.ts';
import { errorMessage } from '../ui/use-load.ts';

interface Item {
  readonly ref: PackageRef;
  readonly manifest: PackageManifest;
}

interface AppearanceData {
  readonly site: SiteData;
  readonly themes: readonly Item[];
  readonly plugins: readonly Item[];
}

async function load(): Promise<AppearanceData> {
  const [site, stored, builtIn] = await Promise.all([
    container.api.siteData(),
    container.api.packages(),
    builtInThemes(),
  ]);
  const items = [
    ...builtIn.map(({ manifest }) => ({ manifest, ref: { name: manifest.name, version: null } })),
    ...stored.map(({ manifest }) => ({
      manifest,
      ref: { name: manifest.name, version: manifest.version },
    })),
  ];
  const ofType = (type: PackageManifest['type']) =>
    items.filter(({ manifest }) => manifest.type === type);
  return { site, themes: ofType('theme'), plugins: ofType('plugin') };
}

export function AppearancePage() {
  return (
    <>
      <div className="page-title">
        <h1>Görünüm</h1>
      </div>
      <LoadView load={load}>{(data, reload) => <Packages data={data} reload={reload} />}</LoadView>
    </>
  );
}

const same = (a: PackageRef, b: PackageRef) => a.name === b.name && a.version === b.version;

type Open = { readonly kind: 'settings' | 'delete' | 'preview'; readonly item: Item };

function Packages({
  data,
  reload,
}: {
  readonly data: AppearanceData;
  readonly reload: () => void;
}) {
  const { site, themes, plugins } = data;
  // Kaydedince sayfa yeniden yüklenmez; liste yerinde güncellenir.
  const [settings, setSettings] = useState(site.settings);
  const [media, setMedia] = useState(site.media);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [open, setOpen] = useState<Open | null>(null);

  const run = async (work: () => Promise<void>, success: string) => {
    setNotice(null);
    try {
      await work();
      setNotice({ kind: 'success', text: success });
    } catch (e) {
      setNotice({ kind: 'error', text: errorMessage(e) });
    }
  };
  const save = (change: (current: SiteSettings) => Partial<SiteSettings>) =>
    run(async () => {
      // Başka bir sekmede değişen ayarların üzerine yazılmasın.
      const current = await container.api.settings();
      const saved = await container.api.saveSettings({ ...current, ...change(current) });
      setSettings(saved);
      followSiteColors(saved).catch(() => undefined);
    }, 'Kaydedildi. Sitede görünmesi için "Siteyi yayınla" düğmesini kullanın.');
  const remove = ({ ref: { name, version } }: Item) =>
    run(async () => {
      if (version === null) return;
      await container.api.deletePackage(name, version);
      forgetPackage({ name, version });
      reload();
    }, 'Paket silindi.');

  const isOn = ({ ref, manifest }: Item) =>
    manifest.type === 'theme'
      ? same(settings.theme, ref)
      : settings.plugins.some((plugin) => same(plugin, ref));
  const turnOn = ({ ref, manifest }: Item) =>
    save(({ plugins: active }) =>
      manifest.type === 'theme'
        ? { theme: ref }
        : // Bir eklentinin aynı anda tek sürümü açık olabilir.
          { plugins: [...active.filter(({ name }) => name !== ref.name), ref] },
    );
  const turnOff = ({ ref }: Item) =>
    save(({ plugins: active }) => ({ plugins: active.filter((plugin) => !same(plugin, ref)) }));

  const card = (item: Item) => (
    <PackageCard
      key={`${item.ref.name}@${item.ref.version ?? ''}`}
      item={item}
      isOn={isOn(item)}
      onTurnOn={() => void turnOn(item)}
      onTurnOff={() => void turnOff(item)}
      onOpen={(kind) => setOpen({ kind, item })}
    />
  );
  return (
    <>
      {notice && (
        <p
          className={`notice notice-${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
      <h2>Temalar</h2>
      <ul className="package-grid">{themes.map(card)}</ul>
      <h2>Eklentiler</h2>
      {plugins.length === 0 && <p className="empty">Henüz eklenti yüklenmemiş.</p>}
      <ul className="package-grid">{plugins.map(card)}</ul>
      <PackageUpload onUploaded={reload} />

      {open?.kind === 'preview' && (
        <ThemePreview
          data={{ ...site, media, settings: { ...settings, theme: open.item.ref } }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'settings' && (
        <PackageSettings
          manifest={open.item.manifest}
          initial={settings.packageSettings[open.item.ref.name] ?? {}}
          media={media}
          onUploaded={(item) => setMedia([...media, item])}
          onClose={() => setOpen(null)}
          onSave={(values) => {
            const { name } = open.item.ref;
            setOpen(null);
            void save(({ packageSettings }) => ({
              packageSettings: { ...packageSettings, [name]: { ...values } },
            }));
          }}
        />
      )}
      {open?.kind === 'delete' && (
        <ConfirmDialog
          title="Paketi sil"
          message={`"${open.item.manifest.title || open.item.ref.name}" kalıcı olarak silinir.`}
          confirmLabel="Sil"
          onConfirm={() => void remove(open.item)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

interface PackageCardProps {
  readonly item: Item;
  readonly isOn: boolean;
  readonly onTurnOn: () => void;
  readonly onTurnOff: () => void;
  readonly onOpen: (kind: Open['kind']) => void;
}

function PackageCard({ item, isOn, onTurnOn, onTurnOff, onOpen }: PackageCardProps) {
  const { manifest, ref } = item;
  const isTheme = manifest.type === 'theme';
  const title = manifest.title || manifest.name;
  const details = [
    ref.version === null ? 'Dahili' : `Sürüm ${manifest.version}`,
    ...(manifest.author ? [manifest.author] : []),
  ];
  return (
    <li className="card package-card">
      {ref.version !== null && <Screenshot item={item} />}
      <h3>
        {title}{' '}
        {isOn && <span className="badge badge-published">{isTheme ? 'Etkin' : 'Açık'}</span>}
      </h3>
      {manifest.description && <p>{manifest.description}</p>}
      <p className="hint">{details.join(' · ')}</p>
      <div className="actions" role="group" aria-label={title}>
        {!isOn && (
          <button type="button" className="primary" onClick={onTurnOn}>
            {isTheme ? 'Etkinleştir' : 'Aç'}
          </button>
        )}
        {isOn && !isTheme && (
          <button type="button" onClick={onTurnOff}>
            Kapat
          </button>
        )}
        {isTheme && (
          <button type="button" onClick={() => onOpen('preview')}>
            Önizle
          </button>
        )}
        {Object.keys(manifest.settings).length > 0 && (
          <button type="button" onClick={() => onOpen('settings')}>
            Ayarlar
          </button>
        )}
        {ref.version !== null && !isOn && (
          <button type="button" className="danger" onClick={() => onOpen('delete')}>
            Sil
          </button>
        )}
      </div>
    </li>
  );
}

function Screenshot({ item: { ref } }: { readonly item: Item }) {
  const { name, version } = ref;
  const [url, setUrl] = useState('');
  useEffect(() => {
    let created = '';
    let active = true;
    loadPackage({ name, version }).then(
      ({ screenshot }) => {
        if (!active || !screenshot) return;
        created = URL.createObjectURL(new Blob([screenshot], { type: 'image/webp' }));
        setUrl(created);
      },
      // Görsel yalnızca süstür; bozuk paket yayınlarken hata verir.
      () => undefined,
    );
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [name, version]);
  return url ? <img src={url} alt="" /> : null;
}
