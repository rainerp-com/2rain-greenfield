import {
  ITEM_COST_POLICY_INPUT_KIND,
  ITEM_COST_RESULT,
  isItemEntity,
  namesField,
  NO_COST_SOURCE,
  standardCostFieldIds,
} from '../../canonical-model/src/item-costs.js';
import { parseCalculatedDisplayProjection } from '../../canonical-model/src/calculated-display-projection.js';
import { ROLE_READS_POLICY_INPUT_KIND } from '../../canonical-model/src/role-reads.js';
import { OWNER_SEAT_ROLE } from '../../canonical-model/src/time-clock.js';
import {
  authorizeCurrentPolicy,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import {
  QUERY_POLICY_INPUT_VERSION,
  registeredQueryFromPinnedView,
  type RegisteredQueryDefinition,
  type RegisteredSemanticQueryDefinition,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from './semantic-query-gateway.js';

/**
 * COST-HIDDEN-1: the one rule about an item's standard costs, used where a
 * query's fields are decided and where an operation returns the record it
 * wrote. The figure is absent and named as withheld, never merely not drawn.
 */

const costFields = new WeakMap<object, ReadonlySet<string>>();

/**
 * The fields of the release's items that are a standard cost, or a calculated
 * field a page shows that is worked out from one ("price minus cost"): it
 * would give the cost away. Customize offers no stored calculation on items.
 */
export function itemCostFieldIds(
  view: RequestRuntimeView,
): ReadonlySet<string> {
  const payload = view.projections.query.payload;
  if (typeof payload !== 'object' || payload === null) return new Set();
  const known = costFields.get(payload);
  if (known) return known;
  const { queries } = payload as {
    readonly queries?: readonly { readonly sourceEntityId?: unknown }[];
  };
  const found = new Set(
    [
      ...new Set(
        (Array.isArray(queries) ? queries : []).map((query) =>
          String((query as { sourceEntityId?: unknown }).sourceEntityId),
        ),
      ),
    ].flatMap(standardCostFieldIds),
  );
  if (found.size > 0) {
    const formulas = calculatedOnItems(view);
    // One worked out from another that is worked out from a cost, too.
    for (let before = -1; before !== found.size;) {
      before = found.size;
      for (const { fieldId, from } of formulas)
        if (namesField(from, found)) found.add(fieldId);
    }
  }
  costFields.set(payload, found);
  return found;
}

interface Formula {
  readonly fieldId: string;
  readonly from: unknown;
}

function calculatedOnItems(view: RequestRuntimeView): readonly Formula[] {
  const payload = view.projections.formulaRule?.payload;
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !Object.hasOwn(payload, 'calculatedFields')
  )
    return [];
  return parseCalculatedDisplayProjection(payload)
    .filter(({ declaration }) => isItemEntity(declaration.entityId))
    .map(({ declaration, left, right }) => ({
      fieldId: declaration.fieldId,
      from: [left, right],
    }));
}

/**
 * Whether the person may read what items cost: every read the release's own
 * item cost query is worked out from, all of them in one same company (or in
 * every company). The figure is one for all companies, so it is asked
 * without a company; each read is decided live. A release without that query
 * shows the figure to nobody. No denial is recorded: the item is answered.
 * While nothing in the release brings goods in at a cost, no read stands for
 * one, and only the owner is told what somebody typed (`isOwner`).
 *
 * `startsPriceOf`: or the person may run that operation, whose line price
 * starts from the figure.
 */
export async function mayReadItemCosts(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  startsPriceOf?: string,
): Promise<boolean> {
  const costs = itemCostReads(view);
  if (
    costs &&
    (await holdsReads(policy, view, costs.reads)) &&
    (!costs.unsourced || (await isOwner(policy, view, costs.reads)))
  )
    return true;
  if (startsPriceOf === undefined) return false;
  const writes = operationPermission(view, startsPriceOf);
  return (
    writes !== null &&
    holdsReads(policy, view, new Map([[writes, startsPriceOf]]))
  );
}

/**
 * BUILT-IN-OUT-1: whether the person holds the owner's seat, or every right to
 * read that the release has, as whoever installed it does. (Not every right to
 * act: some are given to nobody until the owner opens them.) Both sides of an AI
 * employee and of scheduled work must. Asked live, like each read; a role that
 * lacks one is told so by the first it lacks.
 */
async function isOwner(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  reads: ReadonlyMap<string, string>,
): Promise<boolean> {
  const [[permissionId, queryId]] = [...reads] as [[string, string]];
  const { heldRoleGroups, policyVersion } = await authorizeCurrentPolicy(
    policy,
    view,
    permissionId,
    Object.freeze({
      arguments: Object.freeze({}),
      kind: ROLE_READS_POLICY_INPUT_KIND,
      queryId,
      requestId: view.requestId,
      schemaVersion: QUERY_POLICY_INPUT_VERSION,
    }),
  );
  if (
    heldRoleGroups?.length &&
    heldRoleGroups.every((roles) =>
      roles.some(({ roleKey }) => roleKey === OWNER_SEAT_ROLE),
    )
  )
    return true;
  const known = everyReadOf.get(view) ?? new Map<string, Promise<boolean>>();
  everyReadOf.set(view, known);
  const asked = known.get(policyVersion);
  if (asked)
    // Whoever asked first may have run out of time: then it is asked again.
    return asked.catch(() => holdsEveryRead(policy, view, queryId));
  const answer = holdsEveryRead(policy, view, queryId);
  known.set(policyVersion, answer);
  answer.catch(() => known.delete(policyVersion));
  return answer;
}

/**
 * BATCH-296: every right to read, asked one by one, is hundreds of questions,
 * and one page asks it for each list that shows a cost (a list of what the rules
 * know reads several). In one request it is asked once under one version of the
 * policy, which the ask before it has just read: a right that is given or taken
 * is another version.
 */
const everyReadOf = new WeakMap<
  RequestRuntimeView,
  Map<string, Promise<boolean>>
>();
function holdsEveryRead(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  queryId: string,
): Promise<boolean> {
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly lifecycle?: unknown;
      readonly permissionId?: unknown;
    }[];
  };
  return holdsReads(
    policy,
    view,
    new Map(
      queries.flatMap(({ lifecycle, permissionId: one }) =>
        lifecycle === 'active' && typeof one === 'string'
          ? [[one, queryId] as const]
          : [],
      ),
    ),
  );
}

