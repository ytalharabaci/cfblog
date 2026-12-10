import type { Media } from '@cfblog/core';
import { mediaPreviewUrl } from '../api/admin-api.ts';
import { formatDate } from '../ui/format.ts';

interface MediaGridProps {
  readonly media: readonly Media[];
  readonly actionLabel: string;
  readonly onAction: (media: Media) => void;
  readonly emptyText: string;
}

export function MediaGrid({ media, actionLabel, onAction, emptyText }: MediaGridProps) {
  if (media.length === 0) return <p className="empty">{emptyText}</p>;
  return (
    <ul className="media-grid">
      {media.map((item) => {
        const name = item.alt || formatDate(item.createdAt);
        return (
          <li key={item.id}>
            <img
              src={mediaPreviewUrl(item)}
              alt={item.alt}
              width={item.width}
              height={item.height}
              loading="lazy"
            />
            <button
              type="button"
              aria-label={`${actionLabel}: ${name}`}
              onClick={() => onAction(item)}
            >
              {actionLabel}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
