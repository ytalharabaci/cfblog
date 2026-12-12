import {
  CORE_VERSION,
  type Media,
  type MenuItem,
  type PostSummary,
  type SiteSettings,
} from '@cfblog/core';
import { type SubmitEvent, useState } from 'react';
import { container } from '../container.ts';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { TimeZoneField } from '../ui/time-zone-field.tsx';
import { errorMessage } from '../ui/use-load.ts';
import { IdentitySettings } from './identity-settings.tsx';
import { InteractionSettings } from './interaction-settings.tsx';
import { MenuEditor } from './menu-editor.tsx';
import { WebhookSettings } from './webhook-settings.tsx';

async function load() {
  const [{ settings, media }, posts] = await Promise.all([
    container.api.siteData(),
    container.api.allPublished(),
  ]);
  return { settings, media, posts };
}

export function SettingsPage() {
  return (
    <>
      <div className="page-title">
        <h1>Ayarlar</h1>
      </div>
      <LoadView load={load}>{(data) => <SettingsForm {...data} />}</LoadView>
      <WebhookSettings />
      <p className="hint">cfblog {CORE_VERSION}</p>
    </>
  );
}

type Message = { readonly kind: 'success' | 'error'; readonly text: string };

interface SettingsFormProps {
  readonly settings: SiteSettings;
  readonly media: readonly Media[];
  readonly posts: readonly PostSummary[];
}

function SettingsForm({ settings, media, posts }: SettingsFormProps) {
  const [form, setForm] = useState(settings);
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
      // Görünüm ve kategoriler ekranından değişen ayarların üzerine yazılmasın.
      const { theme, plugins, packageSettings, hiddenHomeCategoryIds } =
        await container.api.settings();
      const saved = { ...form, theme, plugins, packageSettings, hiddenHomeCategoryIds };
      setForm(await container.api.saveSettings(saved));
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
        <h2>Zaman ve ana sayfa</h2>
        <TimeZoneField value={form.timeZone} onChange={(zone) => set('timeZone', zone)} />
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
        <Field label="Öne çıkan yazı" hint="Ana sayfada en başta durur.">
          {(p) => (
            <select
              {...p}
              value={form.featuredPostId}
              onChange={({ target }) => set('featuredPostId', target.value)}
            >
              <option value="">Yok</option>
              {posts.map(({ id, title }) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          )}
        </Field>
      </section>
      <IdentitySettings form={form} media={media} onChange={set} />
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
