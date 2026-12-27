import type { EngineRecordAt } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import type { SurfaceRuntimeGateways } from '../surface-runtime.js';

/** The reads this process composed (`composition-root.ts`), for the engine
 * that owns one of them. */
export const composed = ({ engines }: EngineRecordAt) =>
  engines as Partial<SurfaceRuntimeGateways>;
