/** Satır başında blok başlatan işaretleri etkisizleştirir. */
export function escapeBlockStarts(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .replace(
          /^(\s*)(#{1,6}(?:\s|$)|[-+](?:\s|$)|-{2,}\s*$|=+\s*$|`{3}|~{3}|:::|::(?:youtube|embed)\{|@tab\s)/,
          '$1\\$2',
        )
        .replace(/^(\s*\d{1,9})([.)](?:\s|$))/, '$1\\$2'),
    )
    .join('\n');
}

/** İçerikteki en uzun ters tırnak dizisinden bir uzun çit. */
export function fenceFor(code: string): string {
  const longest = Math.max(0, ...Array.from(code.matchAll(/`+/g), ([run]) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}
