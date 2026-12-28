/**
 * CANCELLED-CHARGES-1: what an action that takes a cancelled record up again
 * does to its charges, in one sentence before the yes. The page, a board, the
 * assistant and a step of a workflow all read it with the other words before a
 * move. It is only said where something will be charged: a rule of its own
 * dates or of its lines that go on, in a stage where charges are made.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { billingEvidenceQuery } from '../../canonical-model/src/billing.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { takenUpAgainWords } from '../../canonical-model/src/billing-running-charge.js';
import { isGenerateCharges } from '../../canonical-model/src/charge-stages.js';
import { chargeStageRefusal } from '../../runtime/src/charge-stages.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { billingPlansIn } from './billing-quote.js';
import { takenUpSince } from './called-off-times.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

export async function takenUpWords(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  record: { readonly entityId: string; readonly recordId: string },
  stage: string,
): Promise<string | null> {
  const { entityId, recordId } = record;
  const rules = billingPlansIn(view.projections.surface.payload).flatMap(
    (plan) => {
      const { bindings } = plan;
      if (!bindings?.agreedInterval || !bindings.drafts) return [];
      const type = registeredSemanticQueryFromPinnedView(
        view,
        bindings.quoteQueryId,
      )?.sourceEntityId;
      const parent = storage.relations.find(
        (one) => one.relationId === billedWithin(plan)?.relationId,
      );
      const own = type === entityId;
      if (!own && parent?.targetEntityId !== entityId) return [];
      const entity = storage.entities.find((one) => one.entityId === type);
      const end = entity?.columns.find(
        (one) => one.canonicalFieldId === bindings.agreedInterval!.endFieldId,
      );
      // What is billed by its use counts from its next hand-over, never by this.
      return entity && end && !billingEvidenceQuery(bindings.arrearsSource)
        ? [
            {
              plan,
              zone: bindings.agreedInterval.zone,
              generate: bindings.drafts.generateOperationId,
              entity,
              end: identifier(end.physicalName),
              of: own
                ? 'record_id'
                : identifier(parent!.relationColumn.physicalName),
            },
          ]
        : [];
    },
  );
  if (!rules.length) return null;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const open = rules.filter(({ generate }) => {
    const made = catalog.find(
      (one) => one.operationId === generate && isGenerateCharges(one),
    );
    return !chargeStageRefusal(view, entityId, made?.precondition, stage);
  });
  const goesOn = [];
  for (const rule of open) {
    const { rowCount } = await withModuleRuntimeRole(client, () =>
      client.query(
        `SELECT FROM ${fulfillmentTable(rule.entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${rule.of}=$3::uuid AND archived_at IS NULL
            AND (${rule.end} IS NULL OR ${rule.end} > now()) LIMIT 1`,
        [view.tenantId, view.environmentId, recordId],
      ),
    );
    if (rowCount) goesOn.push(rule);
  }
  const [first] = goesOn;
  const since =
    first && (await takenUpSince(client, view, storage, record, stage));
  return first && since
    ? takenUpAgainWords(
        first.zone,
        since,
        goesOn.some(({ plan }) =>
          plan.components.some(
            (c) => 'timing' in c && c.timing?.earlyEnd === 'keepPaidPeriod',
          ),
        ),
      )
    : null;
}
