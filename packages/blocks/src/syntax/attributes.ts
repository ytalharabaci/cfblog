/** `ad=değer ad="boşluklu değer"` */
export function parseAttributes(source: string): Readonly<Record<string, string>> {
  const attributes: Record<string, string> = {};
  for (const match of source.matchAll(/(?:^|\s)([a-z][a-z0-9_]*)=(?:"([^"]*)"|([^\s"]+))/g)) {
    const name = match[1];
    if (name !== undefined) attributes[name] ??= match[2] ?? match[3] ?? '';
  }
  return attributes;
}
