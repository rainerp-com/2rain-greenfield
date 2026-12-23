import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

/**
 * X5-DOCGEN slice 2, the `invoiced` operand (design note §3.1, A7, W2b): a
 * line of a table a `bill` generation bills, with `lock` declared, cannot be
 * updated or archived while it is on an invoice (`notOnInvoice`: any live
 * supplied row) or on an issued one (`notIssued`). Read through the core's
 * reader by source record, inside the write's own transaction, beside
 * PARTS-FROM-STOCK's "nothing waiting" guard on the same line operations:
 * both run, both must pass (§9.1). The feeding rule (N7) leans on it: a block
 * that writes source lines adds a line for a difference instead of
 * restating an issued one.
 *
 * Fix round 1 (ruling i): `notOnInvoice` is liftable as its sentence says. A
 * draft row whose invoice line (or invoice) a person archived by hand no
 * longer holds the line; the next press withdraws it as stale.
 */
const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();

/** One parse per pinned surface payload (it is immutable per release). */
const parsed = new WeakMap<object, readonly DocumentGenerationDeclaration[]>();

export interface InvoicedWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
}

interface Locked {
  readonly lock: 'notOnInvoice' | 'notIssued';
  /** The invoice types the line table bills onto. */
  readonly documents: ReadonlySet<string>;
}

function locksOf(
  surfacePayload: unknown,
  storage: StorageTargetPayloadV1,
  entityId: string,
): Locked | undefined {
  if (
    !surfacePayload ||
    typeof surfacePayload !== 'object' ||
    !('documentGenerations' in surfacePayload)
  )
    return undefined;
  let generations = parsed.get(surfacePayload);
  if (!generations) {
    generations = GenerationsSchema.parse(surfacePayload.documentGenerations);
    parsed.set(surfacePayload, generations);
  }
  let lock: 'notOnInvoice' | 'notIssued' | undefined;
  const documents = new Set<string>();
  for (const g of generations) {
    if (
      g.target.kind !== 'bill' ||
      g.target.lines.kind !== 'relation' ||
      !g.target.lines.lock
    )
      continue;
    const relationId = g.target.lines.relationId;
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (relation?.sourceEntityId !== entityId) continue;
    documents.add(g.target.documentEntityId);
    // The stricter lock wins when two generations bill one line table.
    lock =
      lock === 'notOnInvoice' || g.target.lines.lock === 'notOnInvoice'
        ? 'notOnInvoice'
        : 'notIssued';
  }
  return lock && { lock, documents };
}

/**
 * Whether any of the drafted invoice lines is still live on a live invoice
 * (read under the module role the write runs under). An invoice type whose
 * storage cannot be read counts as live: the guard never lifts by guess.
 */
async function liveOnInvoice(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operationPayload: unknown,
  documents: ReadonlySet<string>,
  lineIds: readonly string[],
): Promise<boolean> {
  const issues = parsePinnedOperationCatalog(operationPayload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .filter(
      (b) =>
        isOpenItemIssue(b) && b.item.lines && documents.has(b.item.entityId),
    );
  if (issues.length !== documents.size) return true;
  for (const issue of issues) {
    if (!isOpenItemIssue(issue) || !issue.item.lines) return true;
    const header = storage.entities.find(
      (e) => e.entityId === issue.item.entityId,
    );
    const lines = storage.entities.find(
      (e) => e.entityId === issue.item.lines!.entityId,
    );
    const parent = storage.relations.find(
      (r) => r.relationId === issue.item.lines!.relationId,
    )?.relationColumn.physicalName;
    if (!header || !lines || !parent) return true;
    const found = await client.query(
      `SELECT 1 FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id, h.record_id) = (l.tenant_id, l.environment_id, l.${identifier(parent)})
        WHERE l.record_id = ANY($1::uuid[]) AND l.archived_at IS NULL AND h.archived_at IS NULL
        LIMIT 1`,
      [[...lineIds]],
    );
    if (found.rowCount) return true;
  }
  return false;
}

export async function requireNotInvoiced(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  operationPayload: unknown,
  write: InvoicedWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (
    write.effectKind !== 'updateRecordEffect' &&
    write.effectKind !== 'archiveRecordEffect'
  )
    return;
  const locked = locksOf(surfacePayload, storage, write.entityId);
  if (!locked) return;
  const rows = (
    await client.query<{ line_id: string; issued: boolean }>(
      'SELECT line_id::text, issued FROM north_star_internal.open_item_line_invoiced($1,$2)',
      [write.entityId, write.recordId],
    )
  ).rows;
  const issued = rows.some((row) => row.issued);
  const drafted =
    !issued &&
    locked.lock === 'notOnInvoice' &&
    rows.length > 0 &&
    (await liveOnInvoice(
      client,
      storage,
      operationPayload,
      locked.documents,
      rows.map((row) => row.line_id),
    ));
  const refusal = issued
    ? 'This line is on an issued invoice; void that invoice before changing it.'
    : drafted
      ? 'This line is on an open invoice; remove it from that invoice before changing it.'
      : null;
  if (refusal) throw refuse('DOCGEN_LINE_INVOICED', refusal);
}
