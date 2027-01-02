/**
 * CHANGE-FILL-1. A prospective edit of an old record is an ordinary edit.
 * There is no operation here capable of making one. The page of a list is
 * consumed before asking for the next, in one caller-owned read snapshot.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import { ruleByActor } from '../../runtime/src/request-context.js';
import { pinnedCatalog } from '../../operations-agent/src/catalog.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  evaluateRegisteredOperationPrecondition,
  type RegisteredOperationDefinition,
  type RegisteredRecordOperationDefinition,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { logicBlocksUsedOn } from './logic-block-binding.js';
import { hasLines } from './lines-seen.js';
import {
  loadPinnedStorageTarget,
  ModuleRuntimeInterpreterError,
  parseMutationInput,
} from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';
/** The question carries neither a record list nor a grant. Both the list
 * and the authority are resolved against the caller's pinned release. */
export interface OlderFill {
  readonly company: string;
  readonly queryId: string;
  readonly operationId: string;
  readonly fieldId: string;
  readonly value: string;
}

interface Counts {
  readonly status: 'counted';
  readonly eligible: number;
  readonly locked: number;
  readonly archived: number;
  readonly filled: number;
  /** Also detects equal counts over different records. Never a grant. */
  readonly review: string;
}
export type OlderFillPreview =
  Counts | { readonly status: 'unavailable' | 'invalid' };
const unavailable = { status: 'unavailable' } as const;

// The channel used for the eventual edit does not identify the caller.
export const personFilling = (view: RequestRuntimeView): boolean =>
  ruleByActor(trustedContextForRequestRuntimeView(view), {
    person: () => true,
    aiEmployee: () => false,
    scheduledRun: () => false,
    program: () => false,
  });

export class NoFillPerson extends Error {}

/** A workflow's own principal is known to the database. Ask the existing
 * bulk job door for zero rows. It still checks its signed-in caller and
 * current membership of this company, and releases no job data. */
export async function requireFillPerson(client: PoolClient, company: string) {
  try {
    const { rows } = await client.query<{ here: boolean }>(
      "SELECT platform.bulk_jobs_mine($1,0) = '[]'::jsonb AS here",
      [company],
    );
    if (rows[0]?.here !== true) throw new NoFillPerson();
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === '42501' &&
      ['agent.unavailable', 'bulk.unavailable'].includes(error.message)
    )
      throw new NoFillPerson();
    throw error;
  }
}

function plainUpdate(
  operation: RegisteredOperationDefinition | undefined,
): operation is RegisteredRecordOperationDefinition {
  return (
    operation?.effect.kind === 'updateRecordEffect' &&
    operation.lifecycle === 'active' &&
    !operation.ownRoleKeys?.length &&
    !operation.excludedRoleKeys?.length &&
    !('changeApproval' in operation && operation.changeApproval)
  );
}

export type FillQueries = Pick<
  SemanticQueryGateway,
  | 'invoke'
  | 'previewEligibility'
  | 'previewOwnRecordsOnly'
  | 'previewWithheldFields'
>;
export type FillEntity = StorageTargetPayloadV1['entities'][number];

export async function hiddenForFill(
  view: RequestRuntimeView,
  {
    operationId,
    queryId,
    company,
  }: Pick<OlderFill, 'operationId' | 'queryId' | 'company'>,
  queries: FillQueries,
  operations: Pick<SemanticOperationGateway, 'previewEligibility'>,
) {
  if (
    (await operations.previewEligibility(view, [operationId], company)) !==
      'eligible' ||
    (await queries.previewEligibility(view, queryId, company)) !== 'eligible' ||
    (await queries.previewOwnRecordsOnly(view, queryId, [company]))
  )
    return null;
  return queries.previewWithheldFields(view, queryId, [company]);
}

