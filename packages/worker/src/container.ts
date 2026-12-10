import {
  type Clock,
  DeployService,
  type IdGenerator,
  InteractionService,
  MediaService,
  ModerationService,
  type Notifier,
  type OwnerNotifications,
  PostService,
  Registry,
  ScheduleService,
  type SettingsReader,
  type SettingsWriter,
  TermService,
} from '@cfblog/core';
import { CloudflareDeployGateway } from './adapters/cloudflare-deploy-gateway.ts';
import { cloudflareUrls } from './adapters/cloudflare-api.ts';
import { D1Comments } from './adapters/d1-comments.ts';
import { D1DeployLog } from './adapters/d1-deploy-log.ts';
import { D1InteractionTargets, D1Likes } from './adapters/d1-interactions.ts';
import { D1MediaRepository } from './adapters/d1-media-repository.ts';
import { D1PostRepository } from './adapters/d1-post-repository.ts';
import { D1ScheduleStore } from './adapters/d1-schedule-store.ts';
import { D1SettingsRepository } from './adapters/d1-settings-repository.ts';
import { D1SiteExport } from './adapters/d1-site-export.ts';
import { D1TermRepository } from './adapters/d1-term-repository.ts';
import { EmailNotifier } from './adapters/email-notifier.ts';
import { BackgroundNotifications } from './adapters/owner-notifications.ts';
import { R2MediaFiles, R2SystemStore } from './adapters/r2-store.ts';
import { SaltedHasher } from './adapters/salted-hasher.ts';
import { TurnstileVerifier } from './adapters/turnstile.ts';
import type { WorkerEnv } from './env.ts';

export interface Container {
  readonly posts: PostService;
  readonly terms: TermService;
  readonly media: MediaService;
  readonly deploys: DeployService;
  readonly schedule: ScheduleService;
  readonly moderation: ModerationService;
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
  const deploys = createDeploys(env, system, gateway);
  return {
    posts: new PostService({ reader: posts, writer: posts, clock, ids }),
    terms: new TermService({ reader: terms, writer: terms, ids }),
    media: new MediaService({ reader: media, writer: media, files: mediaFiles, clock, ids }),
    deploys,
    schedule: createSchedule(env, deploys, gateway, { send: () => undefined }),
    moderation: new ModerationService({ comments: new D1Comments(env.DB), clock }),
    settings: new D1SettingsRepository(env.DB),
    siteExport: new D1SiteExport(env.DB),
    mediaFiles,
    system,
    gateway,
  };
}

type Defer = (task: Promise<unknown>) => void;

/** Ziyaretçi uçları için. Yönetim işlemlerine buradan erişilemez. */
export function createInteractions(env: WorkerEnv, defer: Defer): InteractionService {
  const turnstileUrl = cloudflareUrls(env)?.turnstile;
  const { TURNSTILE_SECRET, SITE_SALT } = env;
  return new InteractionService({
    protection:
      turnstileUrl && TURNSTILE_SECRET && SITE_SALT
        ? {
            verifier: new TurnstileVerifier(turnstileUrl, TURNSTILE_SECRET),
            hasher: new SaltedHasher(SITE_SALT),
          }
        : null,
    targets: new D1InteractionTargets(env.DB),
    settings: new D1SettingsRepository(env.DB),
    comments: new D1Comments(env.DB),
    likes: new D1Likes(env.DB),
    notifications: createNotifications(env, defer),
    clock,
    ids,
  });
}

/** Cron için. */
export function createScheduler(env: WorkerEnv, defer: Defer): ScheduleService {
  const system = new R2SystemStore(env.BUCKET);
  const gateway = new CloudflareDeployGateway(env, system);
  const deploys = createDeploys(env, system, gateway);
  return createSchedule(env, deploys, gateway, createNotifications(env, defer));
}

function createDeploys(
  env: WorkerEnv,
  system: R2SystemStore,
  deployer: CloudflareDeployGateway,
): DeployService {
  const log = new D1DeployLog(env.DB);
  return new DeployService({ log, releases: system, manifests: system, deployer, clock });
}

function createSchedule(
  env: WorkerEnv,
  deploys: DeployService,
  deployer: CloudflareDeployGateway,
  notifications: OwnerNotifications,
): ScheduleService {
  const store = new D1ScheduleStore(env.DB);
  const log = new D1DeployLog(env.DB);
  return new ScheduleService({ store, deploys, log, deployer, notifications, clock });
}

function createNotifications(env: WorkerEnv, defer: Defer): OwnerNotifications {
  const notifiers = new Registry<Notifier>();
  const { MAILER, MAIL_FROM, OWNER_EMAIL } = env;
  if (MAILER && MAIL_FROM && OWNER_EMAIL) {
    notifiers.register(new EmailNotifier(MAILER, MAIL_FROM, OWNER_EMAIL));
  }
  return new BackgroundNotifications(notifiers, defer);
}
