import type { InteractionService } from '@cfblog/core';
import type { Container } from '../container.ts';
import type { WorkerEnv } from '../env.ts';

export interface AppEnv {
  Bindings: WorkerEnv;
  Variables: { container: Container; email: string };
}

/** Ziyaretçi uçları yalnızca kendilerine gerekeni görür. */
export interface VisitorEnv {
  Bindings: WorkerEnv;
  Variables: { interactions: InteractionService };
}
