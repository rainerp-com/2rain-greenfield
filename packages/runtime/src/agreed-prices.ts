import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { opensOf } from '../../canonical-model/src/opened-record.js';
import { isCustomizableRecordType } from '../../canonical-model/src/layout.js';
import {
  startingValueFields,
  startingValueReads,
  startingValues,
} from '../../canonical-model/src/starting-value-schema.js';
import { namesField } from '../../canonical-model/src/item-costs.js';
import { parseCalculatedDisplayProjection } from '../../canonical-model/src/calculated-display-projection.js';
import {
  holdsReads,
  itemCostFieldIds,
  mayReadItemCosts,
  recordWithoutFields,
} from './item-costs.js';
import type {
  CurrentPolicyGateway,
  FormerStart,
  RequestRuntimeView,
} from './request-runtime-view.js';
import type { SemanticRecordDto } from './semantic-query-gateway.js';

/**
 * EXT-FIELDS-1: an amount the owner added to a customer, an item or a
 * location (a customer's own hourly rate) is a price agreed with somebody,
 * and those records are read in every company. It is shown to a person who
 * may read the price lists, and to nobody else, by the one mechanism that
 * withholds an item's standard cost (COST-HIDDEN-1): the figure leaves the
 * query, and the answer names it as withheld.
 *
 * What the platform works out from it goes with it, on any record type: a
 * copy of the rate on a job, a value or a total computed from that copy, and
 * what a button copies of either onto another record.
 *
 * Orders are not covered: whoever reads an order reads its prices.
 */

/** The record types whose reads together show what each customer pays. */
const PRICE_LISTS = [
  ':entity.price_list',
  ':entity.price_list_entry',
  ':entity.price_list_assignment',
] as const;

type Rows = readonly Readonly<Record<string, unknown>>[];
const rowsAt = (payload: unknown, key: string): Rows => {
  const rows =
    typeof payload === 'object' && payload !== null
      ? (payload as Record<string, unknown>)[key]
      : undefined;
  return Array.isArray(rows) ? (rows as Rows) : [];
};

/**
 * LOOKUP-KEEP-1 (review B2): what the guarded fields of a view are worked out
 * from: its release, and the rules of releases that were live before it.
 */
const keyOf = (view: RequestRuntimeView): object | null => {
  const payload = view.projections.query.payload;
  return (
    view.formerStarts ??
    (typeof payload === 'object' && payload !== null ? payload : null)
  );
};

const known = new WeakMap<object, ReadonlySet<string>>();

/** The added amounts of this release, and what is worked out from them. */
export function agreedPriceFieldIds(
  view: RequestRuntimeView,
): ReadonlySet<string> {
  const payload = view.projections.query.payload;
  const key = keyOf(view);
  if (!key) return new Set();
  const before = known.get(key);
  if (before) return before;
  const queries = rowsAt(payload, 'queries');
  /** Built-in types with a read that names no company: every company's. */
  const shared = new Set(
    queries
      .filter(
        (q) =>
          q.queryType === 'get' &&
          q.lifecycle === 'active' &&
          !q.readModel &&
          !q.legalEntityScope,
      )
      .map((q) => String(q.sourceEntityId))
      .filter(
        (id) => isCustomizableRecordType(id) && !id.includes(':entity.custom_'),
      ),
  );
  const found = new Set(
    rowsAt(view.projections.surface.payload, 'logicalFieldBindings')
      .filter(
        (b) => b.logicalType === 'money' && shared.has(String(b.entityId)),
      )
      .map((b) => String(b.fieldId)),
  );
  // An older release may not know the price a value was made of.
  for (const { prices } of view.formerStarts ?? [])
    for (const price of prices)
      if (shared.has(price.entityId)) found.add(price.fieldId);
  if (found.size > 0) followed(found, workedOut(view));
  known.set(key, found);
  return found;
}

type WorkedOut = readonly {
  readonly fieldId: string;
  readonly from: unknown;
}[];

/** `found`, and everything worked out from it, however many steps away. */
function followed(found: Set<string>, formulas: WorkedOut): void {
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const { fieldId, from } of formulas)
      if (namesField(from, found)) found.add(fieldId);
  }
}

const knownCosts = new WeakMap<object, ReadonlySet<string>>();

/**
 * LOOKUP-KEEP-1: the fields that tell what an item costs: its standard cost,
 * and a field that starts from it (a selling price made of the cost and the
 * owner's mark-up), with all that is worked out from that one. A release
 * without such a field has COST-HIDDEN-1's list and no other.
 */
function costFieldIds(view: RequestRuntimeView): ReadonlySet<string> {
  const key = keyOf(view);
  if (!key) return new Set();
  const before = knownCosts.get(key);
  if (before) return before;
  const costs = itemCostFieldIds(view);
  const started = new Set(
    startedValues(view)
      .filter(({ from }) => namesField(from, costs))
      .map(({ fieldId }) => fieldId),
  );
  let found = costs;
  if (started.size > 0) {
    followed(started, workedOut(view));
    found = new Set([...costs, ...started]);
  }
  knownCosts.set(key, found);
  return found;
}

