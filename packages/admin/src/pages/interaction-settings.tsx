import type { SiteSettings } from '@cfblog/core';
import { useState } from 'react';
import { Field } from '../ui/field.tsx';

interface InteractionSettingsProps {
  readonly form: SiteSettings;
  readonly onChange: <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => void;
}

export function InteractionSettings({ form, onChange }: InteractionSettingsProps) {
  // Yazarken boş satırlar silinmesin diye metin ayrı tutulur.
  const [words, setWords] = useState(form.blockedWords.join('\n'));
  const isOff = form.turnstileSiteKey === '';
  return (
    <section className="card">
      <h2>Yorum ve beğeni</h2>
      {isOff && (
        <p className="notice">
          Yorum ve beğeni şu an kapalı. Açmak için aşağıya Turnstile site anahtarını yazın.
        </p>
      )}
      <Field
        label="Turnstile site anahtarı"
        hint="Cloudflare panelindeki Turnstile sayfasından alınır. Botları engeller."
      >
        {(p) => (
          <input
            {...p}
            pattern="[\w\-]*"
            value={form.turnstileSiteKey}
            onChange={({ target }) => onChange('turnstileSiteKey', target.value.trim())}
          />
        )}
      </Field>
      <label className="check">
        <input
          type="checkbox"
          checked={form.commentsEnabled}
          onChange={({ target }) => onChange('commentsEnabled', target.checked)}
        />
        Yazılarda yorum açık
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.likesEnabled}
          onChange={({ target }) => onChange('likesEnabled', target.checked)}
        />
        Yazılarda beğeni açık
      </label>
      <Field label="Yorumlar kaç gün sonra kapansın?" hint="0 yazarsanız hiç kapanmaz.">
        {(p) => (
          <input
            {...p}
            type="number"
            min={0}
            max={3650}
            value={form.commentsCloseAfterDays}
            onChange={({ target }) => onChange('commentsCloseAfterDays', target.valueAsNumber || 0)}
          />
        )}
      </Field>
      <Field
        label="Yasaklı kelimeler"
        hint="Her satıra bir tane. Bunlarla başlayan kelime içeren yorum istenmeyenlere düşer."
      >
        {(p) => (
          <textarea
            {...p}
            rows={3}
            value={words}
            onChange={({ target }) => {
              setWords(target.value);
              onChange(
                'blockedWords',
                target.value
                  .split('\n')
                  .map((word) => word.trim())
                  .filter(Boolean),
              );
            }}
          />
        )}
      </Field>
      <Field label="Gizlilik sayfası" hint="Yorum formunda bağlantı verilir. Örnek: /gizlilik/">
        {(p) => (
          <input
            {...p}
            value={form.privacyUrl}
            onChange={({ target }) => onChange('privacyUrl', target.value.trim())}
          />
        )}
      </Field>
    </section>
  );
}
