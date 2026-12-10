import type { CreatedWebhook } from '@cfblog/core';
import { useState } from 'react';
import { container } from '../container.ts';
import { Dialog } from '../ui/dialog.tsx';
import { Field } from '../ui/field.tsx';
import { LoadView } from '../ui/load-view.tsx';
import { errorMessage } from '../ui/use-load.ts';

const load = () => container.api.webhooks();

/** Yeni yorum ve yayın gibi olayların bildirileceği adresler. */
export function WebhookSettings() {
  return (
    <section className="card settings">
      <h2>Webhook</h2>
      <p className="hint">
        Yeni yorum gelince, site yayınlanınca veya zamanlanmış yazı yayınlanamayınca bu adreslere
        imzalı bir bildirim gönderilir.
      </p>
      <LoadView load={load}>
        {(webhooks, reload) => <Webhooks webhooks={webhooks} reload={reload} />}
      </LoadView>
    </section>
  );
}

interface WebhooksProps {
  readonly webhooks: Awaited<ReturnType<typeof load>>;
  readonly reload: () => void;
}

function Webhooks({ webhooks, reload }: WebhooksProps) {
  const [url, setUrl] = useState('');
  const [created, setCreated] = useState<CreatedWebhook | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const run = async (work: () => Promise<void>, success = '') => {
    setNotice(null);
    try {
      await work();
      if (success) setNotice({ kind: 'success', text: success });
    } catch (e) {
      setNotice({ kind: 'error', text: errorMessage(e) });
    }
  };

  return (
    <>
      <ul className="list">
        {webhooks.map((webhook) => (
          <li key={webhook.id}>
            <span>{webhook.url}</span>
            <button
              type="button"
              onClick={() =>
                void run(() => container.api.testWebhook(webhook.id), 'Deneme bildirimi ulaştı.')
              }
            >
              Deneme gönder
            </button>
            <button
              type="button"
              className="danger"
              onClick={() =>
                void run(async () => {
                  await container.api.deleteWebhook(webhook.id);
                  reload();
                })
              }
            >
              Sil
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => setCreated(await container.api.createWebhook(url)));
        }}
      >
        <Field label="Yeni webhook adresi" hint="https:// ile başlamalı.">
          {(props) => (
            <input
              {...props}
              type="url"
              required
              pattern="https://.+"
              value={url}
              onChange={({ target }) => setUrl(target.value)}
            />
          )}
        </Field>
        <button type="submit">Webhook ekle</button>
      </form>
      {notice && (
        <p
          className={`notice notice-${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
      {created && (
        <Dialog
          title="İmza anahtarı"
          onClose={() => {
            setCreated(null);
            setUrl('');
            reload();
          }}
        >
          <p>Bildirimlerin sizden geldiğini doğrulamak için saklayın; bir daha gösterilmez.</p>
          <p>
            <code className="secret">{created.secret}</code>
          </p>
        </Dialog>
      )}
    </>
  );
}
