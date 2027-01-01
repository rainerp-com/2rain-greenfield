import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { reading } from '../../canonical-model/src/billing-refusals.js';
import {
  draftDocumentStates,
  type OpenItemIssueBinding,
  type SuppliedClaims,
} from './open-item-capability-executor.js';
import { editsSinceClaim } from './supplied-line-words.js';

/** Why a record is not billed together with others; null when it may be. */
export interface PageFact {
  readonly hold: string | null;
  readonly touched: string | null;
  readonly drafts: readonly {
    readonly documentId: string;
    readonly madeAt: string;
    readonly cents: string;
  }[];
}

/**
 * BILL-AT-CAP-1: the two reasons a list never bills a record by itself,
 * worked out from what is stored and never kept as a flag, for "Ready to
 * bill" and for any later press that bills many records.
 *
 * - Held: a charge of the record was issued and then freed, by a void or by a
 *   credit that said so (CREDIT-FREES-1), or stands on a removed draft, under
 *   whatever price rule, and nothing was drafted for it since. Any other
 *   credit frees no charge, so it holds nothing.
 * - Touched: a person changed the draft its charges stand on: its header, a
 *   line, a removed line, or a line they added. Corrected words are no such
 *   change (INVOICE-WORDS-1): the charges still stand as they were drafted.
 */
export async function billingPageFacts(
  client: PoolClient,
  view: SuppliedClaims['view'],
  storage: StorageTargetPayloadV1,
  issued: OpenItemIssueBinding,
  scope: { readonly tenantId: string; readonly environmentId: string },
  page: {
    readonly company: string;
    readonly entityId: string;
    readonly records: readonly string[];
    readonly zone: string;
  },
  lock = false,
): Promise<ReadonlyMap<string, PageFact>> {
  const { rows } = await client.query<{
    record: string;
    voided: { documentId: string; number: string | null; voidedAt: string }[];
    drafts: {
      documentId: string;
      lineId: string;
      lineRevision: number;
      supplied: string[];
      madeAt: string;
      cents: string;
    }[];
  }>('SELECT * FROM platform.billing_page_facts($1,$2,$3)', [
    page.company,
    page.entityId,
    [...page.records],
  ]);
  const documents = await draftDocumentStates(
    client,
    storage,
    issued,
    { ...scope, company: page.company },
    [...new Set(rows.flatMap((r) => r.drafts.map((d) => d.documentId)))],
    lock,
  );
  const current = (d: (typeof rows)[number]['drafts'][number]) => {
    const document = documents.get(d.documentId);
    return document?.lines.find((l) => l.lineId === d.lineId)?.revision;
  };
  const editsOf = (
    entityId: string,
    asked: Parameters<typeof editsSinceClaim>[2],
  ) =>
    editsSinceClaim(
      client,
      {
        view,
        line: storage.entities.find((e) => e.entityId === entityId)!,
        ...scope,
      },
      asked,
    );
  const lineEdits = await editsOf(
    issued.item.lines!.entityId,
    rows.flatMap((r) =>
      r.drafts.flatMap((d) => {
        const now = current(d);
        return now === undefined
          ? []
          : [
              {
                lineId: d.lineId,
                company: page.company,
                claimed: d.lineRevision,
                current: now,
              },
            ];
      }),
    ),
  );
  const headerEdits = await editsOf(
    issued.item.entityId,
    [...documents].map(([documentId, { revision }]) => ({
      lineId: documentId,
      company: page.company,
      claimed: 1,
      current: revision,
    })),
  );
  const freed = rows.flatMap((r) => r.voided.map((v) => v.documentId));
  const credited = new Set(
    freed.length
      ? (
          await client.query<{ item: string }>(
            `SELECT DISTINCT item_id::text AS item
               FROM platform.open_item_freed_of($1::uuid[],$2::uuid[]) WHERE NOT taken_back`,
            [[page.company], freed],
          )
        ).rows.map(({ item }) => item)
      : [],
  );
  const day = reading(page.zone);
  return new Map(
    rows.map(({ record, voided, drafts }) => {
      const last = voided.at(-1);
      const removed = drafts.some(
        (d) => documents.get(d.documentId)?.archived !== false,
      );
      const touched = drafts.some((d) => {
        const document = documents.get(d.documentId);
        if (!document || document.archived) return false;
        const line = document.lines.find((l) => l.lineId === d.lineId);
        return (
          (document.revision !== 1 &&
            !headerEdits.get(d.documentId)?.wordsOnly) ||
          !document.draft ||
          !line ||
          line.archived ||
          (line.revision !== d.lineRevision &&
            !lineEdits.get(d.lineId)?.wordsOnly) ||
          document.lines.some(
            (l) => !l.archived && !d.supplied.includes(l.lineId),
          )
        );
      });
      const standing = new Map<string, PageFact['drafts'][number]>();
      for (const d of drafts) {
        const before = standing.get(d.documentId);
        if (documents.get(d.documentId)?.archived === false)
          standing.set(d.documentId, {
            documentId: d.documentId,
            madeAt:
              before && before.madeAt < d.madeAt ? before.madeAt : d.madeAt,
            cents: String(BigInt(before?.cents ?? '0') + BigInt(d.cents)),
          });
      }
      return [
        record,
        {
          drafts: [...standing.values()],
          hold: last
            ? `Invoice ${last.number ?? 'without a number'} was ${credited.has(last.documentId) ? 'credited' : 'voided'} on ${day(last.voidedAt)}, and it was not billed again since.`
            : removed
              ? 'Its draft invoice was removed, and it was not billed again since.'
              : null,
          touched: touched
            ? 'A person changed its draft invoice. Open the record and generate its charges there.'
            : null,
        },
      ];
    }),
  );
}
