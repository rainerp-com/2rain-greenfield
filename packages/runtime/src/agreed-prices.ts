import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import {
  copiesFromFields,
  releaseDesign,
  type FieldCopy,
} from '../../canonical-model/src/design-writes.js';
import { isCustomizableRecordType } from '../../canonical-model/src/layout.js';
import {
  startingEvidence,
  startingValueCopies,
  startingValueReads,
  startingValues,
  type CompiledStartingValue,
} from '../../canonical-model/src/starting-value-schema.js';
import {
  AGREED_PRICE_TYPES as PRICE_LISTS,
  namesField,
} from '../../canonical-model/src/item-costs.js';
import { parseCalculatedDisplayProjection } from '../../canonical-model/src/calculated-display-projection.js';
import {
  holdsReads,
  itemCostFieldIds,
  mayReadItemCosts,
  recordWithoutFields,
} from './item-costs.js';
import {
  markUpFields,
  startTells,
} from '../../canonical-model/src/role-reads.js';
import {
  fieldsHiddenFromRoles,
  pricesShownToRoles,
  roleHiddenFieldIds,
} from './role-reads.js';
import type {
  CurrentPolicyGateway,
  FormerCopy,
  FormerStart,
  RequestRuntimeView,
} from './request-runtime-view.js';
import { boxesAway, boxesOfParts } from './part-reads.js';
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
 * from: its release, and the rules and copies of releases live before it.
 */
const keyOf = (view: RequestRuntimeView): object | null => {
  const payload = view.projections.query.payload;
  return (
    // One list of these is made for each release that is loaded.
    view.formerUnread ??
    view.formerStarts ??
    view.formerCopies ??
    (typeof payload === 'object' && payload !== null ? payload : null)
  );
};

/** READ-SCOPE-1: one set for each choice of prices shown without their cost. */
type ByShown = Map<string, ReadonlySet<string>>;
const NOTHING_SHOWN: ReadonlySet<string> = new Set();
const setsOf = (all: WeakMap<object, ByShown>, key: object): ByShown => {
  const found = all.get(key) ?? new Map<string, ReadonlySet<string>>();
  all.set(key, found);
  return found;
};
const nameOf = (shown: ReadonlySet<string>) => [...shown].sort().join(' ');

const known = new WeakMap<object, ByShown>();

/** The added amounts of this release, and what is worked out from them. */
export function agreedPriceFieldIds(
  view: RequestRuntimeView,
  shown = NOTHING_SHOWN,
): ReadonlySet<string> {
  const payload = view.projections.query.payload;
  const key = keyOf(view);
  if (!key) return new Set();
  const sets = setsOf(known, key);
  const before = sets.get(nameOf(shown));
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
  for (const { prices } of [
    ...(view.formerStarts ?? []),
    ...(view.formerCopies ?? []),
  ])
    for (const price of prices)
      if (shared.has(price.entityId)) found.add(price.fieldId);
  if (found.size > 0) unread(view).forEach((id) => found.add(id));
  // A price the company shows to a role is shown with an agreed price in it.
  if (found.size > 0)
    followed(
      found,
      workedOut(view, shown).filter(({ value }) => !value),
    );
  sets.set(nameOf(shown), found);
  return found;
}

type WorkedOut = readonly {
  readonly fieldId: string;
  readonly from: unknown;
  /** READ-SCOPE-1: a price itself that the company shows to a role. */
  readonly value?: true;
}[];

/** `found`, and everything worked out from it, however many steps away. */
export function followed(found: Set<string>, formulas: WorkedOut): void {
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const { fieldId, from } of formulas)
      if (namesField(from, found)) found.add(fieldId);
  }
}

const knownCosts = new WeakMap<object, ByShown>();

/**
 * LOOKUP-KEEP-1: the fields that tell what an item costs: its standard cost,
 * and a field that starts from it (a selling price made of the cost and the
 * owner's mark-up) or that it is copied into, with all worked out from those. A release
 * without such a field has COST-HIDDEN-1's list and no other.
 */
function costFieldIds(
  view: RequestRuntimeView,
  shown = NOTHING_SHOWN,
): ReadonlySet<string> {
  const key = keyOf(view);
  if (!key) return new Set();
  const sets = setsOf(knownCosts, key);
  const before = sets.get(nameOf(shown));
  if (before) return before;
  const costs = itemCostFieldIds(view);
  const started = new Set(
    [...startedValues(view, shown), ...copiesOf(view), ...formerOf(view)]
      .filter(({ from }) => namesField(from, costs))
      .map(({ fieldId }) => fieldId),
  );
  if (costs.size > 0) unread(view).forEach((id) => started.add(id));
  let found = costs;
  if (started.size > 0) {
    followed(started, workedOut(view, shown));
    found = new Set([...costs, ...started]);
  }
  sets.set(nameOf(shown), found);
  return found;
}

/**
 * Every field that starts from a linked record, its evidence with it; also one
 * that did so under a rule that was live before: what it was filled with is
 * still stored, and tells the same.
 */
