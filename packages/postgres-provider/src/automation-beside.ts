/**
 * SOURCES-MORE-1: how many plans of an automation wait for this person outside
 * the list of one company. The workflow engine says who is told of a plan, and
 * the page of the plans names each; here is only their number.
 */
import type { Pool } from 'pg';

import { AUTOMATIONS_PROVIDER } from '../../canonical-model/src/automation-source.js';
import { typePartId } from '../../canonical-model/src/engine-listed-types.js';
import type { RecordApprovalGateway } from '../../runtime/src/record-approvals.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

export async function plansOutsideList(
  pool: Pool,
  view: RequestRuntimeView,
  list: {
    readonly company: string;
    readonly partIds: readonly string[];
    /** The types on which the person is kept to their own records there. */
    readonly own: ReadonlyMap<string, unknown>;
  },
  readStep: NonNullable<RecordApprovalGateway['readStep']>,
): Promise<number> {
  const { rows } = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      client.query<{
        company: string | null;
        request: { readonly operationId?: string; readonly input?: unknown };
      }>(
        `SELECT company_id::text AS company, convert_from(plan, 'UTF8')::jsonb->'request' AS request
           FROM platform.workflow_approval_worklist()`,
      ),
  );
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const waits = await Promise.all(
    rows.map(async ({ company, request }) => {
      const operationId = String(request.operationId);
      const effect = operations.find(
        (one) => one.operationId === operationId,
      )?.effect;
      const type =
        effect && 'entity' in effect ? effect.entity.targetId : undefined;
      // As the list reads: a plan to make a record is none of its rows for
      // whoever is kept to their own.
      if (
        type !== undefined &&
        company === list.company &&
        list.partIds.includes(typePartId(AUTOMATIONS_PROVIDER, type)) &&
        !(effect!.kind === 'createRecordEffect' && list.own.has(type))
      )
        return false;
      // About somebody else's record: nothing to them, on the page as here.
      return (
        (await readStep(view, {
          operationId,
          companyId: company,
          input: request.input,
        })) !== null
      );
    }),
  );
  return waits.filter(Boolean).length;
}
