/**
 * SMART-LIST-1: whether a person may be told what an engine declares, in one
 * company, asked of everything it rests on (`engine-sources.ts`). One place for
 * every block that lists a source or shows a figure; it reads no record.
 */
import type { EngineRests } from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import { fieldsWithheldFrom } from './agreed-prices.js';
import { ownRecordsFor } from './role-reads.js';
import {
  authorizeCurrentPolicy,
  legalEntityIdsFromIssuedReadScope,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from './request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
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
    'previewEligibility' | 'authorizeOwnOrWholeType'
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
      // Asked first without recording a denial.
      if (
        (await gateway.previewEligibility(view as never, queryId, company)) !==
        'eligible'
      )
        return null;
      const entityId = registeredSemanticQueryFromPinnedView(
        view,
        queryId,
      )?.sourceEntityId;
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
      !(await mayDo?.(view, rests.operationIds, company))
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
      const kept = await ownRecordsFor(policy, view, [company]);
      for (const queryId of rests.readQueryIds) {
        const entityId = registeredSemanticQueryFromPinnedView(
          view,
          queryId,
        )?.sourceEntityId;
        const plans = entityId === undefined ? undefined : kept.get(entityId);
        if (plans?.length) own.set(queryId, plans);
      }
    }
    for (const permissionId of rests.permissionIds ?? [])
      if (
        (
          await authorizeCurrentPolicy(policy, view, permissionId, {
            legalEntityId: company,
          })
        ).decision !== 'ALLOW'
      )
        return null;
    const names = rests.nameFieldIds ?? [];
    const asked = [...rests.fieldIds, ...names];
    const hidden = asked.length
      ? await fieldsWithheldFrom(policy, view, asked, undefined, [company])
      : new Set<string>();
    if (rests.fieldIds.some((fieldId) => hidden.has(fieldId))) return null;
    return {
      own,
      hidden: new Set(names.filter((fieldId) => hidden.has(fieldId))),
    };
  };
}

/** The entries a release's design uses, from its pinned surface manifest. */
export function pinnedEngineEntries<T>(
  view: Pick<RequestRuntimeView, 'projections'>,
  key: 'engineSources' | 'engineFigures',
): readonly T[] {
  const payload = view.projections.surface.payload as Readonly<
    Record<string, unknown>
  > | null;
  const found = payload?.[key];
  return Array.isArray(found) ? (found as readonly T[]) : [];
}
