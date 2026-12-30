import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import {
  ofEarlierBooking,
  type BillingCoverageLine,
} from '../../canonical-model/src/billing-charge-set.js';
import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import { pageSetRead } from './charge-page.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

type Creditor = NonNullable<
  OpenItemTypeBinding['credits']
>['creditors'][number];

/** Runs a read on the connection of whoever asks. */
export type OnClient = <T>(
  run: (client: PoolClient) => Promise<T>,
) => Promise<T>;

/** What a read of credit notes goes by. */
export interface CreditReads {
  readonly storage: StorageTargetPayloadV1;
  readonly operations: unknown;
  readonly scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  };
}
/** The credit lines that take some invoice lines back, each with the number of
 * its note: the issued ones, or those that stand on a draft. */
export async function creditLinesOn(
  client: PoolClient,
  { storage, operations, scope }: CreditReads,
  invoiceEntityId: string,
  lineIds: readonly string[],
  drafts = false,
) {
  const notes: {
    entityId: string;
    recordId: string;
    number: string;
    creditLineId: string;
    lineId: string;
    cents: bigint;
  }[] = [];
  if (!lineIds.length) return notes;
  const creditors = new Map<string, Creditor>();
  /** The stage in which a credit of each type is a draft. */
  const draftStage = new Map<string, string>();
  for (const operation of operations as readonly {
    readonly openItem?: {
      readonly item?: Partial<
        Pick<OpenItemTypeBinding, 'credits' | 'entityId' | 'states'>
      >;
    };
  }[]) {
    const { credits, entityId, states } = operation.openItem?.item ?? {};
    if (entityId && states) draftStage.set(entityId, states.draft);
    if (credits?.invoice.entityId === invoiceEntityId)
      for (const one of credits.creditors) creditors.set(one.entityId, one);
  }
  const missing = () => new Error('A credit note has no storage');
  const entity = (id: string) => {
    const found = storage.entities.find((e) => e.entityId === id);
    if (!found?.legalEntity) throw missing();
    return found;
  };
  const column = (id: string, field: string) => {
    const found = entity(id).columns.find((c) => c.canonicalFieldId === field);
    if (!found) throw missing();
    return quoted(found.physicalName);
  };
  const link = (id: string) => {
    const found = storage.relations.find((r) => r.relationId === id);
    if (!found) throw missing();
    return quoted(found.relationColumn.physicalName);
  };
  for (const one of creditors.values()) {
    const draft = draftStage.get(one.entityId);
    const stages = drafts ? (draft === undefined ? [] : [draft]) : one.live;
    if (!stages.length) continue;
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{
        record: string;
        number: string | null;
        id: string;
        line: string;
        cents: string;
      }>(
        `SELECT l.record_id::text AS id, h.record_id::text AS record, h.${column(one.entityId, one.numberFieldId)}::text AS number, l.${link(one.lineRelationId)}::text AS line,
                coalesce(round(l.${column(one.lines.entityId, one.lines.amountFieldId)}*100),0)::text AS cents
           FROM ${fulfillmentTable(entity(one.entityId))} h JOIN ${fulfillmentTable(entity(one.lines.entityId))} l
             ON (l.tenant_id,l.environment_id,l.${link(one.lines.relationId)})=(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${quoted(entity(one.entityId).legalEntity!.column)}=$3
            AND l.${link(one.lineRelationId)}=ANY($4::uuid[]) AND h.${column(one.entityId, one.stateFieldId)}=ANY($5)
            AND h.archived_at IS NULL AND l.archived_at IS NULL ORDER BY 2,3,1`,
        [
          scope.tenantId,
          scope.environmentId,
          scope.company,
          [...lineIds],
          stages,
        ],
      ),
    );
    for (const row of rows)
      notes.push({
        entityId: one.entityId,
        recordId: row.record,
        number: row.number ?? 'A credit note',
        creditLineId: row.id,
        lineId: row.line,
        cents: BigInt(row.cents),
      });
  }
  return notes;
}

