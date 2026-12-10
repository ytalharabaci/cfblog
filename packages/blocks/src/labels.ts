const tr = {
  not: 'Not',
  ipucu: 'İpucu',
  uyari: 'Uyarı',
  tehlike: 'Tehlike',
  details: 'Ayrıntılar',
  copy: 'Kopyala',
  copied: 'Kopyalandı',
  wrap: 'Satırları sığdır',
  diagram: 'Diyagram',
  zoom: 'Büyüt',
  close: 'Kapat',
  play: 'Videoyu oynat',
  video: 'Video',
  footnotes: 'Dipnotlar',
  footnote: 'Dipnot {n}',
  back: 'Metne dön {n}',
};

const en: typeof tr = {
  not: 'Note',
  ipucu: 'Tip',
  uyari: 'Warning',
  tehlike: 'Danger',
  details: 'Details',
  copy: 'Copy',
  copied: 'Copied',
  wrap: 'Wrap lines',
  diagram: 'Diagram',
  zoom: 'Enlarge',
  close: 'Close',
  play: 'Play video',
  video: 'Video',
  footnotes: 'Footnotes',
  footnote: 'Footnote {n}',
  back: 'Back to text {n}',
};

export type BlockLabels = Readonly<typeof tr>;

export function blockLabels(language: string): BlockLabels {
  return language.toLowerCase().startsWith('tr') ? tr : en;
}
