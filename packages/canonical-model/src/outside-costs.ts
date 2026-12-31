import {
  copiesFromFields,
  designWrites,
  type FieldCopy,
} from './design-writes.js';
import { costLineFields } from './gathered-cost.js';
import { standardCostFieldIds } from './item-costs.js';
import {
  fieldLabels,
  hiddenWith,
  markUpFields,
  startsOf,
} from './role-reads.js';
import {
  startingValueFields,
  startingValueReads,
} from './starting-value-schema.js';

/**
 * OUTSIDE-1: which fields tell what an item costs to buy, or what goes into the
 * cost of what is made: in one design, and in all the releases a company had
 * live before it. A value stays in its field when the rule, button, step, fill,
 * exchange or bill that wrote it is taken off, so what once held a cost is known
 * by walking those releases in order.
 *
 * What nobody can know this way: a cost that a person typed, that stands in a
 * text, or that a company's own code wrote: a calculation or a rule beside a
 * form, a workflow that makes a record or proposes a change to a person. The
 * design names what such code reads and what it may do, never which value goes
 * where; a query and a drawing of it only show.
 */
type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

/** By field: what put the cost there, in the words of the design then. */
export type FormerCosts = ReadonlyMap<string, string>;
export const NO_FORMER_COSTS: FormerCosts = new Map();

/** What the question reads of a design, and nothing else of it. */
export interface CostParts {
  readonly entities: readonly Row[];
  /** The numbers that go into the cost of what a record makes (MADE-COST-1). */
  readonly costLines: ReturnType<typeof costLineFields>;
  readonly fields: readonly Row[];
  readonly calculatedDisplayFields: readonly Row[];
  readonly derivedDecimals: readonly Row[];
  readonly derivedTotals: readonly Row[];
  readonly rollups: readonly Row[];
  readonly resolvedValues: readonly Row[];
  readonly copies: readonly FieldCopy[];
  /** Where a price rule keeps what somebody last proposed: prices, and the IDs
   * of a customer and a price list, as stored text and in no words. */
  readonly proposals: readonly string[];
}

/**
 * What the design copies from one field into another, by the one list of
 * `design-writes.ts`. The runtime leaves out copies on invoices and on built-in
 * records, for whoever reads those reads their prices. That holds for staff and
 * not for people outside, so here only what goes into the amount a customer is
 * billed is left out: it is what the customer pays. The amount of a supplier's
 * bill, or of a credit from one, is what the company pays, and it stays. So does
 * whatever else a bill button copies, for a mark-up beside that price tells the
 * cost.
 */
function copiesOf(def: unknown): readonly FieldCopy[] {
  const billed = new Set(
    rows(def, 'openItems')
      .filter(({ direction }) => direction === 'receivable')
      .map(({ lines }) => (lines as Row | undefined)?.amountFieldId),
  );
  return copiesFromFields(def).filter(({ to }) => !billed.has(to));
}

/**
 * What the design writes into a field by itself: the rule it starts by, each
 * field that is copied into it, and each value that stands in the design. The
 * words beside them are left out, for they fill nothing; and so is the order,
 * for a button that stands elsewhere fills no field with something else.
 */
export function fillsOf(
  def: unknown,
): readonly { readonly to: string; readonly by: unknown }[] {
  const fills = [
    ...startsOf(def).flatMap((rule) => {
      const by = Object.fromEntries(
        Object.entries(rule).filter(([key]) => key !== 'names'),
      );
      return startingValueFields(rule).map((to) => ({ to, by }));
    }),
    ...designWrites(def).map((one) => ({
      to: one.to,
      by: 'from' in one ? { copiedFrom: one.from } : { setTo: one.value },
    })),
  ];
  return [...new Map(fills.map((one) => [JSON.stringify(one), one]))]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, one]) => one);
}

/** Found by the billing rules, never by the name of a field. */
export const priceProposalsOf = (def: unknown): readonly string[] =>
  rows(def, 'billingPlans').flatMap(({ bindings }) => {
    const { termsFieldId } = (bindings ?? {}) as Row;
    return typeof termsFieldId === 'string' ? [termsFieldId] : [];
  });

