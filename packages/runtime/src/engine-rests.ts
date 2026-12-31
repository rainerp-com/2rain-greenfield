/**
 * SMART-LIST-1: whether a person may be told what an engine declares, in one
 * company, asked of everything it rests on (`engine-sources.ts`). One place for
 * every block that lists a source or shows a figure; it reads no record.
 */
import type { EngineRests } from '../../canonical-model/src/engine-sources.js';
import {
  sharedRecordFieldIds,
  sharedRecordRelationIds,
} from '../../canonical-model/src/role-choices.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import { fieldsWithheldFrom } from './agreed-prices.js';
import { ownRecordsAsOpened, ownRecordsFor } from './role-reads.js';
import {
  authorizeCurrentPolicy,
  legalEntityIdsFromIssuedReadScope,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import {
  QUERY_POLICY_INPUT_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

export interface AllowedRests {
  /** What keeps the person to their own records, by query. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** The name fields that are kept from the person. */
  readonly hidden: ReadonlySet<string>;
}

export interface RestsAsker {
  readonly gateway: Pick<
    SemanticQueryGateway,
    | 'previewEligibility'
    | 'previewOwnRecordsOnly'
    | 'previewWithheldFields'
    | 'previewSharedRecord'
    | 'authorizeOwnOrWholeType'
  >;
  readonly policy: CurrentPolicyGateway;
  /** Whether the person may do each of these acts in the company. */
  readonly mayDo?: (
    view: RequestRuntimeView,
    operationIds: readonly string[],
    company: string,
  ) => Promise<boolean>;
}

/** One request's questions; the same list is asked once. */
export function restsAsker(
  { gateway, policy, mayDo }: RestsAsker,
  view: RequestRuntimeView,
  company: string,
) {
  const lists = new Map<string, Promise<readonly OwnRecordsPlan[] | null>>();
  const ownOf = (queryId: string) => {
    const known = lists.get(queryId);
    if (known) return known;
    const asked = (async () => {
      const list = registeredQueryFromPinnedView(view as never, queryId);
      // BOOKS-REPORT-1: a list that every company shares, or one whose figures
      // an engine works out, has no rows of one person to be kept to: it is
      // asked whole, as whoever opens it is.
      if (list && (list.readModel || !list.legalEntityScope))
        return (await gateway.previewEligibility(
          view as never,
          queryId,
          list.legalEntityScope ? company : null,
        )) === 'eligible' &&
          !(await gateway.previewOwnRecordsOnly(
            view as never,
            queryId,
            // A type every company shares: as its own list asks it, for none.
            list.legalEntityScope ? [company] : [],
          ))
          ? []
          : null;
      // Asked first without recording a denial.
      if (
        (await gateway.previewEligibility(view as never, queryId, company)) !==
        'eligible'
      )
        return null;
      const entityId = list?.sourceEntityId;
      if (entityId === undefined) return null;
      const allowed = await gateway.authorizeOwnOrWholeType(
        view as never,
        { queryId, entityId },
        company,
      );
      return allowed &&
        allowed.scope.policyVersion === view.entryPolicyVersion &&
        legalEntityIdsFromIssuedReadScope(allowed.scope, view)[0] === company
        ? allowed.own
        : null;
    })();
    lists.set(queryId, asked);
    return asked;
  };
  const readsAlone = async (permissionIds: readonly string[]) => {
    for (const permissionId of permissionIds)
      if (
        (
          await authorizeCurrentPolicy(policy, view, permissionId, {
            legalEntityId: company,
          })
        ).decision === 'ALLOW'
      )
        return true;
    return false;
  };
  /** What the person may have of it, or null when it is kept from them. */
  return async (rests: EngineRests): Promise<AllowedRests | null> => {
    const own = new Map<string, readonly OwnRecordsPlan[]>();
    for (const queryId of rests.queryIds) {
      const plans = await ownOf(queryId);
      if (!plans || (rests.wholeQueryIds?.includes(queryId) && plans.length))
        return null;
      own.set(queryId, plans);
    }
    if (
      rests.operationIds?.length &&
      !(await mayDo?.(view, rests.operationIds, company)) &&
      !(await readsAlone(rests.readBy ?? []))
    )
      return null;
    for (const queryId of rests.readQueryIds ?? [])
      if (
        (await gateway.previewEligibility(view as never, queryId, company)) !==
        'eligible'
      )
        return null;
    // TICK-ACT-1: a type every company shares has no list in a company, so it
    // stands here; who is kept to their own of it is kept to them all the same.
    if (rests.readQueryIds?.length) {
      const kept = await ownRecordsAsOpened(policy, view, company);
      for (const queryId of rests.readQueryIds) {
        const entityId = registeredQueryFromPinnedView(
          view as never,
          queryId,
        )?.sourceEntityId;
        const plans = entityId === undefined ? undefined : kept.get(entityId);
        if (plans?.length) own.set(queryId, plans);
      }
    }
    // As the gateway asks a list that is kept to a tree: what stands where is
    // told to who may open that list itself, and it is of no company.
    for (const queryId of rests.sharedQueryIds ?? []) {
      const list = registeredQueryFromPinnedView(view as never, queryId);
      if (!list || list.legalEntityScope || list.lifecycle !== 'active')
        return null;
      const { decision } = await authorizeCurrentPolicy(
        policy,
        view,
        list.permissionId,
        Object.freeze({
          arguments: Object.freeze({}),
          kind: 'registeredSemanticListRelationPolicyInput',
          queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        }),
      );
      if (decision !== 'ALLOW') return null;
      // For no company, as that list: a role that sees them all in one company
      // widens nothing there.
      const plans = (await ownRecordsFor(policy, view)).get(
        list.sourceEntityId,
      );
      if (plans?.length) own.set(queryId, plans);
    }
    for (const { queryId, fieldIds } of rests.names ?? [])
      if (
        (await gateway.previewEligibility(
          view as never,
          queryId,
          registeredQueryFromPinnedView(view as never, queryId)
            ?.legalEntityScope
            ? company
            : null,
          'label',
          fieldIds,
        )) !== 'eligible'
      )
        return null;
    for (const permissionId of rests.permissionIds ?? [])
      if (
        (
          await authorizeCurrentPolicy(policy, view, permissionId, {
            legalEntityId: company,
          })
        ).decision !== 'ALLOW'
      )
        return null;
    // Where a link leads that the company added to a customer or an item is as
    // much a thing of that record as a field it added: a tick does not tell it.
    for (const { queryId, relationId } of rests.links ?? []) {
      const type = registeredQueryFromPinnedView(
        view as never,
        queryId,
      )?.sourceEntityId;
      if (
        type === undefined ||
        (!sharedRecordRelationIds(type).has(relationId) &&
          (await gateway.previewSharedRecord(view as never, queryId)) !== null)
      )
        return null;
    }
    const names = rests.nameFieldIds ?? [];
    const asked = [...rests.fieldIds, ...names];
    const hidden = asked.length
      ? new Set(
          await fieldsWithheldFrom(policy, view, asked, undefined, [company]),
        )
      : new Set<string>();
    // BATCH-283: a role that opens a customer or an item by a tick alone is
    // shown some of its fields; what the company added, such as an address, is
    // kept from it on the record's page, and so from a list over an engine too.
    if (asked.length)
      for (const queryId of [
        ...rests.queryIds,
        ...(rests.readQueryIds ?? []),
      ]) {
        const type = registeredQueryFromPinnedView(
          view as never,
          queryId,
        )?.sourceEntityId;
        if (type === undefined || sharedRecordFieldIds(type).size === 0)
          continue;
        for (const fieldId of await gateway.previewWithheldFields(
          view as never,
          queryId,
          [company],
        ))
          hidden.add(fieldId);
      }
    if (rests.fieldIds.some((fieldId) => hidden.has(fieldId))) return null;
    return {
      own,
      hidden: new Set(names.filter((fieldId) => hidden.has(fieldId))),
    };
  };
}