export async function countOlderFill(
  pool: Pool,
  view: RequestRuntimeView,
  { company, queryId, operationId, fieldId, value }: OlderFill,
  queries: FillQueries,
  operations: Pick<SemanticOperationGateway, 'previewEligibility'>,
  mayGoTogether: (operation: RegisteredOperationDefinition) => boolean,
  proof?: {
    inspect(definition: unknown, entityId: string): void;
    checked(entity: FillEntity): boolean;
    eligible(recordId: string, revision: number): void;
  },
): Promise<OlderFillPreview> {
  if (!personFilling(view)) return unavailable;
  const catalog = pinnedCatalog(view);
  const operation = catalog.operation(operationId);
  const list = registeredSemanticQueryFromPinnedView(view, queryId);
  if (
    !plainUpdate(operation) ||
    !mayGoTogether(operation) ||
    !list ||
    list.queryType !== 'list' ||
    list.lifecycle !== 'active' ||
    list.readModel ||
    list.tier !== 'q0' ||
    list.filter.kind !== 'booleanPredicate' ||
    list.filter.value !== true ||
    list.legalEntityScope?.cardinality !== 'exactlyOne' ||
    list.sourceEntityId !== operation.effect.entity.targetId
  )
    return unavailable;
  const { sourceEntityId: entityId } = list;
  const hidden = await hiddenForFill(
    view,
    { operationId, queryId, company },
    queries,
    operations,
  );
  if (!hidden) return unavailable;
  const visible = (id: string) =>
    !hidden.has(id) && list.selections.some((one) => one.fieldId === id);
  const contract = operation.inputContract;
  const field = contract?.fields.find((one) => one.fieldId === fieldId);
  if (
    !visible(fieldId) ||
    !contract?.writableFieldIds.includes(fieldId) ||
    field?.fieldKind !== 'textFieldType' ||
    contract.assignedFields?.length ||
    contract.resolvedValues?.length
  )
    return unavailable;

  // Keep documents, signed or approved acts, and any other records whose
  // edits could rest on work beyond their own fields out of this proof.
  for (const other of catalog.operations) {
    if (other.lifecycle !== 'active') continue;
    const effect = other.effect;
    if (effect.kind === 'registeredCapabilityEffect') {
      if (
        catalog.operationEntity(other) === entityId ||
        effect.moves?.some((move) => move.entityId === entityId)
      )
        return unavailable;
      continue;
    }
    if (effect.entity.targetId !== entityId) continue;
    if (
      ('changeApproval' in other && other.changeApproval) ||
      (effect.kind === 'transitionStateEffect' &&
        (effect.approval ||
          effect.linkedSteps?.length ||
          effect.conditions?.length ||
          !visible(effect.stateFieldId)))
    )
      return unavailable;
  }
  // A calculation can replace a proposed answer. A validation can refuse
  // one even after its input and both images pass. Leave such edits to
  // their ordinary writer until the whole decision can be made here.
  const rules = view.projections.formulaRule;
  if (
    rules &&
    parseFormulaValidationBindings(rules.payload).some(({ rule }) =>
      rule.boundOperationIds.includes(operationId),
    )
  )
    return unavailable;
  const context = trustedContextForRequestRuntimeView(view);
  const storage = await withTrustedRequestRead(
    pool,
    context,
    async (client) => {
      await requireFillPerson(client, company);
      return loadPinnedStorageTarget(
        client,
        { view, context },
        () => undefined,
        proof && ((definition) => proof.inspect(definition, entityId)),
      );
    },
  );
  if (logicBlocksUsedOn(storage.logicBlockDefinition, entityId).length)
    return unavailable;
  const entity = storage.entities.find((one) => one.entityId === entityId);
  const asks = entity?.asksNew?.filter((one) => one.whenEdited);
  if (
    !entity?.legalEntity ||
    entity.factStorage ||
    entity.periodLock ||
    entity.confirmedFact ||
    asks?.length !== 1 ||
    asks[0]!.id !== fieldId ||
    asks[0]!.of ||
    hasLines(storage, entityId) ||
    storage.relations.some(
      (one) =>
        one.ownership === 'parentScopedChild' &&
        one.sourceEntityId === entityId,
    ) ||
    entity.uniqueKeys.length ||
    entity.indexes.some(
      ({ indexKind }) =>
        indexKind === 'scopedUnique' || indexKind === 'caseInsensitiveUnique',
    )
  )
    return unavailable;
  const target = entity.columns.find(
    (column) => column.canonicalFieldId === fieldId,
  );
  if (
    !target ||
    target.physicalName !== asks[0]!.physicalName ||
    !target.nullable ||
    (proof &&
      (!proof.checked(entity) ||
        entity.columns.some(
          (column) =>
            column.fieldContract.fieldKind === 'enumFieldType' &&
            !visible(column.canonicalFieldId),
        ))) ||
    entity.derivedStateFields.some(({ fieldId: id }) => !visible(id))
  )
    return unavailable;
  if (typeof value !== 'string' || value.trim() === '')
    return { status: 'invalid' };
  // Check the value even when no older record needs it. This uses precisely
  // the same operation, input grammar, field bounds and allowed answers.
  try {
    parseMutationInput(
      operation,
      {
        recordId: randomUUID(),
        expectedRevision: 1,
        patch: { [fieldId]: value },
      },
      view.projections.surface.payload,
      view.projections.operation.payload,
    );
  } catch (error) {
    if (error instanceof ModuleRuntimeInterpreterError)
      return { status: 'invalid' };
    throw error;
  }

  const review = createHash('sha256').update(
    JSON.stringify([
      view.tenantId,
      view.environmentId,
      view.principalId,
      view.pointer.fence,
      view.release.releaseId,
      company,
      queryId,
      operationId,
      fieldId,
      value,
    ]),
  );
  let eligible = 0,
    locked = 0,
    archived = 0,
    filled = 0;
  let afterRecordId = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const page = await queries
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          includeArchived: true,
          [list.legalEntityScope.operand.parameterId]: company,
          list: {
            matchMode: 'substring',
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            pageSize: 100,
            cursor: null,
            afterRecordId,
          },
        },
      })
      .catch((error: unknown) => {
        if (error instanceof SemanticQueryPolicyDeniedError) return null;
        throw error;
      });
    if (
      !page ||
      page.outcome === 'unsupported' ||
      !page.listCoverage?.includeArchived
    )
      return unavailable;
    for (const record of page.records) {
      if (
        record.entityId !== entityId ||
        record.namesOnly ||
        record.recordId <= afterRecordId ||
        !Object.hasOwn(record.values, fieldId) ||
        record.withheldFieldIds?.includes(fieldId)
      )
        return unavailable;
      afterRecordId = record.recordId;
      const previous = record.values[fieldId];
      if (previous !== null && typeof previous !== 'string') return unavailable;
      if (previous !== null && previous.trim() !== '') {
        if (!record.archived) filled++;
        continue;
      }
      if (record.archived) {
        archived++;
        continue;
      }
      const check = evaluateRegisteredOperationPrecondition(
        operation.precondition,
        record.values,
        { absentUnknown: true },
      );
      const projected = evaluateRegisteredOperationPrecondition(
        operation.precondition,
        { ...record.values, [fieldId]: value },
        { absentUnknown: true },
      );
      if (
        check.outcome === 'unsupported' ||
        projected.outcome === 'unsupported'
      )
        return unavailable;
      if (check.outcome === 'refused' || projected.outcome === 'refused') {
        locked++;
        continue;
      }
      review.update(JSON.stringify([record.recordId, record.revision]));
      proof?.eligible(record.recordId, record.revision);
      eligible++;
    }
    if (!page.listCoverage.hasMore) break;
    if (!page.records.length) return unavailable;
  }
  return {
    status: 'counted',
    eligible,
    locked,
    archived,
    filled,
    review: review
      .update(JSON.stringify([eligible, locked, archived, filled]))
      .digest('hex'),
  };
}
