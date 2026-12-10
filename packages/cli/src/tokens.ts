import { type CloudflareAccount, CliError } from './account.ts';
import type { Prompter } from './prompter.ts';
import type { Web } from './web.ts';

const API = 'https://api.cloudflare.com/client/v4';
const ATTEMPTS = 3;

interface TokenKind {
  readonly title: string;
  readonly permission: string;
  readonly key: string;
  readonly access: 'edit' | 'read';
  readonly isOptional: boolean;
  check(web: Web, accountId: string, token: string): Promise<Response>;
}

export const DEPLOY_TOKEN: TokenKind = {
  title: 'Yayınlama',
  permission: 'Workers Scripts: Edit',
  key: 'workers_scripts',
  access: 'edit',
  isOptional: false,
  check: (web, accountId, token) =>
    web.fetch(`${API}/accounts/${accountId}/workers/scripts`, { headers: bearer(token) }),
};

export const ANALYTICS_TOKEN: TokenKind = {
  title: 'İstatistik',
  permission: 'Account Analytics: Read',
  key: 'account_analytics',
  access: 'read',
  isOptional: true,
  check: (web, accountId, token) =>
    web.fetch(`${API}/accounts/${accountId}/analytics_engine/sql`, {
      method: 'POST',
      body: 'SHOW TABLES',
      headers: bearer(token),
    }),
};

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Kullanıcının oluşturduğu token'ı alır ve dener. Atlanırsa `null`. */
export async function askToken(
  kind: TokenKind,
  account: CloudflareAccount,
  prompter: Prompter,
  web: Web,
): Promise<string | null> {
  const permissions = JSON.stringify([{ key: kind.key, type: kind.access }]);
  const query = `permissionGroupKeys=${encodeURIComponent(permissions)}&name=cfblog`;
  prompter.say(
    `\n${kind.title} için bir Cloudflare token'ı gerekiyor. Şu sayfayı açın, izin yalnızca ` +
      `"${kind.permission}" olacak şekilde oluşturup kopyalayın:\n` +
      `https://dash.cloudflare.com/?to=/:account/api-tokens&${query}`,
  );
  const hint = kind.isOptional ? ", istemiyorsanız Enter'a basın" : '';
  for (let i = 0; i < ATTEMPTS; i += 1) {
    const token = await prompter.askSecret(`Token'ı yapıştırın${hint}`);
    if (token === '') {
      if (kind.isOptional) return null;
      continue;
    }
    if (!/^[\w-]{20,200}$/.test(token)) {
      prompter.say('Bu bir Cloudflare token’ına benzemiyor.');
      continue;
    }
    const response = await kind.check(web, account.id, token);
    await response.body?.cancel();
    if (response.ok) return token;
    prompter.say(`Cloudflare bu token'ı kabul etmedi (HTTP ${response.status}).`);
  }
  throw new CliError('Geçerli bir token alınamadı. Hiçbir şey değiştirilmedi.');
}
