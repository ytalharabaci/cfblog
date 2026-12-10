import { postPath, type SiteSettings } from '@cfblog/core';
import { type SubmitEvent, useState } from 'react';
import { container } from '../container.ts';
import { builtInThemes } from '../packages/package-loader.ts';
import { usePublishing } from '../publish/publish-context.ts';
import { navigate } from '../router.ts';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { LocaleFields } from '../ui/locale-fields.tsx';
import { errorMessage } from '../ui/use-load.ts';
import { firstContent } from './first-content.ts';

interface SetupData {
  readonly settings: SiteSettings;
  readonly themes: readonly { readonly name: string; readonly title: string }[];
}

async function load(): Promise<SetupData> {
  const [{ install }, settings, themes] = await Promise.all([
    container.api.setup(),
    container.api.settings(),
    builtInThemes(),
  ]);
  return {
    settings: {
      ...settings,
      ...(install ?? { baseUrl: location.origin }),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    themes: themes.map(({ manifest: { name, title } }) => ({ name, title })),
  };
}

/** Kurulumdan sonraki ilk ekran: blogu adlandırır, örnek içeriği ekler ve yayınlar. */
export function SetupPage() {
  return (
    <>
      <div className="page-title">
        <h1>Blogunuzu oluşturun</h1>
      </div>
      <LoadView load={load}>{(data) => <SetupForm {...data} />}</LoadView>
    </>
  );
}

function SetupForm({ settings, themes }: SetupData) {
  const [form, setForm] = useState({ ...settings, title: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { busy, publish } = usePublishing();

  const set = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await saveSite(form);
      if (await publish('rebuild')) navigate('/posts');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="settings" onSubmit={(event) => void submit(event)}>
      <section className="card">
        <Field label="Site adı">
          {(p) => (
            <input
              {...p}
              required
              value={form.title}
              onChange={({ target }) => set('title', target.value)}
            />
          )}
        </Field>
        <Field label="Görünen adınız" hint="Yazılarda görünür. Boş bırakabilirsiniz.">
          {(p) => (
            <input
              {...p}
              autoComplete="name"
              value={form.authorName}
              onChange={({ target }) => set('authorName', target.value)}
            />
          )}
        </Field>
        <LocaleFields value={form} onChange={set} />
        <Field label="Tema">
          {(p) => (
            <select
              {...p}
              value={form.theme.name}
              onChange={({ target }) => set('theme', { name: target.value, version: null })}
            >
              {themes.map(({ name, title }) => (
                <option key={name} value={name}>
                  {title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <p className="hint">Hepsini sonra değiştirebilirsiniz.</p>
      </section>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy || saving}>
        Blogu oluştur
      </button>
    </form>
  );
}

/** Yarıda kalıp tekrarlanırsa içerik çoğalmaz. */
async function saveSite(settings: SiteSettings): Promise<void> {
  const { api } = container;
  const { post, privacy } = firstContent(settings.language);
  for (const [type, content] of [
    ['post', post],
    ['page', privacy],
  ] as const) {
    const { items } = await api.listPosts({ type, status: null });
    if (items.length === 0) await api.createPost({ ...content, type, status: 'published' });
  }
  const privacyUrl = postPath({ type: 'page', slug: privacy.slug ?? '' });
  await api.saveSettings({ ...settings, privacyUrl });
}