function startedValues(
  view: RequestRuntimeView,
  shown = NOTHING_SHOWN,
): WorkedOut {
  // READ-SCOPE-1: a price that is shown tells only what it may be a copy of.
  const tells = (
    rule: Pick<
      CompiledStartingValue,
      'fieldId' | 'basisFieldId' | 'referenceValueFieldId'
    >,
    from: readonly string[],
    copies: readonly string[],
  ): WorkedOut =>
    startTells(rule, from, copies, shown).map((one) => ({
      ...one,
      ...(shown.has(one.fieldId) && one.fieldId === rule.fieldId
        ? { value: true as const }
        : {}),
    }));
  const former = (view.formerStarts ?? []).flatMap((rule) =>
    tells(rule, rule.from, rule.copies),
  );
  const live = rowsAt(view.projections.operation.payload, 'operations').flatMap(
    (operation) =>
      startingValues(
        rowsAt(operation.inputContract, 'resolvedValues') as never,
      ).flatMap((rule: CompiledStartingValue) =>
        tells(rule, startingValueReads(rule), startingValueCopies(rule)),
      ),
  );
  return [...live, ...former];
}

/** READ-SCOPE-1: the fields that say what is put on top of a cost to make this
 * price, by its rule now and by the rules it had before, each with the record
 * type it stands on (undefined where that is not known). */
export function markUpsOf(
  view: RequestRuntimeView,
  fieldId: string,
): ReadonlyMap<string, string | undefined> {
  return new Map([
    ...(view.formerStarts ?? [])
      .filter((rule) => rule.fieldId === fieldId)
      .flatMap(({ markUp, markUpEntityId }) =>
        markUp.map((id) => [id, markUpEntityId] as const),
      ),
    ...rowsAt(view.projections.operation.payload, 'operations')
      .flatMap(
        (operation) =>
          startingValues(
            rowsAt(operation.inputContract, 'resolvedValues') as never,
          ) as readonly CompiledStartingValue[],
      )
      .filter((rule) => rule.fieldId === fieldId)
      .flatMap((rule) =>
        markUpFields(rule).map((id) => [id, rule.bands?.entityId] as const),
      ),
  ]);
}

/**
 * The totals of a record that are added up when it is read, of lines whose
 * values started from another record or were copied onto them. The binder
 * refuses every such total beside a guarded amount itself.
 */
