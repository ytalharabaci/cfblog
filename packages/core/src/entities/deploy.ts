import { z } from 'zod';

/** Anahtar `/blog/x/index.html` gibi bir yoldur. */
export const siteManifestSchema = z.record(
  z.string().startsWith('/'),
  z.object({ hash: z.string().regex(/^[0-9a-f]{32}$/), size: z.number().int().nonnegative() }),
);
export type SiteManifest = Readonly<
  Record<string, { readonly hash: string; readonly size: number }>
>;

/** Bir yayının kaydı: siteyi aynen yeniden yayınlamaya yeter. */
export const deployRecordSchema = z.object({
  files: siteManifestSchema,
  headers: z.string(),
  redirects: z.string(),
});
export type DeployRecord = z.infer<typeof deployRecordSchema>;

/** R2 yolunda kullanılır. */
export const releaseIdSchema = z.string().regex(/^[\w.-]{1,64}$/);

/** Kurulu Worker sürümü. Kurulum aracı veya panelden güncelleme yazar. */
export const releaseSchema = z.object({
  id: releaseIdSchema,
  version: z.string().min(1),
  /** Worker paketinin R2 yolu. */
  bundleKey: z.string().startsWith('system/worker/'),
  mainModule: z.string().regex(/^[\w.-]+$/),
  compatibilityDate: z.iso.date(),
  runWorkerFirst: z.array(z.string()),
  /** Yeni sürüme devredilecek binding'ler. Eksik biri deploy'u hataya düşürür. */
  bindings: z.array(z.string().min(1)).min(1),
  /** Panelin ve çekirdeğin dosyaları; site yayını bunlara dokunamaz. */
  files: siteManifestSchema,
});
export type Release = z.infer<typeof releaseSchema>;

/** Kurulumda belirlenen adresler; ilk kurulum ekranı kullanır. Kurulum aracı yazar. */
export const installInfoSchema = z.object({
  baseUrl: z.string(),
  mediaBaseUrl: z.string(),
  turnstileSiteKey: z.string(),
});
export type InstallInfo = z.infer<typeof installInfoSchema>;

/** `needed`: henüz hiç yayın yapılmamış. */
export const setupStateSchema = z.object({
  needed: z.boolean(),
  install: installInfoSchema.nullable(),
});
export type SetupState = z.infer<typeof setupStateSchema>;

export const deployKindSchema = z.enum(['publish', 'rebuild', 'scheduled', 'theme']);
export type DeployKind = z.infer<typeof deployKindSchema>;

const builtVersionSchema = z.object({
  deployId: z.uuid(),
  /** Derleme başladığında yayında olan sürüm; `null` ise henüz hiç yayın yapılmamış. */
  baseDeployId: z.string().nullable(),
  releaseId: z.string().min(1),
  filesChanged: z.number().int().nonnegative(),
  /** Cloudflare'in dosya yüklemesi bitince verdiği jeton. */
  completionToken: z.string().min(1).max(10_000),
  headers: z.string().max(100_000),
  redirects: z.string().max(500_000),
});

export const finalizeDeployInputSchema = builtVersionSchema.extend({
  kind: deployKindSchema.exclude(['scheduled']),
});
export type FinalizeDeployInput = z.infer<typeof finalizeDeployInputSchema>;

/** Yayındaki siteyi koruyarak Worker'ı ve paneli yeniler. `releaseId` eski sürümdür. */
export const updateInputSchema = builtVersionSchema.extend({ release: releaseSchema });
export type UpdateInput = z.infer<typeof updateInputSchema>;

export const scheduleVersionInputSchema = builtVersionSchema.extend({
  postId: z.string().min(1),
  /** Derlenen yazının sürümü. */
  postVersion: z.number().int().positive(),
});
export type ScheduleVersionInput = z.infer<typeof scheduleVersionInputSchema>;
export type BuiltVersion = z.infer<typeof builtVersionSchema>;

/** Ücretsiz planda sürüm başına dosya sınırı 20.000'dir. */
export const MAX_SITE_FILES = 20_000;
export const SITE_FILES_WARNING = 18_000;
