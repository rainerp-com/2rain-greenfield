import {
  ITEM_COST_POLICY_INPUT_KIND,
  ITEM_COST_READ_MODEL_BINDING,
  isItemEntity,
  namesField,
  standardCostFieldIds,
} from '../../canonical-model/src/item-costs.js';
import { parseCalculatedDisplayProjection } from '../../canonical-model/src/calculated-display-projection.js';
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
 * The fields of the release's items that are a standard cost or are worked
 * out from one: a calculated field a page shows ("price minus cost") or a
 * stored one. Either would give the cost away.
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
    const formulas = [...calculatedOnItems(view), ...storedOnItems(view)];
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

function storedOnItems(view: RequestRuntimeView): readonly Formula[] {
  const payload = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly effect?: { readonly entity?: { readonly targetId?: unknown } };
      readonly inputContract?: {
        readonly derivedFields?: readonly { readonly fieldId?: unknown }[];
      };
    }[];
  } | null;
  return (payload?.operations ?? [])
    .filter((operation) =>
      isItemEntity(String(operation.effect?.entity?.targetId)),
    )
    .flatMap((operation) => operation.inputContract?.derivedFields ?? [])
    .map((derived) => ({ fieldId: String(derived.fieldId), from: derived }));
}

/**
 * Whether the person may read what items cost: every read the release's own
 * item cost query is worked out from, all of them in one same company (or in
 * every company). The figure is one for all companies, so it is asked
 * without a company; each read is decided live. A release without that query
 * shows the figure to nobody. No denial is recorded: the item is answered.
 *
 * `startsPriceOf`: or the person may run that operation, whose line price
 * starts from the figure.
 */
export async function mayReadItemCosts(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  startsPriceOf?: string,
): Promise<boolean> {
  const held = async (reads: ReadonlyMap<string, string>) => {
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
    return true;
  };
  const reads = itemCostReads(view);
  if (reads && (await held(reads))) return true;
  if (startsPriceOf === undefined) return false;
  const writes = operationPermission(view, startsPriceOf);
  return writes !== null && held(new Map([[writes, startsPriceOf]]));
}

/**
 * The reads the release's item cost query is worked out from, each
 * permission with a query that asks for it. Null: the release has no such
 * query, or one that names a query it does not have.
 */
function itemCostReads(
  view: RequestRuntimeView,
): ReadonlyMap<string, string> | null {
  const payload = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId?: unknown;
      readonly queryType?: unknown;
      readonly lifecycle?: unknown;
      readonly readModel?: { readonly binding?: unknown };
    }[];
  } | null;
  const queryId = payload?.queries?.find(
    (query) =>
      query.queryType === 'get' &&
      query.lifecycle === 'active' &&
      query.readModel?.binding === ITEM_COST_READ_MODEL_BINDING,
  )?.queryId;
  if (typeof queryId !== 'string') return null;
  const definition = registeredQueryFromPinnedView(view, queryId);
  if (!definition?.readModel) return null;
  const reads = new Map([[definition.permissionId, definition.queryId]]);
  for (const { targetId } of Object.values(definition.readModel.queries)) {
    const read = registeredQueryFromPinnedView(view, targetId);
    if (!read) return null;
    reads.set(read.permissionId, read.queryId);
  }
  return reads;
}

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
  const { listSumFields, resolveMatchKeys, ...rest } = definition;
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

/** The record with `fieldIds` absent and named as withheld. */
export function recordWithoutFields(
  record: SemanticRecordDto,
  fieldIds: ReadonlySet<string>,
): SemanticRecordDto {
  const shown = <T>(values: Readonly<Record<string, T>>) =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(values).filter(([fieldId]) => !fieldIds.has(fieldId)),
      ),
    );
  return Object.freeze({
    ...record,
    values: shown(record.values),
    ...(record.displayValues
      ? { displayValues: shown(record.displayValues) }
      : {}),
    withheldFieldIds: Object.freeze([
      ...new Set([...(record.withheldFieldIds ?? []), ...fieldIds]),
    ]),
  });
}

export function resultWithoutFields(
  result: SemanticQueryResultEnvelope,
  fieldIds: ReadonlySet<string>,
): SemanticQueryResultEnvelope {
  return Object.freeze({
    ...result,
    records: Object.freeze(
      result.records.map((record) => recordWithoutFields(record, fieldIds)),
    ),
  });
}

/**
 * What an operation returns of the record it wrote. The write is decided by
 * its own permission, which shows nobody a cost. The write is already
 * committed here, so a decision that fails withholds the figure rather than
 * refusing the answer.
 */
export async function readBackWithoutItemCosts<
  T extends { readonly readBack: SemanticRecordDto | null },
>(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  result: T,
): Promise<T> {
  const { readBack } = result;
  if (!readBack || !isItemEntity(readBack.entityId)) return result;
  const held = new Set(
    [...itemCostFieldIds(view)].filter((fieldId) => fieldId in readBack.values),
  );
  if (
    held.size === 0 ||
    (await mayReadItemCosts(policy, view).catch(() => false))
  )
    return result;
  return Object.freeze({
    ...result,
    readBack: recordWithoutFields(readBack, held),
  });
}
