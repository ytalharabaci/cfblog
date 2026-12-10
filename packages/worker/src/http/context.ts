import type { Container } from '../container.ts';
import type { WorkerEnv } from '../env.ts';

export interface AppEnv {
  Bindings: WorkerEnv;
  Variables: { container: Container; email: string };
}
