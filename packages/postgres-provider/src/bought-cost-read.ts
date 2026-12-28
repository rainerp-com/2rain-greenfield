/**
 * LAST-RULES-1: what suppliers really charged for a line that is linked to a
 * bought line, for the rule "A cost that comes in higher" (`bill-rules.ts`).
 * What a bought line is, at which stages of its order it still counts, and
 * which bills and credits name it, is what the owner says once, under "Ordered
 * cost" (`ordered-cost.ts`). Reads only, in the transaction of whoever asks and
 * under the module role: the figure is right whoever presses, and is never told.
 */
import {
  differenceOwed,
  lineMark,
  withPercent,
  type BillDifference,
  type BillRules,
} from '../../canonical-model/src/bill-rules.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import {
  type BoundOrderedCost,
  type CountedIn,
  orderedCostsFor,
  stillOrdered,
} from '../../canonical-model/src/ordered-cost.js';
import { billButtonsOf } from '../../runtime/src/bill-stages.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  columnOf,
  entityOf,
  HERE,
  type StandsScope,
  whatStandsOf,
} from './billed-stands.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { letGoLines } from './let-go.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { asRuntime } from './record-facts.js';
import { unitCode } from './unit-factors-read.js';

/** Exact decimals are integers of nine places; a cent is seven of them. */
const CENT = 10_000_000n;

/** Why nobody but a person can say what a line did cost: another line names the
 * same bought line, and nothing divides its bill; its bills and its order are
 * not all in one currency; or the order goes by quantity and a bill says none in
 * its unit, so what is still to come is not known. */
export type ByHand = 'shared' | 'currency' | 'unit';
/** What came in for one line. `passedOver`: a standing bill for what it is
 * linked to is a cost of another record and is in no figure here. */
export type BoughtCost = { readonly passedOver: boolean } & (
  | {
      readonly cents: bigint;
      readonly currency: string;
      /** Of it, what is not billed yet, at the order's price. */
      readonly toCome: bigint;
      /** It goes by quantity and a bill says none in the order's unit: nothing
       * is counted as still to come, and more may be. */
      readonly mayCome: boolean;
    }
  | { readonly byHand: ByHand }
  /** Nothing of it is billed for this record. */
  | { readonly nothing: true }
);

/** The lines a rule speaks of, as its button bills them. */
export interface BoughtRule {
  readonly sourceEntityId: string;
  /** From such a line to its record. */
  readonly linesRelationId: string;
  readonly rules: BillRules | undefined;
}

/**
 * What a line did cost, in cents: the figure a person typed where there is one,
 * else what suppliers charged for it. `why` is what a person has to be told: a
 * typed figure that stands in place of another one, or why there is none.
 */
function cameInAt(
  typed: bigint | null | undefined,
  bought: BoughtCost | undefined,
  currency: string | null,
): {
  readonly actual: bigint | null | undefined;
  readonly why?: 'typed' | ByHand;
  readonly toCome?: bigint;
  readonly mayCome?: boolean;
} {
  if (typed !== null)
    return bought && 'cents' in bought && typed !== bought.cents
      ? { actual: typed, why: 'typed' }
      : { actual: typed };
  if (!bought || 'nothing' in bought) return { actual: null };
  if ('byHand' in bought) return { actual: null, why: bought.byHand };
  return bought.currency === currency
    ? {
        actual: bought.cents,
        toCome: bought.toCome,
        mayCome: bought.mayCome,
      }
    : { actual: null, why: 'currency' };
}

/**
 * What a line owes over all its bills because it came in at another cost, in
 * cents. Only where it is billed at the price of its expected cost: any other
 * amount was somebody's own, and theirs to look at. A line that is agreed as
 * one total does not grow by what a supplier billed.
 */
