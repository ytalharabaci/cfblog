import type { Post, Term } from '@cfblog/core';
import { COVER_CROP } from '../media/crop.ts';
import { CroppedImageField } from '../media/cropped-image-field.tsx';
import type { MediaIndex } from '../media/media-index.ts';
import { Field } from '../ui/field.tsx';
import type { DraftForm } from './draft-session.ts';
import { InteractionFields } from './interaction-fields.tsx';
import { SeriesFields } from './series-fields.tsx';
import { TermPicker } from './term-picker.tsx';

interface PostSettingsProps {
  readonly id: string;
  readonly isOpen: boolean;
  readonly post: Post;
  readonly form: DraftForm;
  readonly terms: readonly Term[];
  readonly media: MediaIndex;
  readonly disabled: boolean;
  readonly onEdit: (changes: Partial<DraftForm>) => void;
  readonly onUnpublish: () => void;
  readonly onTrash: () => void;
  readonly onClose: () => void;
}

/** Adres, özet, kapak, kategoriler… Geniş ekranda yazının yanında, dar ekranda üstünde açılır. */
export function PostSettings(props: PostSettingsProps) {
  const { id, isOpen, post, form, terms, media, disabled, onEdit } = props;
  const isPublished = post.status === 'published';
  return (
    <aside id={id} className="card post-settings" aria-label="Yazı ayarları" hidden={!isOpen}>
      <div className="post-settings-head">
        <h2>Yazı ayarları</h2>
        <button type="button" onClick={props.onClose}>
          Gizle
        </button>
      </div>
      <Field label="Adres" hint="Yayındayken değişirse eski adres yenisine yönlendirilir.">
        {(field) => (
          <input
            {...field}
            value={form.slug}
            onChange={({ target }) => onEdit({ slug: target.value })}
          />
        )}
      </Field>
      <Field label="Özet" hint="Boş bırakılırsa yazının başından alınır.">
        {(field) => (
          <textarea
            {...field}
            rows={4}
            maxLength={1000}
            value={form.excerpt}
            onChange={({ target }) => onEdit({ excerpt: target.value })}
          />
        )}
      </Field>
      <CroppedImageField
        label="Kapak görseli"
        hint="1200 × 630 px. WhatsApp ve sosyal medyada da bu görsel görünür."
        target={COVER_CROP}
        withAlt
        value={media.get(form.coverMediaId)}
        onChange={(cover) => {
          if (cover) media.add(cover);
          onEdit({ coverMediaId: cover?.id ?? null });
        }}
      />
      {post.type === 'post' && (
        <>
          <TermPicker
            terms={terms}
            selected={form.termIds}
            onChange={(termIds) => onEdit({ termIds })}
          />
          <SeriesFields
            postId={post.id}
            value={form.series}
            onChange={(series) => onEdit({ series })}
          />
        </>
      )}
      <InteractionFields
        value={form}
        inheritLabel={post.type === 'post' ? 'Site ayarı' : 'Kapalı (sayfa)'}
        onChange={onEdit}
      />
      {(isPublished || post.status === 'scheduled') && (
        <button type="button" disabled={disabled} onClick={props.onUnpublish}>
          {isPublished ? 'Yayından kaldır' : 'Zamanlamayı iptal et'}
        </button>
      )}
      {post.status !== 'trashed' && (
        <button type="button" className="danger" disabled={disabled} onClick={props.onTrash}>
          Çöpe taşı
        </button>
      )}
    </aside>
  );
}