function totalsOnRead(
  view: Pick<RequestRuntimeView, 'projections'>,
): WorkedOut {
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
export function workedOut(
  view: RequestRuntimeView,
  prices = NOTHING_SHOWN,
): WorkedOut {
  const started = startedValues(view, prices);
  const copies = [...copiesOf(view), ...formerOf(view)];
  return [
    ...started,
    ...(started.length || copies.length ? totalsOnRead(view) : []),
    ...copies,
    ...formulasOf(view),
  ];
}

/** COST-LATER-1: what a release live before copied, or worked out. */
const formerOf = (view: RequestRuntimeView): WorkedOut =>
  view.formerCopies ?? [];

/** Those that may hold a copy nobody has read of yet: withheld, never shown. */
const unread = (view: RequestRuntimeView): readonly string[] =>
  (view.formerUnread ?? []).map(({ fieldId }) => fieldId);

/** The fields this release itself works out, stored, shown or added up. */
export const workedOutToday = (
  view: Pick<RequestRuntimeView, 'projections'>,
): ReadonlySet<string> =>
  new Set(
    [...totalsOnRead(view), ...formulasOf(view)].map(({ fieldId }) => fieldId),
  );

function formulasOf(view: Pick<RequestRuntimeView, 'projections'>): WorkedOut {
  const shown = view.projections.formulaRule?.payload;
  return [
    ...rowsAt(view.projections.operation.payload, 'operations').flatMap(
      (operation) =>
        rowsAt(operation.inputContract, 'derivedFields').map((field) => ({
          fieldId: String(field.fieldId),
          // A stored total names the lines it adds up in `totals` alone.
          from: [field.expression, field.pricing ?? null, field.totals ?? null],
        })),
    ),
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

interface OpenItem {
  readonly entityId: string;
  readonly lines?: { readonly relationId?: string };
}
/**
 * What the design copies from one field into another, by whatever writes there:
 * the one list of `design-writes.ts`, and nothing of our own. A copy on an
 * invoice or on a built-in record is not followed: whoever reads an invoice or
 * an order reads its prices. But for the amounts of a fill: whoever approved it
 * read that they are hidden from then on, on every line of that record. What an
 * owner's own calculation writes cannot be told from the release's projections;
 * the approver and the form say so.
 */
function copiesOf(view: RequestRuntimeView): WorkedOut {
  const operations = rowsAt(view.projections.operation.payload, 'operations');
  const items = operations.flatMap(({ openItem }) => {
    const { item } = (openItem ?? {}) as { readonly item?: OpenItem };
    return item ? [item] : [];
  });
  const lines = new Set(items.map((item) => item.lines?.relationId));
  // An invoice, and the lines of one.
  const invoices = new Set([
    ...items.map(({ entityId }) => entityId),
    ...operations
      .filter(({ inputContract }) =>
        rowsAt(inputContract, 'relationInputs').some(({ relationId }) =>
          lines.has(relationId as string),
        ),
      )
      .map(
        ({ effect }) =>
          (effect as { entity?: { targetId?: string } }).entity?.targetId,
      ),
  ]);
  return copiesFollowed(releaseDesign(view.projections), invoices).map(
    ({ to, from }) => ({ fieldId: to, from }),
  );
}

/** The copies of a design that tell what they came from, by the rule above;
 * `invoices` are its bills and the lines of one. */
export const copiesFollowed = (
  design: unknown,
  invoices: ReadonlySet<string | undefined>,
): readonly FieldCopy[] =>
  copiesFromFields(design).filter(
    ({ to, on, charged, amounts }) =>
      !charged &&
      (amounts || !invoices.has(on)) &&
      to.includes(':field.custom_'),
  );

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
  const roles = roleHiddenFieldIds(view);
  return prices.size || evidence.length || roles.size
    ? new Set([...costs, ...prices, ...evidence, ...roles])
    : costs;
}

/**
 * COST-LATER-1: the copies of releases live before for which alone a field is
 * still withheld, so that Customize can say why, and what a company may do.
 */
export function heldByFormerCopy(
  view: RequestRuntimeView,
): readonly FormerCopy[] {
  const { formerCopies = [], formerStarts, formerUnread, ...today } = view;
  if (!formerCopies.length) return [];
  const now = guardedFieldIds(view);
  // Lists of its own (`keyOf`): else this is answered from what is remembered
  // of the view with its copies, or remembered for it.
  const without = guardedFieldIds({
    ...today,
    formerStarts: [...(formerStarts ?? [])],
    ...(formerUnread ? { formerUnread: [...formerUnread] } : {}),
  });
  return formerCopies.filter(
    ({ fieldId, from }) =>
      now.has(fieldId) && !without.has(fieldId) && namesField(from, now),
  );
}

/** What says where a value came from, and what it was then. */
const evidenceOf = (rule: FormerStart): readonly string[] =>
  startingEvidence(rule);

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
  companies: readonly string[],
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
  return holdsReads(policy, view, reads, companies);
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
  /** READ-SCOPE-1: the companies the read is about. */
  companies: readonly string[] = [],
): Promise<ReadonlySet<string>> {
  const hidden = new Set<string>();
  const noCosts =
    namesField(named, costFieldIds(view)) &&
    !(await mayReadItemCosts(policy, view, startsPriceOf));
  const noPrices =
    namesField(named, agreedPriceFieldIds(view)) &&
    !(await mayReadAgreedPrices(policy, view));
  if (noCosts || noPrices) {
    // READ-SCOPE-1: but for the prices the company shows to a role of theirs.
    const shown = await pricesShownToRoles(policy, view, companies);
    if (noCosts) costFieldIds(view, shown).forEach((id) => hidden.add(id));
    if (noPrices)
      agreedPriceFieldIds(view, shown).forEach((id) => hidden.add(id));
  }
  for (const rule of view.formerStarts ?? []) {
    const evidence = evidenceOf(rule).filter((id) => !hidden.has(id));
    if (
      namesField(named, new Set(evidence)) &&
      !(await mayReadSources(policy, view, rule, companies))
    )
      evidence.forEach((id) => hidden.add(id));
  }
  // PARTS-2: boxes missing from any company in this selection.
  const away = boxesAway(view, companies);
  if (away.size) {
    const text = JSON.stringify(named) ?? '';
    for (const id of away) if (text.includes(`"${id}"`)) hidden.add(id);
  }
  // READ-SCOPE-1: what the company hides from a role of this person.
  for (const id of await fieldsHiddenFromRoles(policy, view, named, companies))
    hidden.add(id);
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
  /** READ-SCOPE-1: the companies of the record it changes. */
  companies: () => Promise<readonly string[]> = async () => [],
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
  const hidden = await fieldsWithheldFrom(
    policy,
    view,
    emptied,
    undefined,
    await companies(),
  );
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
  /** READ-SCOPE-1: the companies of the record it wrote. */
  companies: () => Promise<readonly string[]> = async () => [],
): Promise<T> {
  const { readBack } = result;
  if (!readBack) return result;
  const named = [...guardedFieldIds(view), ...boxesOfParts(view)].filter(
    (fieldId) => fieldId in readBack.values,
  );
  if (named.length === 0) return result;
  let notThere: ReadonlySet<string> = new Set();
  const hidden = await companies()
    .then((ids) => {
      notThere = boxesAway(view, ids);
      return fieldsWithheldFrom(policy, view, named, undefined, ids);
    })
    .catch(() => new Set(named));
  const held = new Set(named.filter((fieldId) => hidden.has(fieldId)));
  return held.size === 0
    ? result
    : Object.freeze({
        ...result,
        readBack: recordWithoutFields(readBack, held, notThere),
      });
}
