import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';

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

function locksOf(
  surfacePayload: unknown,
  storage: StorageTargetPayloadV1,
  entityId: string,
): 'notOnInvoice' | 'notIssued' | undefined {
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
  for (const g of generations) {
    if (g.target.kind !== 'bill' || !g.target.lines.lock) continue;
    const relationId = g.target.lines.relationId;
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (relation?.sourceEntityId !== entityId) continue;
    // The stricter lock wins when two generations bill one line table.
    lock =
      lock === 'notOnInvoice' || g.target.lines.lock === 'notOnInvoice'
        ? 'notOnInvoice'
        : 'notIssued';
  }
  return lock;
}

export async function requireNotInvoiced(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  write: InvoicedWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (
    write.effectKind !== 'updateRecordEffect' &&
    write.effectKind !== 'archiveRecordEffect'
  )
    return;
  const lock = locksOf(surfacePayload, storage, write.entityId);
  if (!lock) return;
  const found = await client.query<{ state: string | null }>(
    'SELECT north_star_internal.open_item_line_invoiced($1,$2) AS state',
    [write.entityId, write.recordId],
  );
  const state = found.rows[0]?.state ?? null;
  const issued = state === 'issued';
  if (issued)
    throw refuse(
      'DOCGEN_LINE_INVOICED',
      'This line is on an issued invoice; void that invoice before changing it.',
    );
  if (lock === 'notOnInvoice' && state === 'drafted')
    throw refuse(
      'DOCGEN_LINE_INVOICED',
      'This line is on an open invoice; remove it from that invoice before changing it.',
    );
}
