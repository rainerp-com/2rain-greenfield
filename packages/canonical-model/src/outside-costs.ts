import type { DocumentGenerationLineWords } from './document-generation-schema.js';
import { standardCostFieldIds } from './item-costs.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { opensOf } from './opened-record.js';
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
 * OUTSIDE-1: which fields tell what an item costs to buy: in one design, and
 * in all the releases a company had live before it. A value stays in its field
 * when the rule, button, step, fill, exchange or bill that wrote it is taken
 * off, so what once held a cost is known by walking those releases in order.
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
const active = (row: Row) => row.lifecycle !== 'retired';

/** By field: what put the cost there, in the words of the design then. */
export type FormerCosts = ReadonlyMap<string, string>;
export const NO_FORMER_COSTS: FormerCosts = new Map();

/** One field written into another, and what does it. */
interface Copy {
  readonly from: string;
  readonly to: string;
  readonly by: string;
}
/** The same, or a value that stands in the design itself. */
type Write =
  Copy | { readonly value: unknown; readonly to: string; readonly by: string };

/** What the question reads of a design, and nothing else of it. */
export interface CostParts {
  readonly entities: readonly Row[];
  readonly fields: readonly Row[];
  readonly calculatedDisplayFields: readonly Row[];
  readonly derivedDecimals: readonly Row[];
  readonly derivedTotals: readonly Row[];
  readonly rollups: readonly Row[];
  readonly resolvedValues: readonly Row[];
  readonly copies: readonly Copy[];
}

/**
 * What a button that makes a record, a step that opens one, an exchange that is
 * written down, a fill of lines or a bill to an own company writes from one
 * field into another: every pair of `from` and `to` in them, of the record, its
 * lines and its own line; the words of a bill's lines; the inputs a button on a
 * page starts with; and what a step of an action sets, or puts on a line it adds.
 * A value the design holds itself is no copy and stands beside them: the one walk
 * serves the costs and what an owner signs. The runtime leaves out copies on
 * invoices and on built-in records, for whoever reads those reads their
 * prices. That holds for staff and not for people outside, so none is left out
 * here. What a bill button charges is no copy: it is what the customer pays.
 */
function writesOf(def: unknown): readonly Write[] {
  const found: Write[] = [];
  const walk = (value: unknown, by: string): void => {
    if (Array.isArray(value)) return value.forEach((one) => walk(one, by));
    if (typeof value !== 'object' || value === null) return;
    const { from, to } = value as Row;
    if (typeof from === 'string' && typeof to === 'string')
      found.push({ from, to, by });
    Object.values(value).forEach((one) => walk(one, by));
  };
  const named = (what: string, label: unknown) =>
    typeof label === 'string' ? `${what} “${label}”` : what;
  for (const one of rows(def, 'documentGenerations').filter(active)) {
    const by = named('the button', one.label);
    const target = (one.target ?? {}) as Row;
    walk(target, by);
    const mark = target.mark as Row | undefined;
    if (mark)
      found.push({ to: String(mark.fieldId), value: mark.optionId, by });
    // The words of a line: its own, or the name and code of what it links to.
    for (const { words } of [
      (target.lines ?? {}) as Row,
      ...rows(target, 'sources'),
    ] as readonly { words?: DocumentGenerationLineWords }[])
      for (const from of [
        words?.ownFieldId,
        words?.link?.relationId,
        words?.link?.nameFieldId,
        words?.link?.codeFieldId,
      ])
        if (from) found.push({ from, to: words!.toFieldId, by });
  }
  for (const one of rows(def, 'operations').filter(active)) {
    walk(opensOf(one), named('the step', one.label));
    walk(
      ((one.booking as Row | undefined)?.asks as Row | undefined)?.record,
      named('the exchange', one.label),
    );
  }
  for (const one of rows(def, 'lineFills').filter(active))
    walk([one.map, one.amounts], named('the fill', one.label));
  for (const one of rows(def, 'ownCompanyBills'))
    walk(one.copies, 'the bill to an own company');
  // The steps of an action, those a company rule proposes included.
  const merged = mergedSteps(def);
  for (const machine of rows(merged, 'stateMachines').filter(active))
    for (const action of rows(machine, 'transitions'))
      for (const { setField, addLine } of stepsOfMove(merged, action)) {
        const by = named('the step', action.label);
        if (setField)
          found.push({ to: setField.fieldId, value: setField.value, by });
        for (const [to, value] of Object.entries(addLine?.values ?? {}))
          found.push(
            value.kind === 'bookedField'
              ? { from: value.fieldId, to, by }
              : { value, to, by },
          );
      }
  // A button on a page, a list or its ticked rows fills an input from a field,
  // or starts it with words of its own.
  for (const surface of rows(def, 'surfaces').filter(active))
    for (const button of rows(surface, 'popupActions'))
      if (button.status === 'active')
        for (const { binding, source } of rows(button, 'inputs')) {
          const { kind, fieldId, value } = (source ?? {}) as Row;
          const to = String(binding);
          const by = named(
            'the button',
            (button.label as Row | undefined)?.text,
          );
          if (kind === 'recordField')
            found.push({ from: String(fieldId), to, by });
          if (kind === 'constant') found.push({ value, to, by });
        }
  return found;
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
    ...writesOf(def).map((one) => ({
      to: one.to,
      by: 'from' in one ? { copiedFrom: one.from } : { setTo: one.value },
    })),
  ];
  return [...new Map(fills.map((one) => [JSON.stringify(one), one]))]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, one]) => one);
}

export function costPartsOf(def: unknown): CostParts {
  return {
    entities: rows(def, 'entities').map(({ entityId }) => ({ entityId })),
    fields: rows(def, 'fields')
      .filter(({ tellsFieldId }) => typeof tellsFieldId === 'string')
      .map(({ fieldId, tellsFieldId }) => ({ fieldId, tellsFieldId })),
    calculatedDisplayFields: rows(def, 'calculatedDisplayFields'),
    derivedDecimals: rows(def, 'derivedDecimals'),
    derivedTotals: rows(def, 'derivedTotals'),
    rollups: rows(def, 'rollups'),
    resolvedValues: startsOf(def) as unknown as readonly Row[],
    copies: writesOf(def).filter((one): one is Copy => 'from' in one),
  };
}

const standardCosts = ({ entities }: CostParts): readonly string[] =>
  entities.flatMap(({ entityId }) => standardCostFieldIds(String(entityId)));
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
 * What an item costs to buy, and every value that tells it. A price made
 * of a cost and a mark-up, from a table or one percentage for all, is what a
 * customer pays, so it may be shown; the mark-up beside it may not, for the two
 * together tell the cost, and neither may what says where the price came from.
 */
export function costsAndWhatTellsThem(def: unknown): ReadonlySet<string> {
  const parts = costPartsOf(def);
  return toldBy(parts, [
    ...standardCosts(parts),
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
  const told = toldBy(parts, [...own, ...before.keys()]);
  if (told.size === before.size) return before;
  const labels = fieldLabels(parts);
  const by = (id: string): string => {
    if (own.has(id)) return 'the item itself';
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