export function differenceOf(
  rule: BillDifference,
  line: {
    readonly price: bigint | null | undefined;
    readonly expected: bigint | null | undefined;
    readonly typed: bigint | null | undefined;
    readonly bought: BoughtCost | undefined;
    readonly agreed: boolean;
    readonly currency: string | null;
  },
) {
  const { price, expected } = line;
  const priced =
    price != null &&
    expected != null &&
    price === withPercent(expected, rule.percent);
  const came = cameInAt(
    line.typed,
    line.agreed ? undefined : line.bought,
    line.currency,
  );
  return {
    ...came,
    priced,
    owed:
      priced && price > 0n
        ? differenceOwed(expected, came.actual, rule.percent)
        : null,
  };
}

/** The order a rule's bought lines stand on, and how the two are linked. */
function boughtOrder(
  { storage, view }: Pick<StandsScope, 'storage' | 'view'>,
  { sourceEntityId, rules }: BoughtRule,
) {
  const relationId = rules?.difference?.bought?.relationId;
  const link = storage.relations.find((r) => r.relationId === relationId);
  if (!link) return null;
  const bound = orderedCostsFor(
    view.projections.surface.payload,
    sourceEntityId,
  ).find(
    ({ lineEntityId }) =>
      lineEntityId === link.targetEntityId ||
      lineEntityId === link.sourceEntityId,
  );
  if (!bound) throw new Error('The release has no such ordered lines');
  return { bound, link, names: bound.lineEntityId === link.targetEntityId };
}

/** The lists somebody has to be able to read to be told of such a figure. */
export function boughtReads(
  scope: Pick<StandsScope, 'storage' | 'view'>,
  rule: BoughtRule,
): readonly string[] {
  const order = boughtOrder(scope, rule);
  if (!order) return [];
  const { bound } = order;
  return [
    bound.orderEntityId,
    bound.lineEntityId,
    ...[...bound.bills, ...(bound.credits ?? [])].flatMap((paper) => [
      paper.entityId,
      paper.lineEntityId,
    ]),
  ];
}

/** Those of these lists that this person may not read, or of which they see only
 * their own records: a part of them would read as the whole. */
export async function boughtUnread(
  view: RequestRuntimeView,
  queries: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewOwnRecordsOnly'
  >,
  company: string,
  entityIds: readonly string[],
): Promise<readonly string[]> {
  const unread: string[] = [];
  for (const entityId of entityIds) {
    const queryId = pinnedRecordReadQuery(view, entityId)?.queryId;
    // An answer that cannot be had is a no, as `readableRecordTypes` has it.
    const whole =
      queryId !== undefined &&
      (await queries
        .previewEligibility(view, queryId, company)
        .then(
          async (answer) =>
            answer === 'eligible' &&
            !(await queries.previewOwnRecordsOnly(view, queryId, [company])),
        )
        .catch(() => false));
    if (!whole) unread.push(entityId);
  }
  return unread;
}

interface PaperLine {
  readonly id: string;
  /** The line it names: of an order, or of a bill. */
  readonly of: string;
  /** The record it is a cost of; null where it names none. */
  readonly record: string | null;
  readonly currency: string;
  readonly amount: string;
  readonly quantity: string | null;
  readonly unit: string | null;
  /** Its type, and the link by which it names that record. */
  readonly lineEntityId: string;
  readonly costRelationId: string;
}