type CreditNote = Awaited<ReturnType<typeof creditLinesOn>>[number];
/** The same, in the same order; the rows of a page of charges ask together. */
export async function creditNotesOn(
  onClient: OnClient,
  reads: CreditReads,
  invoiceEntityId: string,
  lineIds: readonly string[],
  drafts = false,
): Promise<readonly CreditNote[]> {
  const found = await pageSetRead(
    `credit-notes:${reads.scope.company}:${invoiceEntityId}:${String(drafts)}`,
    lineIds,
    async (ids) => {
      const notes = await onClient((client) =>
        creditLinesOn(client, reads, invoiceEntityId, ids, drafts),
      );
      const byLine = new Map<string, (readonly [number, CreditNote])[]>();
      for (const [at, note] of notes.entries())
        byLine.set(note.lineId, [
          ...(byLine.get(note.lineId) ?? []),
          [at, note],
        ]);
      return byLine;
    },
  );
  return [...found.values()]
    .flat()
    .sort(([a], [b]) => a - b)
    .map(([, note]) => note);
}

/**
 * BATCH-258 (CREDIT-PART-1 beside BILL-AT-CAP-1): what issued credit notes took
 * back of some invoice lines, in cents. A credit names the line it takes back
 * and stands from its issue until it is voided; what limits it stays the
 * database's own count (0241).
 */
export async function creditedOnLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operations: unknown,
  scope: CreditReads['scope'],
  invoiceEntityId: string,
  lineIds: readonly string[],
): Promise<bigint> {
  const notes = await creditLinesOn(
    client,
    { storage, operations, scope },
    invoiceEntityId,
    lineIds,
  );
  return notes.reduce((sum, { cents }) => sum + cents, 0n);
}

/** HIRE-CORRECT-1: what of other credit notes was used on some invoices. They
 * name no line, so nobody can tell what of an invoice they were for. */
