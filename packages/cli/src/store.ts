import {
  type DeployRecord,
  deployRecordSchema,
  type InstallInfo,
  type Release,
  releaseSchema,
} from '@cfblog/core';
import { type Bytes, type CloudflareAccount, PRIVATE_BUCKET } from './account.ts';

const RELEASE_KEY = 'system/release.json';
const INSTALL_KEY = 'system/install.json';
const recordKey = (deployId: string) => `system/manifests/${deployId}.json`;

/** Kapalı depodaki kayıtlar. Adları Worker'ınkilerle aynıdır. */
export class SystemStore {
  readonly #account: CloudflareAccount;

  constructor(account: CloudflareAccount) {
    this.#account = account;
  }

  async release(): Promise<Release | null> {
    const json = await this.#readJson(RELEASE_KEY);
    return json === null ? null : releaseSchema.parse(json);
  }

  async record(deployId: string): Promise<DeployRecord | null> {
    const json = await this.#readJson(recordKey(deployId));
    return json === null ? null : deployRecordSchema.parse(json);
  }

  writeRecord(deployId: string, record: DeployRecord): Promise<void> {
    return this.#writeJson(recordKey(deployId), record);
  }

  writeInstall(install: InstallInfo): Promise<void> {
    return this.#writeJson(INSTALL_KEY, install);
  }

  /** Kayıt, gösterdiği paketten sonra yazılır; yarıda kalırsa eskisi geçerli kalır. */
  async writeRelease(release: Release, worker: Bytes): Promise<void> {
    await this.#account.putObject(
      PRIVATE_BUCKET,
      release.bundleKey,
      worker,
      'application/javascript',
    );
    await this.#writeJson(RELEASE_KEY, release);
  }

  async #readJson(key: string): Promise<unknown> {
    const bytes = await this.#account.getObject(PRIVATE_BUCKET, key);
    return bytes === null ? null : (JSON.parse(new TextDecoder().decode(bytes)) as unknown);
  }

  #writeJson(key: string, value: object): Promise<void> {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    return this.#account.putObject(PRIVATE_BUCKET, key, bytes, 'application/json');
  }
}

/** Son başarılı yayının kimliği. Veritabanı henüz kurulmadıysa `null`. */
export async function latestDeployId(
  account: CloudflareAccount,
  databaseId: string,
): Promise<string | null> {
  if (!(await tableNames(account, databaseId)).includes('deploys')) return null;
  const [row] = await account.query(
    databaseId,
    `SELECT id FROM deploys WHERE status = 'success' ORDER BY finished_at DESC LIMIT 1`,
  );
  return typeof row?.['id'] === 'string' ? row['id'] : null;
}

export async function tableNames(
  account: CloudflareAccount,
  databaseId: string,
): Promise<readonly string[]> {
  const rows = await account.query(
    databaseId,
    `SELECT name FROM sqlite_master WHERE type = 'table'
     AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\'`,
  );
  return rows.map(({ name }) => String(name));
}
