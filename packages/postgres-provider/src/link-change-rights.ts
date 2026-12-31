/**
 * RECORD-TREE-6: what a change of a link of a saved record does to who may open
 * it. Asked by both ways a link changes: the one a company says may change later
 * (`link-change-gateway.ts`), and the place a booked record's stock is at
 * (`link-change-action.ts`). Rights 8 of RECORD-TREE-1: whoever moves reads it
 * before the yes, and both places are ones they may open.
 */
import { NOT_VISIBLE_TO_YOU } from '../../canonical-model/src/role-reads.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { roleReadsOfView } from '../../runtime/src/role-reads.js';
import type { SemanticRecordDto } from '../../runtime/src/semantic-query-gateway.js';

/** What a changed link decides for people who see only their own records. */
export interface LinkOpens {
  /** The links that decide whose records a role sees. */
  readonly opensFor: readonly string[];
  /** Those of them that also decide who may open what stands under it. */
  readonly opensUnder: readonly string[];
}
export function linkOpens(
  view: RequestRuntimeView,
  relationIds: readonly string[],
): LinkOpens {
  const roles = roleReadsOfView(view);
  return {
    opensFor: relationIds.filter((relationId) =>
      roles.some((one) =>
        JSON.stringify(one.own ?? null).includes(`"${relationId}"`),
      ),
    ),
    opensUnder: relationIds.filter((relationId) =>
      roles.some(({ own }) =>
        [...(own?.tree?.links ?? []), ...(own?.tree?.own ?? [])].some(
          (one) => one.relationId === relationId,
        ),
      ),
    ),
  };
}

/** The same in words, before the yes. `own`, `label`: as a sentence has them. */
export const opensSentences = (
  { opensFor, opensUnder }: LinkOpens,
  own: string,
  label: (relationId: string) => string,
): readonly string[] =>
  opensFor.map((relationId) =>
    opensUnder.includes(relationId)
      ? `Who may open this ${own}, or what stands under it, goes by ${label(relationId)}: whoever sees only their own records may lose them or get them with this change, and may do with them what their role lets them do with their own. There may be others under it that you may not open.`
      : `Who may open this ${own} goes by ${label(relationId)}: whoever sees only their own records may lose it or get it with this change.`,
  );

/** Whether what is some role's own passes down by this link. */
export const passesDownBy = (
  view: RequestRuntimeView,
  relationId: string,
): boolean =>
  roleReadsOfView(view).some(({ own }) =>
    own?.tree?.links.some((one) => one.relationId === relationId),
  );

/** Whether the link names a record that is not this person's own. It reads as
 * null, and is not empty. */
export const namesOthers = (
  record: SemanticRecordDto,
  relationId: string,
): boolean => record.relationLabels?.[relationId]?.label === NOT_VISIBLE_TO_YOU;

export const STANDS_IN_HIDDEN =
  'It stands in a record that you may not open. Somebody who may open both places has to move it. Nothing was changed.';
export const CHOSE_HIDDEN =
  'You may not open the record you chose, or there is none. Choose another one. Nothing was changed.';
