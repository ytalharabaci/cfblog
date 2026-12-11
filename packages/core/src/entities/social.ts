export interface SocialNetwork {
  readonly id: 'x' | 'bluesky' | 'github' | 'linkedin';
  readonly name: string;
  readonly hosts: readonly string[];
  /** Panelde örnek olarak gösterilir. */
  readonly example: string;
}

/** Simgesiyle gösterilen hesaplar. Başka adresler adıyla görünür. */
export const SOCIAL_NETWORKS: readonly SocialNetwork[] = [
  { id: 'x', name: 'X', hosts: ['x.com', 'twitter.com'], example: 'https://x.com/kullanici' },
  {
    id: 'bluesky',
    name: 'Bluesky',
    hosts: ['bsky.app'],
    example: 'https://bsky.app/profile/kullanici.bsky.social',
  },
  { id: 'github', name: 'GitHub', hosts: ['github.com'], example: 'https://github.com/kullanici' },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    hosts: ['linkedin.com'],
    example: 'https://www.linkedin.com/in/kullanici',
  },
];

export function socialNetworkOf(url: string): SocialNetwork | null {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  return SOCIAL_NETWORKS.find(({ hosts }) => hosts.includes(host)) ?? null;
}
