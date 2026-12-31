/**
 * APPROVAL-STEPS-1: what the conditions of an approval's steps read, as the
 * record is now, in the transaction that asks, decides or moves, under the
 * record's row lock (`record-known-read.ts`). What cannot be read says so, and
 * the step is asked.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  stepsInOrderNow,
  type StepNow,
} from '../../canonical-model/src/approval-steps.js';
import type { CompiledMoveApproval } from '../../canonical-model/src/move-approval.js';
import { companyDays } from './condition-sql.js';
import { readKnown, type ReadTotal } from './record-known-read.js';

export async function readStepsInOrder(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  approval: Pick<CompiledMoveApproval, 'inOrder' | 'steps'>,
  entity: StorageTargetPayloadV1['entities'][number],
  recordId: string,
  company: string | null,
  total: ReadTotal,
): Promise<readonly StepNow[]> {
  const { inOrder } = approval;
  if (!inOrder) return [];
  const [day] =
    inOrder.dated && company ? await companyDays(client, [company]) : [];
  const now = await readKnown(
    client,
    storage,
    entity,
    inOrder.known,
    [recordId],
    company,
    day,
    total,
  );
  return stepsInOrderNow(approval, now.get(recordId)!, day?.day ?? null);
}
