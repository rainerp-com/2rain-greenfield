/**
 * COUNT-ORDER-2: how many lines were taken out of a posted count after it was
 * reviewed, for its own page: whoever looks later sees that it does not speak
 * for everything that was counted.
 */
import type { Pool } from 'pg';

import { legacyInventoryRoute } from '../../canonical-model/src/inventory-document-posting.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { postedCountsOf } from './inventory-posting-service.js';
import { getOf } from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { quotedIdentifier as quoted, recordTable } from './record-table.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestTransaction } from './request-context.js';

export async function linesTakenOutWords(
  pool: Pool,
  gateway: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewOwnRecordsOnly'
  >,
  view: RequestRuntimeView,
  company: string,
  entityId: string,
  recordId: string,
): Promise<readonly string[]> {
  // The command that takes lines out; a document of another kind has none.
  const reopen = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (operation) =>
      operation.effect.kind === 'registeredCapabilityEffect' &&
      legacyInventoryRoute(
        operation as Parameters<typeof legacyInventoryRoute>[0],
        entityId,
        () => true,
      ) === 'reopen',
  )?.operationId;
  if (!reopen) return [];
  const { line, ...count } = postedCountsOf(await storageOf(pool, view));
  // Told only to who may read the count and its lines in this company.
  for (const id of [count.entityId, line.entityId])
    if (
      (await gateway.previewEligibility(view, getOf(id), company)) !==
        'eligible' ||
      (await gateway.previewOwnRecordsOnly(view, getOf(id), [company]))
    )
      return [];
  const scope = trustedContextForRequestRuntimeView(view);
  const taken = await withTrustedRequestTransaction(
    pool,
    scope,
    async (client) => {
      const gone = await withModuleRuntimeRole(client, () =>
        client.query<{ id: string }>(
          `SELECT l.${quoted(line.id)}::text AS id
             FROM ${recordTable({ physicalTableName: line.table })} l
             JOIN ${recordTable({ physicalTableName: count.table })} c
               ON c.tenant_id = l.tenant_id AND c.environment_id = l.environment_id
              AND c.${quoted(count.company)} = l.${quoted(line.company)}
              AND c.${quoted(count.id)} = l.${quoted(line.count)}
            WHERE l.tenant_id = $1 AND l.environment_id = $2
              AND l.${quoted(line.company)} = $3 AND l.${quoted(line.count)} = $4
              AND l.${quoted(line.archived)} IS NOT NULL
              AND c.${quoted(count.state)} = $5`,
          [
            scope.tenantId,
            scope.environmentId,
            company,
            recordId,
            count.posted,
          ],
        ),
      );
      if (!gone.rows.length) return 0;
      // A line removed while it was being counted left by another command.
      const { rows } = await client.query<{ taken: number }>(
        `SELECT count(DISTINCT record_id)::integer AS taken
           FROM platform.trust_business_change_documents
          WHERE tenant_id = $1 AND environment_id = $2
            AND record_type = $3 AND record_id = ANY($4::text[])
            AND action_id = $5`,
        [
          scope.tenantId,
          scope.environmentId,
          line.entityId,
          gone.rows.map(({ id }) => id),
          reopen,
        ],
      );
      return rows[0]!.taken;
    },
  );
  return taken
    ? [
        `${String(taken)} ${taken === 1 ? 'line was' : 'lines were'} taken out of this count after it was reviewed and before it was posted.`,
      ]
    : [];
}