/** The lines of standing papers of one type that name one of these lines. */
async function paperLines(
  { client, storage, company }: StandsScope,
  paper: BoundOrderedCost['bills'][number] | Credit,
  relationIds: readonly string[],
  named: readonly string[],
): Promise<readonly PaperLine[]> {
  if (!relationIds.length || !named.length) return [];
  const line = entityOf(storage, paper.lineEntityId);
  const head = entityOf(storage, paper.entityId);
  const of = (id: string) => `l.${columnOf(storage, line, id)}`;
  // A line stands for the first of these links that is set.
  const first = `coalesce(${relationIds.map(of).join(', ')})`;
  const counted = (field: keyof CountedIn) =>
    paper.quantity ? `${of(paper.quantity[field])}::text` : 'NULL::text';
  const { rows } = await client.query<
    Omit<PaperLine, 'lineEntityId' | 'costRelationId'>
  >(
    `SELECT l.record_id::text AS id, ${first}::text AS of,
            ${of(paper.costRelationId)}::text AS record,
            h.${columnOf(storage, head, paper.currencyFieldId)}::text AS currency,
            coalesce(${of(paper.amountFieldId)}, 0)::text AS amount,
            ${counted('fieldId')} AS quantity, ${counted('unitFieldId')} AS unit
       FROM ${fulfillmentTable(line)} l
       JOIN ${fulfillmentTable(head)} h
         ON (h.tenant_id, h.environment_id, h.record_id)
          = (l.tenant_id, l.environment_id, l.${columnOf(storage, line, paper.parentRelationId)})
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND h.${identifier(head.legalEntity!.column)} = $1::uuid
        AND NOT h.${columnOf(storage, head, paper.stateFieldId)}::text = ANY($2::text[])
        AND l.archived_at IS NULL AND ${first} = ANY($3::uuid[])
      ORDER BY l.record_id`,
    [company, [...paper.notStanding], [...named]],
  );
  const { lineEntityId, costRelationId } = paper;
  return rows.map((row) => ({ ...row, lineEntityId, costRelationId }));
}
type Credit = NonNullable<BoundOrderedCost['credits']>[number];

const quantityIn = (
  row: { readonly quantity: string | null; readonly unit: string | null },
  /** As `unitCode` writes it: “Pcs” and “pcs” are one unit. */
  unit: string,
): bigint | null =>
  row.quantity !== null && unit !== '' && unitCode(row.unit) === unit
    ? decimalUnits(row.quantity)
    : null;

/** Whether a line beside this one (`l`) names the bought line (`b`) too, by any
 * link such a rule goes by: a bill for both would be charged on twice. */
function othersToo(
  { storage, view }: StandsScope,
  lineEntityId: string,
  boughtEntityId: string,
): string {
  const relationIds = new Set(
    billButtonsOf(view).flatMap(
      ({ rules }) => rules?.difference?.bought?.relationId ?? [],
    ),
  );
  const asked = storage.relations.flatMap((link) => {
    if (!relationIds.has(link.relationId)) return [];
    const from = entityOf(storage, link.sourceEntityId);
    const column = columnOf(storage, from, link.relationId);
    if (link.sourceEntityId === boughtEntityId)
      return [
        `b.${column} IS NOT NULL${link.targetEntityId === lineEntityId ? ` AND b.${column} <> l.record_id` : ''}`,
      ];
    return link.targetEntityId === boughtEntityId
      ? [
          `EXISTS (SELECT FROM ${fulfillmentTable(from)} o
             WHERE (o.tenant_id, o.environment_id) = (l.tenant_id, l.environment_id)
               AND o.${column} = b.record_id AND o.record_id <> l.record_id
               AND o.archived_at IS NULL)`,
        ]
      : [];
  });
  return asked.map((one) => `(${one})`).join(' OR ') || 'false';
}

/**
 * By line, what its bought lines cost by now: what standing bills charge for
 * them, less what suppliers credited of those bills, and for what is not billed
 * yet the price of the order, while that is at a stage at which it counts. A
 * line of which nothing is billed is not in the answer. A credit never makes a
 * part "not billed" again, so it always lowers the figure.
 */