/**
 * Whether the person holds every one of `reads` (a permission with a query
 * that asks for it) in one same company, or in every company.
 */
export async function holdsReads(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  reads: ReadonlyMap<string, string>,
  /** READ-SCOPE-1: and in each of these, where any are named. */
  within: readonly string[] = [],
): Promise<boolean> {
  let companies: readonly string[] | undefined;
  for (const [permissionId, queryId] of reads) {
    const decision = await authorizeCurrentPolicy(
      policy,
      view,
      permissionId,
      Object.freeze({
        arguments: Object.freeze({}),
        kind: ITEM_COST_POLICY_INPUT_KIND,
        queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (decision.decision === 'ALLOW') continue;
    const here = decision.heldLegalEntityIds ?? [];
    companies = companies?.filter((id) => here.includes(id)) ?? here;
    if (companies.length === 0) return false;
  }
  return within.every((id) => companies?.includes(id) ?? true);
}

/**
 * The reads the release's item cost query is worked out from, each
 * permission with a query that asks for it. Null: the release has no such
 * query, or one that names a query it does not have. `unsourced`: nothing in
 * the release brings goods in at a cost (`NO_COST_SOURCE`).
 */
function itemCostReads(view: RequestRuntimeView): {
  readonly reads: ReadonlyMap<string, string>;
  readonly unsourced: boolean;
} | null {
  const payload = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId?: unknown;
      readonly queryType?: unknown;
      readonly lifecycle?: unknown;
      readonly sourceEntityId?: unknown;
      readonly readModel?: { readonly resultFields?: object };
    }[];
  } | null;
  const queryId = payload?.queries?.find(
    (query) =>
      query.queryType === 'get' &&
      query.lifecycle === 'active' &&
      isItemEntity(String(query.sourceEntityId)) &&
      Object.hasOwn(query.readModel?.resultFields ?? {}, ITEM_COST_RESULT),
  )?.queryId;
  if (typeof queryId !== 'string') return null;
  const definition = registeredQueryFromPinnedView(view, queryId);
  if (!definition?.readModel) return null;
  const reads = new Map([[definition.permissionId, definition.queryId]]);
  let unsourced = false;
  for (const [name, { targetId }] of Object.entries(
    definition.readModel.queries,
  )) {
    if (name === NO_COST_SOURCE) {
      unsourced = true;
      continue;
    }
    const read = registeredQueryFromPinnedView(view, targetId);
    if (!read) return null;
    reads.set(read.permissionId, read.queryId);
  }
  return { reads, unsourced };
}

/** FINISH-COST-1: no record type of the release brings goods in at a cost. */
export const nothingSaysCosts = (view: RequestRuntimeView): boolean =>
  itemCostReads(view)?.unsourced === true;

/** The permission of an active operation of the release; null: none. */
function operationPermission(
  view: RequestRuntimeView,
  operationId: string,
): string | null {
  const payload = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly operationId?: unknown;
      readonly permissionId?: unknown;
      readonly lifecycle?: unknown;
    }[];
  } | null;
  const operation = payload?.operations?.find(
    (candidate) =>
      candidate.operationId === operationId && candidate.lifecycle === 'active',
  );
  return typeof operation?.permissionId === 'string'
    ? operation.permissionId
    : null;
}

