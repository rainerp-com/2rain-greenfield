import { opensOf } from '../../canonical-model/src/opened-record.js';
import { isCustomizableRecordType } from '../../canonical-model/src/layout.js';
import { namesField } from '../../canonical-model/src/item-costs.js';
import { parseCalculatedDisplayProjection } from '../../canonical-model/src/calculated-display-projection.js';
import {
  holdsReads,
  itemCostFieldIds,
  mayReadItemCosts,
  recordWithoutFields,
} from './item-costs.js';
import { fieldsHiddenFromRoles, roleHiddenFieldIds } from './role-reads.js';
import type {
  CurrentPolicyGateway,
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

const known = new WeakMap<object, ReadonlySet<string>>();

/** The added amounts of this release, and what is worked out from them. */
export function agreedPriceFieldIds(
  view: RequestRuntimeView,
): ReadonlySet<string> {
  const payload = view.projections.query.payload;
  if (typeof payload !== 'object' || payload === null) return new Set();
  const before = known.get(payload);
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
  if (found.size > 0) {
    const formulas = workedOut(view);
    for (let size = -1; size !== found.size;) {
      size = found.size;
      for (const { fieldId, from } of formulas)
        if (namesField(from, found)) found.add(fieldId);
    }
  }
  known.set(payload, found);
  return found;
}

/** Every stored formula, shown calculation and copy of the release. */
function workedOut(
  view: RequestRuntimeView,
): readonly { readonly fieldId: string; readonly from: unknown }[] {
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
  const costs = itemCostFieldIds(view);
  const prices = agreedPriceFieldIds(view);
  const roles = roleHiddenFieldIds(view);
  return prices.size || roles.size
    ? new Set([...costs, ...prices, ...roles])
    : costs;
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
  const costs = itemCostFieldIds(view);
  if (
    namesField(named, costs) &&
    !(await mayReadItemCosts(policy, view, startsPriceOf))
  )
    costs.forEach((id) => hidden.add(id));
  const prices = agreedPriceFieldIds(view);
  if (namesField(named, prices) && !(await mayReadAgreedPrices(policy, view)))
    prices.forEach((id) => hidden.add(id));
  // READ-SCOPE-1: what the company hides from a role of this person.
  for (const id of await fieldsHiddenFromRoles(policy, view, named, companies))
    hidden.add(id);
  return hidden;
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
  const named = [...guardedFieldIds(view)].filter(
    (fieldId) => fieldId in readBack.values,
  );
  if (named.length === 0) return result;
  const hidden = await companies()
    .then((ids) => fieldsWithheldFrom(policy, view, named, undefined, ids))
    .catch(() => new Set(named));
  const held = new Set(named.filter((fieldId) => hidden.has(fieldId)));
  return held.size === 0
    ? result
    : Object.freeze({
        ...result,
        readBack: recordWithoutFields(readBack, held),
      });
}
