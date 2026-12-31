/**
 * STANDING-YES-1: an owner writes down what a program of theirs may have done by
 * itself. It gives nothing until they sign it with their passkey (the decision
 * `standingYes`). The rights it lists are the least that the act needs: reading
 * its record and what it makes, and the act itself, each cut to what the owner has.
 */
import type { StandingAct } from '../../canonical-model/src/standing-acts.js';
import { standingActLine } from '../../canonical-model/src/standing-act-line.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { CURRENT_POLICY_RUNTIME_BINDINGS } from './current-policy.js';
import type { StandingAuthorityEntry } from './standing-authority.js';

/** The signed decisions' kinds (0092's registry). */
export const STANDING_YES_DECISION = 'standingYes';
export const STANDING_YES_GO_ON_DECISION = 'standingYesGoOn';

/** The acts of one design, and what each of its rights is a right on. */
export interface SignableActs {
  readonly acts: readonly StandingAct[];
  readonly resources: ReadonlyMap<string, string>;
}

export interface StandingYesTerms {
  readonly most_count: number;
  readonly measure: 'none' | 'field' | 'quantity' | 'total';
  readonly measure_field?: string;
  readonly currency?: string;
  readonly currency_field?: string;
  readonly unit?: string;
  readonly unit_scale?: number;
  /** How many days back what it writes may be dated; absent: none. */
  readonly days_back?: number;
  /** In whole hundredths, or in the smallest part of the unit. */
  readonly most_one?: number;
  readonly most_day?: number;
  readonly last_day?: string;
  readonly untouched_field?: string;
  readonly fields?: readonly string[];
  readonly full_day?: 'person' | 'nextDay';
  readonly waiting?: 'person' | 'too';
  /** What it is all called is read from the design in the database: a word from
   * here would be signed by nobody. */
  readonly fixed?: Readonly<Record<string, string>>;
}

export function standingYesRights(
  view: RequestRuntimeView,
  act: Pick<
    StandingAct,
    'actId' | 'kind' | 'reads' | 'runs' | 'typeId' | 'writes'
  >,
  { resources }: SignableActs,
): readonly StandingAuthorityEntry[] {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(({ operationId }) => operationId === (act.runs ?? act.actId));
  if (!operation) throw new Error('standing.unavailable');
  const reads = [act.typeId, ...act.reads].flatMap((entityId) => {
    const query = pinnedRecordReadQuery(view, entityId);
    const read =
      query && registeredSemanticQueryFromPinnedView(view, query.queryId);
    return read
      ? [
          {
            operation: null,
            permission: read.permissionId,
            resource: read.sourceEntityId,
          },
        ]
      : [];
  });
  // A draft, a slip and goods are worked out from more of these types than their
  // record: the hours on it, for one. Every read that they have belongs to it.
  const types = new Set([act.typeId, ...act.reads]);
  const more = ['bill', 'entry', 'goods', 'issue', 'pay', 'slip'].includes(
    act.kind,
  )
    ? (
        view.projections.query.payload as unknown as {
          readonly queries: readonly {
            readonly lifecycle: string;
            readonly permissionId: string | null;
            readonly sourceEntityId: string;
          }[];
        }
      ).queries.flatMap(({ lifecycle, permissionId, sourceEntityId }) =>
        lifecycle === 'active' && permissionId && types.has(sourceEntityId)
          ? [
              {
                operation: null,
                permission: permissionId,
                resource: sourceEntityId,
              },
            ]
          : [],
      )
    : [];
  const entries: StandingAuthorityEntry[] = [
    ...CURRENT_POLICY_RUNTIME_BINDINGS.map(({ permissionId, resourceId }) => ({
      operation: null,
      permission: permissionId,
      resource: resourceId,
    })),
    ...reads,
    ...more,
    ...[act.actId, act.writes].map((one) => ({
      operation: one,
      // The right to press the button, and no other one.
      permission: operation.permissionId,
      resource: resources.get(operation.permissionId) ?? act.typeId,
    })),
  ];
  return [
    ...new Map(entries.map((one) => [JSON.stringify(one), one])).values(),
  ];
}

/** The line of the catalogue that is signed with it. */
export const lineOfAct = (
  view: RequestRuntimeView,
  { actId, runs = actId }: Pick<StandingAct, 'actId' | 'runs'>,
): string => {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(({ operationId }) => operationId === runs);
  if (!operation) throw new Error('standing.unavailable');
  return standingActLine(operation.effect);
};