export async function boughtCosts(
  scope: StandsScope,
  rule: BoughtRule,
  lineIds: readonly string[],
): Promise<ReadonlyMap<string, BoughtCost>> {
  const found = new Map<string, BoughtCost>();
  const order = boughtOrder(scope, rule);
  if (!order || !lineIds.length) return found;
  const { client, storage, company } = scope;
  const { bound, link, names } = order;
  const parent = storage.relations.find(
    (r) => r.relationId === rule.linesRelationId,
  );
  if (!parent) throw new Error('The release has no such lines');
  const line = entityOf(storage, parent.sourceEntityId);
  const bought = entityOf(storage, bound.lineEntityId);
  const head = entityOf(storage, bound.orderEntityId);
  const linked = `${names ? 'l' : 'b'}.${columnOf(storage, names ? line : bought, link.relationId)}`;
  const b = (id: string) => `b.${columnOf(storage, bought, id)}`;
  const { rows: pairs } = await client.query<{
    line: string;
    record: string;
    bought: string;
    others: boolean;
    amount: string | null;
    quantity: string | null;
    unit: string | null;
    currency: string;
    counts: boolean;
  }>(
    `SELECT l.record_id::text AS line, l.${columnOf(storage, line, parent.relationId)}::text AS record,
            b.record_id::text AS bought,
            ${othersToo(scope, line.entityId, bound.lineEntityId)} AS others,
            ${b(bound.amountFieldId)}::text AS amount,
            ${bound.quantity ? `${b(bound.quantity.fieldId)}::text` : 'NULL::text'} AS quantity,
            ${bound.quantity ? `${b(bound.quantity.unitFieldId)}::text` : 'NULL::text'} AS unit,
            h.${columnOf(storage, head, bound.currencyFieldId)}::text AS currency,
            h.archived_at IS NULL AND b.archived_at IS NULL
              AND h.${columnOf(storage, head, bound.stateFieldId)}::text = ANY($3::text[]) AS counts
       FROM ${fulfillmentTable(line)} l
       JOIN ${fulfillmentTable(bought)} b
         ON (b.tenant_id, b.environment_id) = (l.tenant_id, l.environment_id)
        AND ${linked} = ${names ? 'b' : 'l'}.record_id
       JOIN ${fulfillmentTable(head)} h
         ON (h.tenant_id, h.environment_id, h.record_id)
          = (b.tenant_id, b.environment_id, b.${columnOf(storage, bought, bound.parentRelationId)})
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND h.${identifier(head.legalEntity!.column)} = $1::uuid
        AND l.record_id = ANY($2::uuid[])
      ORDER BY l.record_id, b.record_id`,
    [company, [...lineIds], [...bound.stateIds]],
  );
  if (!pairs.length) return found;
  const billed: PaperLine[] = [];
  for (const bill of bound.bills)
    billed.push(
      ...(await paperLines(
        scope,
        bill,
        bill.orderRelationIds,
        pairs.map((one) => one.bought),
      )),
    );
  if (!billed.length) return found;
  const credited: PaperLine[] = [];
  for (const credit of bound.credits ?? [])
    credited.push(
      ...(await paperLines(
        scope,
        credit,
        credit.billRelations.map(({ relationId }) => relationId),
        billed.map(({ id }) => id),
      )),
    );
  const [byBought, byBill] = [byNamed(billed), byNamed(credited)];
  const elsewhere = pairs.flatMap((pair) =>
    (byBought.get(pair.bought) ?? []).flatMap((bill) =>
      bill.record !== null && bill.record !== pair.record
        ? [{ line: pair.line, bill }]
        : [],
    ),
  );
  const stoodThere = await billsFromBefore(
    scope,
    { lineEntityId: line.entityId, relationId: parent.relationId },
    elsewhere,
  );
  const byLine = new Map<string, (typeof pairs)[number][]>();
  for (const pair of pairs)
    byLine.set(pair.line, [...(byLine.get(pair.line) ?? []), pair]);
  for (const [lineId, own] of byLine) {
    let units = 0n;
    let toCome = 0n;
    let any = false;
    let shared = false;
    let unknown = false;
    let mayCome = false;
    let passedOver = false;
    const currencies = new Set<string>();
    for (const pair of own) {
      // Whoever it was billed for, a piece that is billed does not come again;
      // only what is a cost of this record is added up.
      const every = byBought.get(pair.bought) ?? [];
      const bills = every.filter(
        ({ id, record }) =>
          record === null ||
          record === pair.record ||
          // A line that was moved keeps the bills written while it stood there.
          stoodThere.has(`${lineId} ${id}`),
      );
      passedOver ||= bills.length < every.length;
      if (bills.length) {
        any = true;
        shared ||= pair.others;
      }
      for (const bill of bills) {
        currencies.add(bill.currency);
        units += decimalUnits(bill.amount);
        for (const credit of byBill.get(bill.id) ?? [])
          if ([null, pair.record, bill.record].includes(credit.record)) {
            currencies.add(credit.currency);
            units -= decimalUnits(credit.amount);
          }
      }
      if (!pair.counts || pair.amount === null) continue;
      const unit = unitCode(pair.unit);
      const { rest, counted } = stillOrdered(
        decimalUnits(pair.amount),
        quantityIn(pair, unit),
        every.map((bill) => ({
          amount: decimalUnits(bill.amount),
          quantity: quantityIn(bill, unit),
        })),
      );
      if (rest === 0n) {
        // Nothing says how many pieces it was: more of them may still come.
        mayCome ||= !!bound.quantity && every.length > 0 && !counted;
        continue;
      }
      currencies.add(pair.currency);
      if (every.length && !counted) {
        // The owner chose to go by quantity: amounts never stand in for it.
        unknown ||= !!bound.quantity;
        for (const bill of every) currencies.add(bill.currency);
      }
      toCome += rest;
    }
    units += toCome;
    if (!any) {
      if (passedOver) found.set(lineId, { passedOver, nothing: true });
      continue;
    }
    const [currency] = currencies;
    const byHand: ByHand | null = shared
      ? 'shared'
      : currencies.size !== 1
        ? 'currency'
        : unknown
          ? 'unit'
          : null;
    found.set(
      lineId,
      byHand
        ? { passedOver, byHand }
        : {
            passedOver,
            cents: units / CENT,
            currency: currency!,
            toCome: toCome / CENT,
            mayCome,
          },
    );
  }
  return found;
}