/**
 * Every field that starts from a linked record, its evidence with it; also one
 * that did so under a rule that was live before: what it was filled with is
 * still stored, and tells the same.
 */
function startedValues(view: RequestRuntimeView): WorkedOut {
  const former = (view.formerStarts ?? []).flatMap((rule) =>
    startingValueFields(rule).map((fieldId) => ({ fieldId, from: rule.from })),
  );
  const live = rowsAt(view.projections.operation.payload, 'operations').flatMap(
    (operation) =>
      startingValues(
        rowsAt(operation.inputContract, 'resolvedValues') as never,
      ).flatMap((rule: Parameters<typeof startingValueFields>[0]) =>
        startingValueFields(rule).map((fieldId) => ({
          fieldId,
          from: startingValueReads(rule as never),
        })),
      ),
  );
  return [...live, ...former];
}

/**
 * The totals of a record that are added up when it is read, of lines whose
 * values started from another record. Before LOOKUP-KEEP-1 the binder refused
 * every such total beside a guarded amount, so this follows nothing else.
 */
function totalsOnRead(view: RequestRuntimeView): WorkedOut {
  return rowsAt(view.projections.query.payload, 'queries').flatMap((query) => [
    ...rowsAt(query, 'rollups').map((total) => ({
      fieldId: String(total.fieldId),
      // "Parts above 100.00" tells the price as a sum of the prices does.
      from: [
        total.aggregandFieldId ?? null,
        total.aggregandTotal ?? null,
        total.filter ?? null,
      ],
    })),
    ...rowsAt(query, 'derivedTotals').map((total) => ({
      fieldId: String(total.fieldId),
      from: total.expression,
    })),
  ]);
}

/** Every stored formula, shown calculation and copy of the release. */
function workedOut(view: RequestRuntimeView): WorkedOut {
  const shown = view.projections.formulaRule?.payload;
  const started = startedValues(view);
  return [
    ...started,
    ...(started.length ? totalsOnRead(view) : []),
    ...rowsAt(view.projections.operation.payload, 'operations').flatMap(
      (operation) =>
        rowsAt(operation.inputContract, 'derivedFields').map((field) => ({
          fieldId: String(field.fieldId),
          // A stored total names the lines it adds up in `totals` alone.
          from: [field.expression, field.pricing ?? null, field.totals ?? null],
        })),
    ),
    ...copiesOf(view),
    ...(typeof shown === 'object' &&
    shown !== null &&
    Object.hasOwn(shown, 'calculatedFields')
      ? parseCalculatedDisplayProjection(shown).map(
          ({ declaration, left, right }) => ({
            fieldId: declaration.fieldId,
            from: [left, right],
          }),
        )
      : []),
  ];
}

/**
 * What a button that makes a record, or a step that opens one, copies from
 * one owner's field into another. A copy on an invoice or on a built-in
 * record is not followed: whoever reads an invoice or an order reads its
 * prices. What an owner's own calculation writes cannot be told from the
 * release's projections; the approver and the form say so.
 */
function copiesOf(
  view: RequestRuntimeView,
): readonly { readonly fieldId: string; readonly from: unknown }[] {
  const operations = rowsAt(view.projections.operation.payload, 'operations');
  const invoices = new Set(
    operations.map((o) => {
      const { item } = (o.openItem ?? {}) as {
        readonly item?: { readonly entityId?: unknown };
      };
      return item?.entityId;
    }),
  );
  return [
    ...rowsAt(view.projections.surface.payload, 'documentGenerations').map(
      (generation) => generation.target,
    ),
    ...operations.map(opensOf),
  ].flatMap((made) => {
    if (typeof made !== 'object' || made === null) return [];
    const { entityId, header, lines } = made as {
      readonly entityId?: unknown;
      readonly header?: unknown;
      readonly lines?: unknown;
    };
    if (invoices.has(entityId)) return [];
    return [...rowsAt({ header }, 'header'), ...rowsAt(lines, 'map')]
      .filter(({ to }) => String(to).includes(':field.custom_'))
      .map(({ from, to }) => ({ fieldId: String(to), from }));
  });
}

/**
 * Whether the person may read the price lists, their prices and who they are
 * for, all of them in one same company (or in every company). A release
 * without price lists shows the amounts to nobody.
 */