export function costPartsOf(def: unknown): CostParts {
  return {
    entities: rows(def, 'entities').map(({ entityId }) => ({ entityId })),
    costLines: costLineFields(def),
    fields: rows(def, 'fields')
      .filter(({ tellsFieldId }) => typeof tellsFieldId === 'string')
      .map(({ fieldId, tellsFieldId }) => ({ fieldId, tellsFieldId })),
    calculatedDisplayFields: rows(def, 'calculatedDisplayFields'),
    derivedDecimals: rows(def, 'derivedDecimals'),
    derivedTotals: rows(def, 'derivedTotals'),
    rollups: rows(def, 'rollups'),
    resolvedValues: startsOf(def) as unknown as readonly Row[],
    copies: copiesOf(def),
    proposals: priceProposalsOf(def),
  };
}

const standardCosts = ({ entities }: CostParts): readonly string[] =>
  entities.flatMap(({ entityId }) => standardCostFieldIds(String(entityId)));
/** What the design itself says is a cost: every other one follows from these.
 * A proposal of a price rule goes the same way: the text stays in its field, and
 * in each field it was copied into, when the rule is taken off. */
const saidToCost = (parts: CostParts): readonly string[] => [
  ...standardCosts(parts),
  ...parts.costLines.map(({ fieldId }) => fieldId),
  ...parts.proposals,
];
const markedUp = (parts: CostParts) =>
  startsOf(parts).filter(
    ({ bands, percent }) => bands !== undefined || percent !== undefined,
  );

/** `seeds`, and every value that tells one of them: worked out from it, started
 * from it or copied from it, as often as it is passed on. */
function toldBy(
  parts: CostParts,
  seeds: Iterable<string>,
): ReadonlySet<string> {
  const made = markedUp(parts);
  const prices = made.map(({ fieldId }) => String(fieldId));
  let told: ReadonlySet<string> = new Set(seeds);
  for (let before = -1; before !== told.size;) {
    before = told.size;
    const known = hiddenWith(parts, [...told], prices);
    told = new Set([
      ...known,
      ...parts.copies.filter(({ from }) => known.has(from)).map(({ to }) => to),
      // With the price beside it, how much is on top tells the cost.
      ...made
        .filter((rule) => startingValueReads(rule).some((id) => known.has(id)))
        .flatMap(markUpFields),
    ]);
  }
  return told;
}

/**
 * What an item costs to buy or to make, and every value that tells it. A price
 * made of a cost and a mark-up, from a table or one percentage for all, is what
 * a customer pays, so it may be shown; the mark-up beside it may not, for the
 * two together tell the cost, and neither may what says where the price came
 * from.
 */
export function costsAndWhatTellsThem(def: unknown): ReadonlySet<string> {
  const parts = costPartsOf(def);
  return toldBy(parts, [
    ...saidToCost(parts),
    ...markedUp(parts).flatMap(markUpFields),
  ]);
}

/**
 * One release further: what held a cost before it, and all that holds or tells
 * one while it is live. Nothing leaves the list: a value stays in its field. A
 * price with a mark-up comes on it only when that field held the bare cost.
 */
export function costsAfter(parts: CostParts, before: FormerCosts): FormerCosts {
  const own = new Set(standardCosts(parts));
  const told = toldBy(parts, [...saidToCost(parts), ...before.keys()]);
  if (told.size === before.size) return before;
  const labels = fieldLabels(parts);
  const by = (id: string): string => {
    if (own.has(id)) return 'the item itself';
    const line = parts.costLines.find(({ fieldId }) => fieldId === id);
    if (line) return `the cost line “${line.label}”`;
    if (parts.proposals.includes(id))
      return 'the price rule that kept its proposal there';
    const copy = parts.copies.find(
      ({ from, to }) => to === id && told.has(from),
    );
    if (copy) return copy.by;
    const rule = startsOf(parts).find((one) =>
      [...startingValueFields(one), ...markUpFields(one)].includes(id),
    );
    if (rule) return `the starting value from “${rule.names.source}”`;
    const label = labels.get(id);
    return label === undefined
      ? 'the price list that filled it'
      : `the calculation “${label}”`;
  };
  return new Map([
    ...before,
    ...[...told]
      .filter((id) => !before.has(id))
      .map((id) => [id, by(id)] as const),
  ]);
}
