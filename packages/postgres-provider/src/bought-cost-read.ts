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
import { columnOf, entityOf, HERE, type StandsScope } from './billed-stands.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

/** Exact decimals are integers of nine places; a cent is seven of them. */
const CENT = 10_000_000n;

/** What came in for one line, or why nobody but a person can say it. */
export type BoughtCost =
  | { readonly cents: bigint; readonly currency: string }
  /** Another line names the same bought line, and nothing divides its bill. */
  | { readonly byHand: 'shared' }
  /** Its bills and its order are not all in one currency. */
  | { readonly byHand: 'currency' };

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
  readonly why?: 'typed' | 'shared' | 'currency';
} {
  if (typed !== null)
    return bought && 'cents' in bought && typed !== bought.cents
      ? { actual: typed, why: 'typed' }
      : { actual: typed };
  if (!bought) return { actual: null };
  if ('byHand' in bought) return { actual: null, why: bought.byHand };
  return bought.currency === currency
    ? { actual: bought.cents }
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
  const { rows } = await client.query<PaperLine>(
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
  return rows;
}
type Credit = NonNullable<BoundOrderedCost['credits']>[number];

const quantityIn = (
  row: { readonly quantity: string | null; readonly unit: string | null },
  unit: string | null,
): bigint | null =>
  row.quantity !== null && unit !== null && row.unit?.trim() === unit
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
  for (const lineId of new Set(pairs.map((one) => one.line))) {
    let units = 0n;
    let any = false;
    let shared = false;
    const currencies = new Set<string>();
    for (const pair of pairs.filter((one) => one.line === lineId)) {
      // A bill line that is a cost of another record is not for this one.
      const bills = billed.filter(
        (one) =>
          one.of === pair.bought &&
          (one.record === null || one.record === pair.record),
      );
      const unit = pair.unit?.trim() || null;
      if (bills.length) {
        any = true;
        shared ||= pair.others;
      }
      for (const bill of bills) {
        currencies.add(bill.currency);
        units += decimalUnits(bill.amount);
        for (const credit of credited)
          if (
            credit.of === bill.id &&
            (credit.record === null || credit.record === pair.record)
          ) {
            currencies.add(credit.currency);
            units -= decimalUnits(credit.amount);
          }
      }
      const { rest } =
        pair.counts && pair.amount !== null
          ? stillOrdered(
              decimalUnits(pair.amount),
              quantityIn(pair, unit),
              bills.map((bill) => ({
                amount: decimalUnits(bill.amount),
                quantity: quantityIn(bill, unit),
              })),
            )
          : { rest: 0n };
      if (rest !== 0n) currencies.add(pair.currency);
      units += rest;
    }
    if (!any) continue;
    const [currency] = currencies;
    found.set(
      lineId,
      shared
        ? { byHand: 'shared' }
        : currencies.size !== 1
          ? { byHand: 'currency' }
          : { cents: units / CENT, currency: currency! },
    );
  }
  return found;
}

/** Of these lines, those that came in dearer than they were expected to. */
export async function dearerThanExpected(
  scope: StandsScope,
  rule: BoughtRule,
  lineIds: readonly string[],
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
  if (!known.length) return [];
  const { rows } = await scope.client.query<{ id: string }>(
    `SELECT l.record_id::text AS id
       FROM jsonb_to_recordset($1::jsonb) AS c(id uuid, cents numeric)
       JOIN ${fulfillmentTable(line)} l ON l.record_id = c.id
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND c.cents > 100 * l.${columnOf(storage, line, rule.rules!.difference!.expectedFieldId)}`,
    [JSON.stringify(known)],
  );
  return rows.map(({ id }) => id);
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
