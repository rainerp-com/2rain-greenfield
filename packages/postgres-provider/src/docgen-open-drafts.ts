import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import {
  suppliedClaims,
  suppliedLineStates,
  type OpenItemIssueBinding,
  type SuppliedClaims,
} from './open-item-capability-executor.js';

/**
 * HOURS-TO-BILL-1: the open draft invoice another button of the same record
 * already filled (its lines, or its clocked time), so a record billed by two
 * buttons gets one invoice. Same invoice type, customer, currency and
 * company; the record is the fourth part of the supply key. `prefix` is the
 * key's start: `[type]` for its lines, `['$time', type]` for its time.
 */
export async function openDraftsOf(
  client: PoolClient,
  asked: {
    readonly storage: StorageTargetPayloadV1;
    readonly issue: OpenItemIssueBinding;
    readonly view: SuppliedClaims['view'];
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
    readonly prefix: readonly string[];
    readonly recordId: string;
    readonly counterpartyId: string;
    readonly currency: string;
  },
): Promise<string | undefined> {
  const { rows } = await client.query<{
    line_id: string;
    item_id: string;
    line_revision: string;
  }>(
    `SELECT line_id::text, item_id::text, line_revision::text
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
      WHERE NOT released AND NOT issued AND supply_key::jsonb->>3 = $4`,
    [
      DOCGEN_CAPABILITY,
      asked.company,
      `${JSON.stringify(asked.prefix).slice(0, -1)},`,
      asked.recordId,
    ],
  );
  const states = await suppliedLineStates(
    client,
    asked.storage,
    asked.issue,
    asked,
    rows.map((row) => row.line_id),
    suppliedClaims(asked.view, rows),
  );
  return rows
    .filter((row) => {
      const now = states.get(row.line_id);
      return (
        now?.documentDraft &&
        !now.documentArchived &&
        !now.archived &&
        now.counterpartyId === asked.counterpartyId &&
        now.currency === asked.currency &&
        now.company === asked.company
      );
    })
    .map((row) => row.item_id)
    .sort()[0];
}