export async function looseCreditsOn(
  onClient: OnClient,
  reads: CreditReads,
  invoiceEntityId: string,
  invoiceIds: readonly string[],
): Promise<readonly { readonly number: string; readonly cents: string }[]> {
  const found = await pageSetRead(
    `loose-credits:${reads.scope.company}:${invoiceEntityId}`,
    invoiceIds,
    async (ids) => {
      const uses = await onClient((client) =>
        looseCreditUses(client, reads, invoiceEntityId, ids),
      );
      const byInvoice = new Map<string, LooseUse[]>();
      for (const use of uses)
        byInvoice.set(use.invoice, [
          ...(byInvoice.get(use.invoice) ?? []),
          use,
        ]);
      return byInvoice;
    },
  );
  // Of one kind of credit under one number: one sum, over all these invoices.
  const sums = new Map<number, { number: string; cents: bigint }>();
  for (const { at, number, cents } of [...found.values()].flat()) {
    const had = sums.get(at) ?? { number, cents: 0n };
    sums.set(at, { number, cents: had.cents + BigInt(cents) });
  }
  return [...sums]
    .sort(([a], [b]) => a - b)
    .map(([, { number, cents }]) => ({ number, cents: String(cents) }));
}
interface LooseUse {
  readonly invoice: string;
  /** The place of its credit among all that were found. */
  readonly at: number;
  readonly number: string;
  readonly cents: string;
}
async function looseCreditUses(
  client: PoolClient,
  { storage, operations, scope }: CreditReads,
  invoiceEntityId: string,
  invoiceIds: readonly string[],
): Promise<readonly LooseUse[]> {
  const bindings = (
    operations as readonly {
      readonly openItem?: {
        readonly item?: { readonly credits?: OpenItemTypeBinding['credits'] };
      };
    }[]
  ).flatMap(({ openItem }) =>
    openItem?.item?.credits?.invoice.entityId === invoiceEntityId
      ? [openItem.item.credits]
      : [],
  );
  const byLine = new Set(
    bindings.flatMap(({ creditors }) => creditors.map((one) => one.entityId)),
  );
  const uses = new Map(
    bindings.flatMap((one) =>
      one.uses
        .filter(({ credit }) => !byLine.has(credit.entityId))
        .map((use) => [use.application.entityId, use] as const),
    ),
  );
  const missing = () => new Error('A credit note has no storage');
  const entity = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? missingEntity();
  const missingEntity = (): never => {
    throw missing();
  };
  const column = (id: string, field: string) =>
    quoted(
      (
        entity(id).columns.find((c) => c.canonicalFieldId === field) ??
        missingEntity()
      ).physicalName,
    );
  const link = (id: string) =>
    quoted(
      (storage.relations.find((r) => r.relationId === id) ?? missingEntity())
        .relationColumn.physicalName,
    );
  const found: LooseUse[] = [];
  let at = -1;
  for (const { application, credit } of uses.values()) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ number: string | null; invoice: string; cents: string }>(
        `SELECT c.${column(credit.entityId, credit.numberFieldId)}::text AS number, a.${link(application.targetRelationId)}::text AS invoice, round(sum(a.${column(application.entityId, application.amountFieldId)})*100)::text AS cents
           FROM ${fulfillmentTable(entity(application.entityId))} a JOIN ${fulfillmentTable(entity(credit.entityId))} c
             ON (c.tenant_id,c.environment_id,c.record_id)=(a.tenant_id,a.environment_id,a.${link(application.sourceRelationId)})
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND c.${quoted((entity(credit.entityId).legalEntity ?? missingEntity()).column)}=$3
            AND a.${link(application.targetRelationId)}=ANY($4::uuid[]) AND a.archived_at IS NULL
          GROUP BY 1, 2 ORDER BY 1, 2`,
        [scope.tenantId, scope.environmentId, scope.company, [...invoiceIds]],
      ),
    );
    for (const [k, row] of rows.entries()) {
      if (k === 0 || rows[k - 1]!.number !== row.number) at += 1;
      found.push({
        invoice: row.invoice,
        at,
        number: row.number ?? 'A credit note',
        cents: row.cents,
      });
    }
  }
  return found;
}

/** CREDIT-AHEAD-1: the supplied key of one credit line for time not used:
 * record first, so a record's own are one prefix; then the invoice line and
 * how many such credits it had, so two presses never write the same twice. */
export const unusedTimeKey = (
  entityId: string,
  recordId: string,
  ...line: readonly [] | readonly [invoiceLineId: string, count: number]
) => JSON.stringify(['$unused', entityId, recordId, ...line]);

/** The credit lines the button for time not used made for one record, not
 * voided: those issued, and those that stand on a draft or stood on one that
 * was removed. */
export const unusedTimeCreditLines = async (
  client: PoolClient,
  company: string,
  entityId: string,
  recordId: string,
): Promise<readonly UnusedTimeCredit[]> =>
  (await unusedTimeCreditsOf(client, company, entityId, [recordId])).get(
    recordId,
  ) ?? [];
interface UnusedTimeCredit {
  readonly creditLineId: string;
  readonly invoiceLineId: string;
  readonly count: number;
  readonly issued: boolean;
}
/** The same; the rows of a page of charges ask together. */
export const unusedTimeCreditsOnPage = async (
  onClient: OnClient,
  company: string,
  entityId: string,
  recordId: string,
): Promise<readonly UnusedTimeCredit[]> =>
  (
    await pageSetRead(
      `unused-time:${company}:${entityId}`,
      [recordId],
      (records) =>
        onClient((client) =>
          unusedTimeCreditsOf(client, company, entityId, records),
        ),
    )
  ).get(recordId) ?? [];
