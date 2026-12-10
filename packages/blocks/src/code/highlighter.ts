export interface HighlightedToken {
  readonly text: string;
  /** Renkler stil dosyasındadır, çünkü sitenin CSP'si satır içi stile izin vermez. */
  readonly className: string | null;
}

export type HighlightedLine = readonly HighlightedToken[];

/** Dil bilinmiyorsa `null` döner; kod düz metin olarak gösterilir. */
export type Highlighter = (
  code: string,
  language: string,
) => Promise<readonly HighlightedLine[] | null>;
