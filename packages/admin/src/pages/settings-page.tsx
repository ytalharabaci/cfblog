import type { MenuItem, SiteSettings } from '@cfblog/core';
import { type SubmitEvent, useState } from 'react';
import { container } from '../container.ts';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';
import { InteractionSettings } from './interaction-settings.tsx';
import { MenuEditor } from './menu-editor.tsx';

const load = async () => (await container.api.siteData()).settings;

const TIME_ZONES = Intl.supportedValuesOf('timeZone');

export function SettingsPage() {
  return (
    <>
      <div className="page-title">
        <h1>Ayarlar</h1>
      </div>
      <LoadView load={load}>{(settings) => <SettingsForm initial={settings} />}</LoadView>
    </>
  );
}

type Message = { readonly kind: 'success' | 'error'; readonly text: string };

function SettingsForm({ initial }: { readonly initial: SiteSettings }) {
  const [form, setForm] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);

  const set = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage(null);
  };
  const text = (key: 'title' | 'description' | 'authorName' | 'baseUrl' | 'mediaBaseUrl') => ({
    value: form[key],
    onChange: ({ target }: { target: { value: string } }) => set(key, target.value),
  });
  const setMenu = (name: string, items: readonly MenuItem[]) =>
    set('menus', { ...form.menus, [name]: [...items] });

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    try {
      setForm(await container.api.saveSettings(form));
      setMessage({
        kind: 'success',
        text: 'Kaydedildi. Sitede görünmesi için "Siteyi yayınla" düğmesini kullanın.',
      });
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    }
  };

  return (
    <form className="settings" onSubmit={(event) => void save(event)}>
      <section className="card">
        <h2>Site</h2>
        <Field label="Site adı">{(p) => <input {...p} required {...text('title')} />}</Field>
        <Field label="Açıklama">
          {(p) => <textarea {...p} rows={2} {...text('description')} />}
        </Field>
        <Field label="Görünen adınız" hint="Yazılarda ve beslemelerde görünür.">
          {(p) => <input {...p} autoComplete="name" {...text('authorName')} />}
        </Field>
        <Field label="Site adresi" hint="Örnek: https://ornek.com">
          {(p) => <input {...p} type="url" required {...text('baseUrl')} />}
        </Field>
        <Field
          label="Görsel adresi"
          hint="Görsellerin sunulduğu alan adı. Örnek: https://media.ornek.com"
        >
          {(p) => <input {...p} type="url" {...text('mediaBaseUrl')} />}
        </Field>
      </section>
      <section className="card">
        <h2>Dil ve zaman</h2>
        <Field label="Dil">
          {(p) => (
            <select
              {...p}
              value={form.language}
              onChange={({ target }) => set('language', target.value)}
            >
              {!['tr', 'en'].includes(form.language) && <option>{form.language}</option>}
              <option value="tr">Türkçe</option>
              <option value="en">English</option>
            </select>
          )}
        </Field>
        <Field label="Saat dilimi">
          {(p) => (
            <select
              {...p}
              value={form.timeZone}
              onChange={({ target }) => set('timeZone', target.value)}
            >
              {!TIME_ZONES.includes(form.timeZone) && <option>{form.timeZone}</option>}
              {TIME_ZONES.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Sayfa başına yazı">
          {(p) => (
            <input
              {...p}
              type="number"
              required
              min={1}
              max={50}
              value={form.postsPerPage || ''}
              onChange={({ target }) => set('postsPerPage', target.valueAsNumber || 0)}
            />
          )}
        </Field>
      </section>
      <InteractionSettings form={form} onChange={set} />
      <MenuEditor
        title="Üst menü"
        items={form.menus['header'] ?? []}
        onChange={(items) => setMenu('header', items)}
      />
      <MenuEditor
        title="Alt menü"
        items={form.menus['footer'] ?? []}
        onChange={(items) => setMenu('footer', items)}
      />
      {message && (
        <p
          className={`notice notice-${message.kind}`}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
      <button type="submit" className="primary">
        Ayarları kaydet
      </button>
    </form>
  );
}