/** Lines of papers by the line they name. */
function byNamed(
  lines: readonly PaperLine[],
): ReadonlyMap<string, PaperLine[]> {
  const found = new Map<string, PaperLine[]>();
  for (const line of lines)
    found.set(line.of, [...(found.get(line.of) ?? []), line]);
  return found;
}

/**
 * Of bills that name another record than the one a line stands on, those that
 * were written while the line stood there, as `line bill`: from its arrival on
 * that record to its leaving, as its history says; moved away, back and away
 * again included. Any other bill of that record is for somebody else.
 */
async function billsFromBefore(
  { client }: StandsScope,
  line: { readonly lineEntityId: string; readonly relationId: string },
  asked: readonly { readonly line: string; readonly bill: PaperLine }[],
): Promise<ReadonlySet<string>> {
  const found = new Set<string>();
  if (!asked.length) return found;
  // The history is read by the login itself, which is told whose it is.
  const { rows: at } = await client.query<{ tenant: string; env: string }>(
    `SELECT north_star_internal.trusted_tenant_id()::text AS tenant,
            north_star_internal.trusted_environment_id()::text AS env`,
  );
  const mine = [at[0]!.tenant, at[0]!.env];
  const [moves, written] = await asRuntime(client, async () => {
    const { rows: moved } = await client.query<{
      line: string;
      from: string | null;
      to: string | null;
      at: string;
    }>(
      `SELECT d.record_id AS line, d.stored_order::text AS at,
              c #>> '{oldState,value}' AS from, c #>> '{newState,value}' AS to
         FROM platform.trust_business_change_documents d
        CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
        WHERE (d.tenant_id, d.environment_id) = ($1::uuid, $2::uuid)
          AND d.record_type = $3 AND d.record_id = ANY($4::text[])
          AND d.invocation_outcome = 'SUCCEEDED' AND c->>'fieldId' = $5
        ORDER BY d.stored_order`,
      [
        ...mine,
        line.lineEntityId,
        [...new Set(asked.map((one) => one.line))],
        auditFieldId(line.relationId),
      ],
    );
    // A bill line is written when it comes to name its record.
    const when = new Map<string, bigint>();
    const papers = new Map(
      asked.map(({ bill }) => [bill.costRelationId, bill.lineEntityId]),
    );
    for (const [costRelationId, entityId] of papers) {
      const { rows } = await client.query<{ id: string; at: string }>(
        `SELECT d.record_id AS id, coalesce(max(d.stored_order) FILTER (WHERE EXISTS (
                  SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId' = $5)),
                min(d.stored_order))::text AS at
           FROM platform.trust_business_change_documents d
          WHERE (d.tenant_id, d.environment_id) = ($1::uuid, $2::uuid)
            AND d.record_type = $3 AND d.record_id = ANY($4::text[])
            AND d.invocation_outcome = 'SUCCEEDED'
          GROUP BY d.record_id`,
        [
          ...mine,
          entityId,
          asked.map(({ bill }) => bill.id),
          auditFieldId(costRelationId),
        ],
      );
      for (const row of rows) when.set(row.id, BigInt(row.at));
    }
    return [moved, when] as const;
  });
  const history = new Map<string, (typeof moves)[number][]>();
  for (const move of moves)
    history.set(move.line, [...(history.get(move.line) ?? []), move]);
  for (const { line: id, bill } of asked) {
    const then = written.get(bill.id);
    const own = history.get(id);
    if (then === undefined || !own) continue;
    const last = own.filter((one) => BigInt(one.at) < then).at(-1);
    if ((last ? last.to : own[0]!.from) === bill.record)
      found.add(`${id} ${bill.id}`);
  }
  return found;
}

