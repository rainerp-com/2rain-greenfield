import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import {
  ofEarlierBooking,
  type BillingCoverageLine,
} from '../../canonical-model/src/billing-charge-set.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import { suppliedBills } from './docgen-open-drafts.js';
import {
  isOpenItemIssue,
  type OpenItemOperationBinding,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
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
type Credits = NonNullable<OpenItemTypeBinding['credits']>;
type Use = Credits['uses'][number];

function creditTables(storage: StorageTargetPayloadV1) {
  const missing = () => new Error('A credit note has no storage');
  const entity = (id: string) => {
    const [one, more] = storage.entities.filter((e) => e.entityId === id);
    if (!one?.legalEntity || more) throw missing();
    return one;
  };
  const column = (id: string, field: string) => {
    const [one, more] = entity(id).columns.filter(
      (c) => c.canonicalFieldId === field,
    );
    if (!one || more) throw missing();
    return quoted(one.physicalName);
  };
  const link = (source: string, relation: string, target: string) => {
    const [one, more] = storage.relations.filter(
      (r) =>
        r.sourceEntityId === source &&
        r.relationId === relation &&
        r.targetEntityId === target,
    );
    if (!one || more) throw missing();
    return quoted(one.relationColumn.physicalName);
  };
  const table = (id: string) => fulfillmentTable(entity(id));
  const owner = (id: string) => quoted(entity(id).legalEntity!.column);

  // The named invoice line must belong to the same invoice as the header.
  // IDs can recur in another type or another company, even for a child.
  const credited = (one: Creditor, invoice: Credits['invoice']) => {
    const h = one.entityId,
      l = one.lines.entityId,
      b = invoice.lines.entityId,
      i = invoice.entityId;
    const parent = link(l, one.lines.relationId, h);
    const named = link(l, one.lineRelationId, b);
    const bill = link(h, one.invoiceRelationId, i);
    return {
      line: `l.${named}`,
      amount: `l.${column(l, one.lines.amountFieldId)}`,
      from: `FROM ${table(h)} h JOIN ${table(l)} l
          ON (l.tenant_id,l.environment_id,l.${owner(l)},l.${parent})=(h.tenant_id,h.environment_id,h.${owner(h)},h.record_id)
         JOIN ${table(b)} b
          ON (b.tenant_id,b.environment_id,b.${owner(b)},b.record_id,b.${link(b, invoice.lines.relationId, i)})=
             (h.tenant_id,h.environment_id,h.${owner(h)},l.${named},h.${bill})
         JOIN ${table(i)} i
          ON (i.tenant_id,i.environment_id,i.${owner(i)},i.record_id)=(h.tenant_id,h.environment_id,h.${owner(h)},h.${bill})
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${owner(h)}=$3
          AND h.${column(h, one.stateFieldId)}=ANY($5)
          AND h.archived_at IS NULL AND l.archived_at IS NULL`,
    };
  };
  return { table, owner, link, column, credited };
}

type CreditScope = CreditReads['scope'];
type AppliedCredit = {
  entity: string;
  record: string;
  invoice: string;
  number: string | null;
  amount: string;
  cents: string;
};

/** The amount from one credit can be split over distinct application types.
 * Group on its stored identity. The review reads no number here. It asks
 * for one later through the person's own permitted record query. */
async function appliedCredits(
  client: PoolClient,
  names: ReturnType<typeof creditTables>,
  scope: CreditScope,
  invoice: string,
  ids: readonly string[],
  uses: readonly Use[],
  numbers: boolean,
) {
  const { table, link, column, owner } = names;
  const groups = new Map<string, Map<string, Use>>();
  for (const use of uses) {
    const group = groups.get(use.credit.entityId) ?? new Map<string, Use>();
    group.set(use.application.entityId, use);
    groups.set(use.credit.entityId, group);
  }
  const result: AppliedCredit[] = [];
  for (const [source, group] of groups) {
    const rows = [...group.values()];
    const number = numbers
      ? `c.${column(source, rows[0]!.credit.numberFieldId)}::text`
      : 'NULL::text';
    const pieces = rows.map(({ application: app }) => {
      const a = app.entityId;
      const target = link(a, app.targetRelationId, invoice);
      return `SELECT a.${link(a, app.sourceRelationId, source)} AS source,
                    a.${target} AS invoice, a.${column(a, app.amountFieldId)} AS amount
              FROM ${table(a)} a
             WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.${owner(a)}=$3
               AND a.${target}=ANY($4::uuid[]) AND a.archived_at IS NULL`;
    });
    const got = await client.query<Omit<AppliedCredit, 'entity'>>(
      `SELECT c.record_id::text AS record, u.invoice::text AS invoice, ${number} AS number,
          sum(u.amount)::text AS amount, round(sum(u.amount)*100)::text AS cents
        FROM (${pieces.join(' UNION ALL ')}) u
        JOIN ${table(source)} c ON (c.tenant_id,c.environment_id,c.${owner(source)},c.record_id)=($1,$2,$3,u.source)
        JOIN ${table(invoice)} i ON (i.tenant_id,i.environment_id,i.${owner(invoice)},i.record_id)=($1,$2,$3,u.invoice)
       WHERE c.archived_at IS NULL
       GROUP BY 1,2,3 ORDER BY 3,1,2`,
      [scope.tenantId, scope.environmentId, scope.company, [...ids]],
    );
    for (const row of got.rows) result.push({ entity: source, ...row });
  }
  return result;
}

/** When the books have not started the posting plan supplies no credit list.
 * Read the same pairs under the module role, without reading any labels. */
export async function creditsBeforeBooks(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: CreditScope,
  credits: Credits,
  invoice: string,
  own: { entity: string; record: string },
) {
  const names = creditTables(storage);
  const key = (entity: string, record: string) =>
    JSON.stringify([entity, record]);
  const posting = key(own.entity, own.record);
  const found = new Map<
    string,
    { entity: string; record: string; amount: string }
  >();
  for (const creditor of credits.creditors) {
    const { amount, from } = names.credited(creditor, credits.invoice);
    const { rows } = await client.query<{ record: string; amount: string }>(
      `SELECT h.record_id::text AS record, sum(${amount})::text AS amount
       ${from} AND i.record_id=$4 GROUP BY 1 ORDER BY 1`,
      [
        scope.tenantId,
        scope.environmentId,
        scope.company,
        invoice,
        creditor.live,
      ],
    );
    for (const row of rows) {
      const id = key(creditor.entityId, row.record);
      if (id !== posting) found.set(id, { entity: creditor.entityId, ...row });
    }
  }
  for (const { entity, record, amount } of await appliedCredits(
    client,
    names,
    scope,
    credits.invoice.entityId,
    [invoice],
    credits.uses,
    false,
  )) {
    const id = key(entity, record);
    if (id !== posting && !found.has(id))
      found.set(id, { entity, record, amount });
  }
  return [...found.values()];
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
  const creditors = new Map<
    string,
    { one: Creditor; invoice: Credits['invoice'] }
  >();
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
      for (const one of credits.creditors)
        creditors.set(one.entityId, { one, invoice: credits.invoice });
  }
  const names = creditTables(storage);
  for (const { one, invoice } of creditors.values()) {
    const draft = draftStage.get(one.entityId);
    const stages = drafts ? (draft === undefined ? [] : [draft]) : one.live;
    if (!stages.length) continue;
    const { line, amount, from } = names.credited(one, invoice);
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{
        record: string;
        number: string | null;
        id: string;
        line: string;
        cents: string;
      }>(
        `SELECT l.record_id::text AS id,h.record_id::text AS record,
                 h.${names.column(one.entityId, one.numberFieldId)}::text AS number,${line}::text AS line,
                 coalesce(round(${amount}*100),0)::text AS cents
           ${from} AND ${line}=ANY($4::uuid[]) ORDER BY 2,3,1`,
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

// The original supply has no type column. Resolve it against the exact
// stored pair before treating another line with the same ID as supplied.
export async function suppliedPapers(
  onClient: OnClient,
  reads: CreditReads,
  lineIds: readonly string[],
) {
  if (!lineIds.length)
    return new Map<string, { entityId: string; recordId: string }>();
  const operations = reads.operations as readonly {
    openItem?: OpenItemOperationBinding;
  }[];
  const types = [
    ...new Map(
      operations.flatMap(({ openItem }) =>
        isOpenItemIssue(openItem) && openItem.item.lines
          ? [[openItem.item.entityId, openItem] as const]
          : [],
      ),
    ).values(),
  ];
  return pageSetRead(`credit-supplies:${reads.scope.company}`, lineIds, (ids) =>
    onClient((client) =>
      withModuleRuntimeRole(client, async () => {
        const held = await suppliedBills(
          client,
          reads.storage,
          types,
          reads.scope.company,
          ids,
        );
        const match = new Map<string, { entityId: string; recordId: string }>();
        for (const [line, bill] of held) {
          if (!bill)
            throw new BillingReviewRefusal(
              'billing.issuedChargesUnmatched',
              'Two papers match a supplied line.',
            );
          match.set(line, {
            entityId: bill.binding.item.entityId,
            recordId: bill.itemId,
          });
        }
        return match;
      }),
    ),
  );
}

export async function creditsFromButton(
  onClient: OnClient,
  reads: CreditReads,
  credits: readonly CreditNote[],
  supplied: readonly UnusedTimeCredit[],
) {
  const named = new Map(
    supplied.map((line) => [line.creditLineId, line.invoiceLineId]),
  );
  const possible = credits.filter(
    (note) => named.get(note.creditLineId) === note.lineId,
  );
  const papers = await suppliedPapers(
    onClient,
    reads,
    possible.map((note) => note.creditLineId),
  );
  return new Set(
    possible.filter((note) => {
      const paper = papers.get(note.creditLineId);
      return (
        paper?.entityId === note.entityId && paper.recordId === note.recordId
      );
    }),
  );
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
  // One sum per credit across all these invoices. Its number is only a label.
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
  if (!uses.size) return [];
  const rows = await withModuleRuntimeRole(client, () =>
    appliedCredits(
      client,
      creditTables(storage),
      scope,
      invoiceEntityId,
      invoiceIds,
      [...uses.values()],
      true,
    ),
  );
  const found: LooseUse[] = [];
  const order = new Map<string, number>();
  for (const row of rows) {
    const id = JSON.stringify([row.entity, row.record]);
    if (!order.has(id)) order.set(id, order.size);
    found.push({
      invoice: row.invoice,
      at: order.get(id)!,
      number: row.number ?? 'A credit note',
      cents: row.cents,
    });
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
  const supplied = of.givesBack
    ? await unusedTimeCreditsOnPage(
        onClient,
        scope.company,
        of.entityId,
        of.recordId,
      )
    : [];
  const found = new Map<string, { own: bigint; other: bigint }>();
  const credits = await creditNotesOn(
    onClient,
    reads,
    of.invoiceEntityId,
    lines.flatMap((line) =>
      line.issued && !line.released ? [line.lineId] : [],
    ),
  );
  const own = await creditsFromButton(onClient, reads, credits, supplied);
  for (const credit of credits) {
    const had = found.get(credit.lineId) ?? { own: 0n, other: 0n };
    had[undone.has(credit.lineId) || own.has(credit) ? 'own' : 'other'] +=
      credit.cents;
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
