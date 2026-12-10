/** Yayına alınmayı bekleyen, derlenmiş site sürümü. */
export interface PendingVersion {
  /** Yayına alınınca deploy kimliği olur. */
  readonly id: string;
  readonly postId: string;
  /** Derlendiği andaki yazı sürümü; yazı sonradan değiştiyse bu paket bayattır. */
  readonly postVersion: number;
  readonly publishAt: string;
  /** Bu sürüm yayındayken geçerlidir: son yayın veya zincirdeki önceki bekleyen. */
  readonly baseDeployId: string | null;
  readonly versionId: string;
  readonly filesChanged: number;
}

export interface PendingRecord extends PendingVersion {
  readonly postTitle: string;
  /** Yazı hâlâ zamanlanmış ve derlendiği haliyle duruyor mu? */
  readonly isCurrent: boolean;
  /** Daha önce bildirilmiş sorun. */
  readonly problem: string | null;
}

export interface ScheduledPost {
  readonly id: string;
  readonly title: string;
  readonly version: number;
  readonly publishAt: string;
}

export interface ScheduleStore {
  /** Yayın tarihine göre sıralı. */
  pending(): Promise<readonly PendingRecord[]>;
  /** Yayın tarihine göre sıralı. */
  scheduledPosts(): Promise<readonly ScheduledPost[]>;
  add(version: PendingVersion, createdAt: string): Promise<void>;
  clear(): Promise<void>;
  setProblem(id: string, problem: string): Promise<void>;
  /** Yayını, yazının yeni durumunu ve bekleyen kaydı tek seferde işler. */
  complete(version: PendingVersion, finishedAt: string): Promise<void>;
}