async function unusedTimeCreditsOf(
  client: PoolClient,
  company: string,
  entityId: string,
  records: readonly string[],
): Promise<ReadonlyMap<string, readonly UnusedTimeCredit[]>> {
  const { rows } = await client.query<{
    record: string;
    credit_line: string;
    invoice_line: string;
    count: number;
    issued: boolean;
  }>(
    `SELECT asked.record, s.line_id::text AS credit_line, s.supply_key::jsonb->>3 AS invoice_line,
            (s.supply_key::jsonb->>4)::int AS count, s.issued
       FROM unnest($3::text[],$4::text[]) asked(record,prefix)
      CROSS JOIN LATERAL platform.open_item_supplied_by_key_prefix($1,$2,asked.prefix) s WHERE NOT s.released`,
    [
      DOCGEN_CAPABILITY,
      company,
      [...records],
      records.map(
        (recordId) => `${unusedTimeKey(entityId, recordId).slice(0, -1)},`,
      ),
    ],
  );
  const found = new Map<string, UnusedTimeCredit[]>();
  for (const row of rows)
    found.set(row.record, [
      ...(found.get(row.record) ?? []),
      {
        creditLineId: row.credit_line,
        invoiceLineId: row.invoice_line,
        count: row.count,
        issued: row.issued,
      },
    ]);
  return found;
}

/** What issued credits took back of each issued line. `own` counts as not billed,
 * so the charges bill it again where it is owed; of `other` nobody can tell what
 * it was for. */
export type LineCredits = ReadonlyMap<
  string,
  { readonly own: bigint; readonly other: bigint }
>;
/**
 * CREDIT-AHEAD-1 and HIRE-CORRECT-1: which credits the charges bill again. Under a
 * rule that gives time back (`givesBack`) those of its own button; and under every
 * rule all of them on a line that billed a hand-over which was taken back
 * (`again`): such a line was too much as a whole, whoever credited it.
 */
export async function creditsByLine(
  onClient: OnClient,
  reads: CreditReads,
  of: {
    readonly invoiceEntityId: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly givesBack: boolean;
    readonly again: string | undefined;
  },
  lines: readonly Pick<
    BillingCoverageLine,
    'lineId' | 'issued' | 'released' | 'fence'
  >[],
): Promise<LineCredits> {
  const { scope } = reads;
  const undone = new Set(
    lines.flatMap((line) =>
      ofEarlierBooking(line, of.again) ? [line.lineId] : [],
    ),
  );
  const own = new Set(
    of.givesBack
      ? (
          await unusedTimeCreditsOnPage(
            onClient,
            scope.company,
            of.entityId,
            of.recordId,
          )
        ).map((line) => line.creditLineId)
      : [],
  );
  const found = new Map<string, { own: bigint; other: bigint }>();
  for (const credit of await creditNotesOn(
    onClient,
    reads,
    of.invoiceEntityId,
    lines.flatMap((line) =>
      line.issued && !line.released ? [line.lineId] : [],
    ),
  )) {
    const had = found.get(credit.lineId) ?? { own: 0n, other: 0n };
    had[
      undone.has(credit.lineId) || own.has(credit.creditLineId)
        ? 'own'
        : 'other'
    ] += credit.cents;
    found.set(credit.lineId, had);
  }
  return found;
}

/** PAUSE-RENT-1: the same while time goes on. Later bills take off the running
 * time themselves; `credited` is what was given back of the rest (`ended`). */
export function endedStillTooMuch<
  Over extends { readonly cents: string; readonly ended?: string },
>(over: Over, credited: bigint): Over | null {
  const ended = BigInt(over.ended ?? '0');
  const left = credited < ended ? ended - credited : 0n;
  const cents = BigInt(over.cents) - ended + left;
  return cents > 0n
    ? { ...over, cents: String(cents), ended: String(left) }
    : null;
}

/** What is still too much once credits were given; null when they cover it. */
export function stillTooMuch<
  Over extends { readonly cents: string; readonly goesOn: boolean },
>(over: Over, credited: bigint): Over | null {
  const left = BigInt(over.cents) - credited;
  return left > 0n ? { ...over, cents: String(left) } : null;
}
