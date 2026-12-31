import { pinnedRecordTrees } from '../../../packages/canonical-model/src/record-tree.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';

/** What a new record of such a type starts with, and what the page says. */
export interface OwnStart {
  readonly relationIds: readonly string[];
  readonly recordId: string | null;
  readonly sentence: string;
}

/**
 * READ-SCOPE-1: a person who sees only their own records of a type and may
 * add one. The form starts with themselves, and says before anything is saved
 * when the record would be gone from their sight.
 */
export async function ownStart(
  view: RequestRuntimeView,
  gateway: Partial<Pick<SemanticQueryGateway, 'previewOwnStart'>>,
  queryId: string,
  companies: readonly string[],
  labelOf: (relationId: string) => string,
): Promise<OwnStart | null> {
  const start = await gateway.previewOwnStart?.(view, queryId, companies);
  if (!start) return null;
  const trees = new Map(
    pinnedRecordTrees(view.projections.surface.payload).map(
      ({ treeId, label }) => [treeId, label] as const,
    ),
  );
  if (start.rules.some(({ tree }) => tree)) {
    // RECORD-TREE-6: each rule must hold; one that passes down holds in two ways.
    const ways = start.rules
      .map(({ relationId, tree }) =>
        [
          ...(relationId ? [`name you as “${labelOf(relationId)}”`] : []),
          ...(tree
            ? [
                `stand under one of yours in “${trees.get(tree.treeId) ?? 'a tree of records'}”`,
              ]
            : []),
        ].join(' or '),
      )
      .join(', and that ');
    return {
      relationIds: start.relationIds,
      recordId: start.recordId,
      sentence: start.recordId
        ? `Your role shows you only the records that ${ways}. If that does not hold for this one, you will not see it any more once it is saved.`
        : `Your role shows you only the records that ${ways}, and your sign-in is linked to no person yet. You will not see this one once it is saved. Ask the owner to link your sign-in.`,
    };
  }
  const links = start.relationIds.map((id) => `“${labelOf(id)}”`).join(' and ');
  return {
    relationIds: start.relationIds,
    recordId: start.recordId,
    sentence: start.recordId
      ? `Your role shows you only the records that name you as ${links}. If you name somebody else there, or nobody, you will not see this one any more once it is saved.`
      : `Your role shows you only the records that name you as ${links}, and your sign-in is linked to no person yet. You will not see this one once it is saved. Ask the owner to link your sign-in.`,
  };
}