/**
 * The query without `hidden`. Null when it cannot be asked without them: a
 * total of one, or a filter of its own that names one (which records it
 * holds would tell the figure).
 */
export function queryWithoutFields(
  definition: RegisteredSemanticQueryDefinition,
  hidden: ReadonlySet<string>,
): RegisteredSemanticQueryDefinition | null {
  if (!namesField(definition, hidden)) return definition;
  if (
    definition.queryType === 'aggregate' ||
    namesField([definition.filter, definition.filterPlan ?? null], hidden)
  )
    return null;
  const { listSumFields, resolveMatchKeys, rollups, derivedTotals, ...rest } =
    definition;
  // LOOKUP-KEEP-1: a total of withheld values, and what is made of it, is not
  // added up at all.
  const counted = rollups?.filter(({ fieldId }) => !hidden.has(fieldId));
  const worked = derivedTotals?.filter(({ fieldId }) => !hidden.has(fieldId));
  const sums = listSumFields?.filter((fieldId) => !hidden.has(fieldId));
  return Object.freeze({
    ...rest,
    ...(sums?.length ? { listSumFields: Object.freeze(sums) } : {}),
    ...(resolveMatchKeys
      ? {
          resolveMatchKeys: Object.freeze(
            resolveMatchKeys.filter((key) => !hidden.has(key.fieldId)),
          ),
        }
      : {}),
    ...(counted?.length ? { rollups: Object.freeze(counted) } : {}),
    ...(worked?.length ? { derivedTotals: Object.freeze(worked) } : {}),
    selections: Object.freeze(
      definition.selections.filter(({ fieldId }) => !hidden.has(fieldId)),
    ),
  });
}

/** The query as this reader may ask it, where another query depends on it. */
export function dependentQueryWithoutFields(
  view: RequestRuntimeView,
  queryId: string,
  hidden: ReadonlySet<string>,
): RegisteredQueryDefinition | undefined {
  const definition = registeredQueryFromPinnedView(view, queryId);
  if (!definition || hidden.size === 0) return definition;
  const shown = queryWithoutFields(definition, hidden);
  return shown && shown.queryType !== 'aggregate' ? shown : undefined;
}

/** The record with `fieldIds` absent and named as withheld; `notThere`: those of
 * them that the company does not have at all, of which nothing is said. */
export function recordWithoutFields(
  record: SemanticRecordDto,
  fieldIds: ReadonlySet<string>,
  notThere: ReadonlySet<string> = new Set(),
): SemanticRecordDto {
  const named = [
    ...new Set([...(record.withheldFieldIds ?? []), ...fieldIds]),
  ].filter((fieldId) => !notThere.has(fieldId));
  const { withheldFieldIds: _before, ...rest } = record;
  void _before;
  const shown = <T>(values: Readonly<Record<string, T>>) =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(values).filter(([fieldId]) => !fieldIds.has(fieldId)),
      ),
    );
  return Object.freeze({
    ...rest,
    values: shown(record.values),
    ...(record.displayValues
      ? { displayValues: shown(record.displayValues) }
      : {}),
    ...(record.runningTime ? { runningTime: shown(record.runningTime) } : {}),
    ...(record.relationLabels && notThere.size
      ? {
          relationLabels: Object.freeze(
            Object.fromEntries(
              Object.entries(record.relationLabels).filter(
                ([id]) => !notThere.has(id),
              ),
            ),
          ),
        }
      : {}),
    ...(named.length ? { withheldFieldIds: Object.freeze(named) } : {}),
  });
}

export function resultWithoutFields(
  result: SemanticQueryResultEnvelope,
  fieldIds: ReadonlySet<string>,
  notThere?: ReadonlySet<string>,
): SemanticQueryResultEnvelope {
  return Object.freeze({
    ...result,
    records: Object.freeze(
      result.records.map((record) =>
        recordWithoutFields(record, fieldIds, notThere),
      ),
    ),
  });
}