/** Of these lines, those with something to say: they came in dearer than they
 * were expected to, or a difference was charged on (`charged`) for a supplier's
 * bill that is there no more. */
export async function worthALook(
  scope: StandsScope,
  rule: BoughtRule,
  lineIds: readonly string[],
  charged: ReadonlySet<string>,
): Promise<readonly string[]> {
  const costs = await boughtCosts(scope, rule, lineIds);
  const { storage } = scope;
  const line = entityOf(
    storage,
    storage.relations.find((r) => r.relationId === rule.linesRelationId)!
      .sourceEntityId,
  );
  const known = [...costs].flatMap(([id, cost]) =>
    'cents' in cost ? [{ id, cents: String(cost.cents) }] : [],
  );
  const gone = lineIds.filter((id) => {
    const cost = costs.get(id);
    return charged.has(id) && (!cost || 'nothing' in cost);
  });
  if (!known.length) return gone;
  const { rows } = await scope.client.query<{ id: string }>(
    `SELECT l.record_id::text AS id
       FROM jsonb_to_recordset($1::jsonb) AS c(id uuid, cents numeric)
       JOIN ${fulfillmentTable(line)} l ON l.record_id = c.id
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND c.cents > 100 * l.${columnOf(storage, line, rule.rules!.difference!.expectedFieldId)}`,
    [JSON.stringify(known)],
  );
  return [...gone, ...rows.map(({ id }) => id)];
}

