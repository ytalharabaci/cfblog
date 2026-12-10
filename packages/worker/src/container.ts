import {
  type Clock,
  DeployService,
  type IdGenerator,
  MediaService,
  PostService,
  type SettingsReader,
  type SettingsWriter,
  TermService,
} from '@cfblog/core';
import { CloudflareDeployGateway } from './adapters/cloudflare-deploy-gateway.ts';
import { D1DeployLog } from './adapters/d1-deploy-log.ts';
import { D1MediaRepository } from './adapters/d1-media-repository.ts';
import { D1PostRepository } from './adapters/d1-post-repository.ts';
import { D1SettingsRepository } from './adapters/d1-settings-repository.ts';
import { D1SiteExport } from './adapters/d1-site-export.ts';
import { D1TermRepository } from './adapters/d1-term-repository.ts';
import { R2MediaFiles, R2SystemStore } from './adapters/r2-store.ts';
import type { WorkerEnv } from './env.ts';

export interface Container {
  readonly posts: PostService;
  readonly terms: TermService;
  readonly media: MediaService;
  readonly deploys: DeployService;
  readonly settings: SettingsReader & SettingsWriter;
  readonly siteExport: D1SiteExport;
  readonly mediaFiles: R2MediaFiles;
  readonly system: R2SystemStore;
  readonly gateway: CloudflareDeployGateway;
}

const clock: Clock = { now: () => new Date() };
const ids: IdGenerator = { next: () => crypto.randomUUID() };

export function createContainer(env: WorkerEnv): Container {
  const posts = new D1PostRepository(env.DB);
  const terms = new D1TermRepository(env.DB);
  const media = new D1MediaRepository(env.DB);
  const mediaFiles = new R2MediaFiles(env.BUCKET);
  const system = new R2SystemStore(env.BUCKET);
  const gateway = new CloudflareDeployGateway(env, system);
  return {
    posts: new PostService({ reader: posts, writer: posts, clock, ids }),
    terms: new TermService({ reader: terms, writer: terms, ids }),
    media: new MediaService({ reader: media, writer: media, files: mediaFiles, clock, ids }),
    deploys: new DeployService({
      log: new D1DeployLog(env.DB),
      releases: system,
      manifests: system,
      deployer: gateway,
      clock,
    }),
    settings: new D1SettingsRepository(env.DB),
    siteExport: new D1SiteExport(env.DB),
    mediaFiles,
    system,
    gateway,
  };
}