async function mayReadAgreedPrices(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
): Promise<boolean> {
  const queries = rowsAt(view.projections.query.payload, 'queries');
  const reads = new Map<string, string>();
  for (const type of PRICE_LISTS) {
    const read = queries.find(
      (q) =>
        q.queryType === 'list' &&
        q.lifecycle === 'active' &&
        !q.readModel &&
        String(q.sourceEntityId).endsWith(type),
    );
    if (
      typeof read?.permissionId !== 'string' ||
      typeof read.queryId !== 'string'
    )
      return false;
    reads.set(read.permissionId, read.queryId);
  }
  return holdsReads(policy, view, reads);
}

/** Every field of the release that is shown only with a right of its own. */
export function guardedFieldIds(view: RequestRuntimeView): ReadonlySet<string> {
  const costs = costFieldIds(view);
  const prices = agreedPriceFieldIds(view);
  const evidence = (view.formerStarts ?? []).flatMap(evidenceOf);
  return prices.size || evidence.length
    ? new Set([...costs, ...prices, ...evidence])
    : costs;
}

/** What says where a value came from, and what it was then. */
const evidenceOf = (rule: FormerStart): readonly string[] => [
  rule.basisFieldId,
  rule.referenceValueFieldId,
];

/**
 * LOOKUP-KEEP-1: while a rule is on, a role that reads its evidence must read
 * what it is made of, or the change is refused. Nothing asks that of a role
 * once the rule is off, so the read asks the person: every record type the
 * value was looked up in. One the release does not have is read by nobody.
 */
async function mayReadSources(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  { sources }: FormerStart,
): Promise<boolean> {
  const design = {
    operations: rowsAt(view.projections.operation.payload, 'operations'),
    queries: rowsAt(view.projections.query.payload, 'queries'),
  };
  const reads = new Map<string, string>();
  for (const source of sources) {
    // Not just any read of the type: its bookings have a right of their own.
    const read = recordReadQuery(design, source);
    if (
      typeof read?.permissionId !== 'string' ||
      typeof read.queryId !== 'string'
    )
      return false;
    reads.set(read.permissionId, read.queryId);
  }
  return holdsReads(policy, view, reads);
}

/**
 * The guarded fields named in `named` that this person may not see. A right
 * is asked only when one of its fields is named.
 */
export async function fieldsWithheldFrom(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  named: unknown,
  startsPriceOf?: string,
): Promise<ReadonlySet<string>> {
  const hidden = new Set<string>();
  const costs = costFieldIds(view);
  if (
    namesField(named, costs) &&
    !(await mayReadItemCosts(policy, view, startsPriceOf))
  )
    costs.forEach((id) => hidden.add(id));
  const prices = agreedPriceFieldIds(view);
  if (namesField(named, prices) && !(await mayReadAgreedPrices(policy, view)))
    prices.forEach((id) => hidden.add(id));
  for (const rule of view.formerStarts ?? []) {
    const evidence = evidenceOf(rule).filter((id) => !hidden.has(id));
    if (
      namesField(named, new Set(evidence)) &&
      !(await mayReadSources(policy, view, rule))
    )
      evidence.forEach((id) => hidden.add(id));
  }
  return hidden;
}

/**
 * LOOKUP-KEEP-1 (review B1): the guarded fields an operation's `input` empties
 * (in its patch, or in what an action asks) and this person may not see.
 * Whoever may not read a value cannot mean to empty it: the answer they were
 * given left it out.
 */
export async function emptiedUnseen(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  input: unknown,
): Promise<ReadonlySet<string>> {
  const { patch, arguments: asked } = (input ?? {}) as {
    readonly patch?: unknown;
    readonly arguments?: unknown;
  };
  const values = patch ?? asked;
  if (typeof values !== 'object' || values === null) return new Set();
  const guarded = guardedFieldIds(view);
  const emptied = Object.entries(values)
    .filter(
      ([id, value]) => guarded.has(id) && (value === null || value === ''),
    )
    .map(([id]) => id);
  if (emptied.length === 0) return new Set();
  const hidden = await fieldsWithheldFrom(policy, view, emptied);
  return new Set(emptied.filter((id) => hidden.has(id)));
}

/**
 * What an operation returns of the record it wrote. The write is decided by
 * its own permission, which shows nobody a cost or an agreed price. The write
 * is already committed here, so a decision that fails withholds the figure
 * rather than refusing the answer.
 */
export async function readBackWithoutGuardedFields<
  T extends { readonly readBack: SemanticRecordDto | null },
>(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  result: T,
): Promise<T> {
  const { readBack } = result;
  if (!readBack) return result;
  const named = [...guardedFieldIds(view)].filter(
    (fieldId) => fieldId in readBack.values,
  );
  if (named.length === 0) return result;
  const hidden = await fieldsWithheldFrom(policy, view, named).catch(
    () => new Set(named),
  );
  const held = new Set(named.filter((fieldId) => hidden.has(fieldId)));
  return held.size === 0
    ? result
    : Object.freeze({
        ...result,
        readBack: recordWithoutFields(readBack, held),
      });
}