/** What a customer was charged on for a line, over its issued bills. */
export interface ChargedOn {
  /** What it owes beyond this comes on top. A difference counts whole while
   * anything of it is left with the customer, as every billed line does: a part
   * given back for goodwill is not billed again. It counts no more once all of
   * it was credited, unless it is never to be billed again. */
  readonly counts: bigint;
  /** Of it, what the customer still pays. */
  readonly stands: bigint;
  /** What was credited in full, and may so be billed again. */
  readonly credited: bigint;
}
/** By line, from the issued bill lines that charge a difference. */
export async function chargedOn(
  scope: StandsScope,
  issued: readonly {
    readonly line_id: string;
    readonly sources: readonly {
      readonly recordId: string;
      readonly difference?: { readonly cents: string } | undefined;
    }[];
  }[],
): Promise<ReadonlyMap<string, ChargedOn>> {
  const charged = new Map<string, ChargedOn>();
  const rows = issued.flatMap(({ line_id, sources }) => {
    const { recordId, difference } = sources[0]!;
    return difference
      ? [{ id: line_id, of: recordId, cents: BigInt(difference.cents) }]
      : [];
  });
  if (!rows.length) return charged;
  const ids = rows.map(({ id }) => id);
  const { left } = await whatStandsOf(scope, ids);
  const letGo = await asRuntime(scope.client, () =>
    letGoLines(scope.client, ids),
  );
  for (const { id, of, cents } of rows) {
    const rest = left(id);
    const now = rest === undefined ? cents : rest / CENT;
    const stands = now < 0n ? 0n : now > cents ? cents : now;
    const counts = letGo.has(id) || stands > 0n ? cents : 0n;
    const before = charged.get(of);
    charged.set(of, {
      counts: (before?.counts ?? 0n) + counts,
      stands: (before?.stands ?? 0n) + stands,
      credited: (before?.credited ?? 0n) + cents - counts,
    });
  }
  return charged;
}

/**
 * Asked at Issue: of these drafted lines, the ones that bill a difference whose
 * supplier's side moved since (a bill came, was taken back or was credited). The
 * line itself did not change, so nothing else would say it.
 */
export async function movedDifferences(
  scope: StandsScope,
  rows: readonly {
    readonly line_id: string;
    readonly currency: string;
    readonly sources: readonly {
      readonly entityId: string;
      readonly recordId: string;
      readonly difference?: { readonly of?: string };
    }[];
  }[],
): Promise<ReadonlySet<string>> {
  const moved = new Set<string>();
  const { client, storage, view } = scope;
  for (const { line_id, currency, sources } of rows) {
    const [first, record] = sources;
    const was = first?.difference?.of;
    if (was === undefined || !record) continue;
    let stands = false;
    for (const { rules, target } of billButtonsOf(view, record.entityId)) {
      const { difference, marks } = rules ?? {};
      if (
        !difference ||
        target.kind !== 'bill' ||
        target.lines.kind !== 'relation'
      )
        continue;
      const { relationId, amountFieldId } = target.lines;
      const line = entityOf(storage, first!.entityId);
      if (
        storage.relations.find((r) => r.relationId === relationId)
          ?.sourceEntityId !== line.entityId
      )
        continue;
      const cell = (id: string) => `${columnOf(storage, line, id)}::text`;
      const own = (
        await client.query<
          Record<'price' | 'expected' | 'typed' | 'mark', string | null>
        >(
          `SELECT ${cell(amountFieldId)} AS price, ${cell(difference.expectedFieldId)} AS expected,
                  ${cell(difference.actualFieldId)} AS typed, ${marks ? cell(marks.fieldId) : 'NULL::text'} AS mark
             FROM ${fulfillmentTable(line)} WHERE ${HERE} AND record_id = $1`,
          [first!.recordId],
        )
      ).rows[0];
      if (!own) continue;
      const cents = (value: string | null) =>
        value === null ? null : decimalUnits(value) / CENT;
      const bought = (
        await boughtCosts(
          scope,
          {
            sourceEntityId: record.entityId,
            linesRelationId: relationId,
            rules,
          },
          [first!.recordId],
        )
      ).get(first!.recordId);
      const { owed } = differenceOf(difference, {
        price: cents(own.price),
        expected: cents(own.expected),
        typed: cents(own.typed),
        bought,
        agreed: lineMark(marks, own.mark).kind === 'agreed',
        currency,
      });
      stands ||= String(owed) === was;
    }
    if (!stands) moved.add(line_id);
  }
  return moved;
}
