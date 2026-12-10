const DATE = new Intl.DateTimeFormat('tr', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export const STATUS_LABELS = {
  draft: 'Taslak',
  scheduled: 'Zamanlanmış',
  published: 'Yayında',
  trashed: 'Çöp kutusunda',
} as const;
