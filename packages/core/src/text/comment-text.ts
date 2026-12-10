export interface CommentSegment {
  readonly text: string;
  /** Bağlantıysa adresi. */
  readonly url?: string;
}
export type CommentParagraph = readonly CommentSegment[];

// Cümle sonundaki noktalama adrese dahil edilmez.
const URL_PATTERN = /https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]}]/g;

/** Düz metin yorumu paragraflara ve bağlantılara ayırır. HTML üretmez. */
export function parseCommentText(text: string): readonly CommentParagraph[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map(toSegments);
}

function toSegments(paragraph: string): CommentParagraph {
  const segments: CommentSegment[] = [];
  let position = 0;
  for (const match of paragraph.matchAll(URL_PATTERN)) {
    const [url] = match;
    if (match.index > position) segments.push({ text: paragraph.slice(position, match.index) });
    segments.push({ text: url, url });
    position = match.index + url.length;
  }
  if (position < paragraph.length) segments.push({ text: paragraph.slice(position) });
  return segments;
}
