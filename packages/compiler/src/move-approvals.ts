/**
 * X30-APPROVAL-BLOCK (X5): an approval is admitted only where every writer of
 * the approved lifecycle goes through the check.
 *
 * Only the generic transition writer consumes a move decision and only the
 * generic update writer applies a change decision. A capability executor or an
 * operation's declared block that moves the same machine would move it with
 * no decision, so an approval on such a machine is refused at compile time by
 * the same census rule that admits a `recordTransitioned` workflow
 * (`workflowTransitionTargets`: every declared transition performed by an
 * active generic move, no declared block moving the header;
 * test/architecture/record-state-writers.test.ts holds the writer census).
 */
import {
  type ApprovalBindingProblem,
  compiledApprovalBindings,
} from '../../canonical-model/src/move-approval.js';
import { workflowTransitionTargets } from './workflows.js';

type Revision = Parameters<typeof compiledApprovalBindings>[0] &
  Parameters<typeof workflowTransitionTargets>[0] & {
    readonly languageVersion: string;
  };

export function moveApprovalProblem(
  revision: Revision,
): ApprovalBindingProblem {
  const bound = compiledApprovalBindings(revision);
  if (bound.problem) return bound.problem;
  if (bound.moves.size === 0 && bound.changes.size === 0) return null;
  // Release admission binds approvals to their declaration on v6 only.
  if (revision.languageVersion !== 'v6')
    return {
      subject: [...bound.moves.keys(), ...bound.changes.keys()][0]!,
      rule: 'An approval is declared in a v6 application.',
    };
  const covered = workflowTransitionTargets(revision);
  const uncovered =
    'An approval is declared only on a lifecycle that no other writer moves: every action is a generic move and no capability or declared block moves the record.';
  for (const [operationId, approval] of bound.moves)
    if (!covered.has(approval.deciderResourceId))
      return { subject: operationId, rule: uncovered };
  for (const [operationId, approval] of bound.changes)
    if (!covered.has(approval.header.entityId))
      return { subject: operationId, rule: uncovered };
  return null;
}
