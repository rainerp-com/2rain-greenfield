/**
 * EVERY-LINKED-1: what the bills of a record's lines charge in shares, over
 * every button and kind of bill, from the figures stored with each bill line
 * (`supplied_shares`), never worked out again.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { ShareBill } from '../../canonical-model/src/bill-share.js';
import { percentUnits } from '../../canonical-model/src/bill-share.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { creditTypesOf, invoiceTypesOf } from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

/** One line of a record billed in shares, as its page tells it. */
export interface LineShares {
  readonly lineId: string;
  readonly name: string;
  readonly currency: string | null;
  readonly agreedMinor: bigint;
  readonly depositMinor: bigint | null;
  readonly bills: readonly ShareBill[];
}
/** The bills by source line, and every record type they are told from: a
 * person who may not read one of them is told none of it. */
export interface FoundShares {
  readonly bills: ReadonlyMap<string, readonly ShareBill[]>;
  readonly toldFrom: readonly string[];
}

const CENT = decimalUnits('0.01');
/** A stored amount in cents; a blank one is nothing. */
export const minorOf = (amount: string | null) =>
  decimalUnits(amount ?? '0') / CENT;
export const billedMinor = (bills: readonly ShareBill[] | undefined) =>
  (bills ?? []).reduce((sum, bill) => sum + bill.minor, 0n);

/** By source line: its issued bills, and the drafts that stand as drafted. */
export async function sharesOf(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  lineIds: readonly string[],
  onDrafts: ReadonlySet<string>,
): Promise<FoundShares> {
  const found = new Map<string, ShareBill[]>();
  const toldFrom = new Set<string>();
  const { rows } = await client.query<{
    line_id: string;
    item_id: string;
    source: string;
    issued: boolean;
    percent: string;
    agreed: string;
    minor: string;
    deposit: string | null;
  }>(
    `SELECT line_id::text, item_id::text, share_line_id::text AS source, issued, share_percent::text AS percent,
            share_agreed_minor::text AS agreed, share_minor::text AS minor, share_deposit_minor::text AS deposit
       FROM platform.open_item_shares_of($1,$2::uuid[])`,
    [company, lineIds],
  );
  if (!rows.length) return { bills: found, toldFrom: [] };
  const catalog = view.projections.operation.payload;
  const scope = [view.tenantId, view.environmentId];
  const entityOf = (id: string) => {
    const entity = storage.entities.find((e) => e.entityId === id);
    if (!entity) throw new Error(`shares: storage is missing ${id}`);
    return entity;
  };
  const column = (entity: ReturnType<typeof entityOf>, id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    if (name === undefined) throw new Error(`shares: storage is missing ${id}`);
    return identifier(name);
  };
  const bills = new Map<string, { number: string | null; applied: string }>();
  for (const { item } of invoiceTypesOf(catalog, '')) {
    const entity = entityOf(item.entityId);
    const { rows: found } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; number: string | null; applied: string }>(
        `SELECT record_id::text AS id, ${column(entity, item.numberFieldId)}::text AS number,
                coalesce(${column(entity, item.appliedFieldId)}, 0)::text AS applied
           FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])`,
        [...scope, rows.map((row) => row.item_id)],
      ),
    );
    for (const bill of found) bills.set(bill.id, bill);
    if (found.length)
      for (const id of [item.entityId, item.lines!.entityId]) toldFrom.add(id);
  }
  // A credit names the bill line it takes back; only an issued one counts.
  const credited = new Map<string, bigint>();
  for (const { item } of creditTypesOf(catalog)) {
    const header = entityOf(item.entityId);
    const lines = entityOf(item.lines!.entityId);
    const { rows: found } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; amount: string }>(
        `SELECT l.${column(lines, item.credits!.lineRelationId)}::text AS id,
                sum(coalesce(l.${column(lines, item.lines!.amountFieldId)}, 0))::text AS amount
           FROM ${fulfillmentTable(lines)} l
           JOIN ${fulfillmentTable(header)} h
             ON (h.tenant_id, h.environment_id, h.record_id)
              = (l.tenant_id, l.environment_id, l.${column(lines, item.lines!.relationId)})
          WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.archived_at IS NULL AND h.archived_at IS NULL
            AND l.${column(lines, item.credits!.lineRelationId)} = ANY($3::uuid[])
            AND h.${column(header, item.stateFieldId)}::text <> ALL($4::text[])
          GROUP BY 1`,
        [
          ...scope,
          rows.map((row) => row.line_id),
          [item.states.draft, item.states.void],
        ],
      ),
    );
    if (found.length)
      for (const id of [item.entityId, item.lines!.entityId]) toldFrom.add(id);
    for (const { id, amount } of found)
      credited.set(id, (credited.get(id) ?? 0n) + minorOf(amount));
  }
  for (const row of rows) {
    if (!row.issued && !onDrafts.has(row.line_id)) continue;
    const bill = bills.get(row.item_id);
    found.set(row.source, [
      ...(found.get(row.source) ?? []),
      {
        number: row.issued ? (bill?.number ?? 'A bill') : null,
        percent: percentUnits(row.percent) ?? 0n,
        agreedMinor: BigInt(row.agreed),
        minor: BigInt(row.minor),
        depositMinor: BigInt(row.deposit ?? '0'),
        creditedMinor: credited.get(row.line_id) ?? 0n,
        appliedMinor: row.issued ? minorOf(bill?.applied ?? '0') : null,
      },
    ]);
  }
  return { bills: found, toldFrom: [...toldFrom] };
}
