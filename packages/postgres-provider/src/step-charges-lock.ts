/**
 * LOST-UNIT-2: a list that generates charges takes their coverage first of all,
 * in the order the button itself takes it (SEVERAL-UNITS-1): the record's row,
 * then each member by ID and plan. The button wants the record and its lines
 * after that, so a list that held those first would wait for it in a circle.
 * It locks and decides nothing; the step reads all of it again.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { chargeFamily } from './billing-generate.js';
import { billedLines } from './billing-members.js';
import { billingPlansIn } from './billing-quote.js';
import type { ListedStep, Scope, StepLockRecord } from './step-locks.js';

/** The lines that are billed with those records: the button locks them before
 * their record, and so does the list. */
export async function lockStepCharges(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  scope: Scope,
  company: string,
  steps: readonly ListedStep[],
): Promise<readonly StepLockRecord[]> {
  const records: StepLockRecord[] = [];
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const charging = steps
    .filter(({ compiled }) => compiled.acts === 'billTime')
    .sort((a, b) =>
      a.reviewed.targetRecordId < b.reviewed.targetRecordId ? -1 : 1,
    );
  for (const { compiled, reviewed } of charging) {
    const readBack = catalog.find(
      ({ operationId }) => operationId === compiled.operationId,
    )?.readBackQueryId;
    if (!readBack) continue;
    const { group, lines, entity } = chargeFamily(
      billingPlansIn(view.projections.surface.payload),
      storage,
      compiled.operationId,
      readBack,
      compiled.targetEntityId,
    );
    const lock = (entityId: string, recordId: string, plan: string) =>
      client.query(
        'SELECT 1 FROM platform.billing_coverage_lock($1,$2,$3,$4)',
        [company, entityId, recordId, plan],
      );
    const { targetRecordId } = reviewed;
    if (lines.length)
      await lock(entity.entityId, targetRecordId, compiled.operationId);
    for (const { plan } of group)
      await lock(entity.entityId, targetRecordId, plan.id);
    const members = [];
    for (const table of lines)
      for (const { archived, recordId } of await billedLines(
        client,
        view,
        table,
        { ...scope, company },
        [targetRecordId],
      ))
        if (!archived)
          members.push({
            entityId: table.entity.entityId,
            recordId,
            plans: table.group.map(({ plan }) => plan.id),
          });
    members.sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
    for (const { entityId, recordId, plans } of members) {
      for (const plan of plans) await lock(entityId, recordId, plan);
      records.push({ entityId, recordId });
    }
  }
  return records;
}
