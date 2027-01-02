/**
 * The person who asks to end a change may not be allowed to write or
 * remove a company rule. Check the whole effect, including what goes
 * with the change and what comes back when an ending is undone.
 */
import { canonicalize } from '../../canonical-model/src/index.js';
import { isCompanyRule } from '../../canonical-model/src/logic-block.js';
import type { CustomizationPatch } from './patch.js';
import type { UpgradeAnswer } from './upgrade-answers.js';
import { standingMembers, type LiveChange } from './what-stands.js';

export const touchesCompanyRule = (patch: CustomizationPatch): boolean =>
  patch.kind === 'removeCompanyRule' ||
  (patch.kind === 'saveLogicBlock' && isCompanyRule(patch.block)) ||
  (patch.kind === 'changeSet' && patch.patches.some(touchesCompanyRule));

/** Keep each rule at its own place in the chain. A matching rule elsewhere
 * cannot excuse a removal, replacement or return here. */
export function changesStandingRule(
  chain: readonly CustomizationPatch[],
  patchIds: readonly string[],
  answers: readonly UpgradeAnswer[],
  ending: LiveChange,
): boolean {
  const before = standingMembers(chain, patchIds, answers);
  const after = standingMembers(
    [...chain, ending],
    [...patchIds, undefined],
    answers,
  );
  return before.some((group, index) =>
    group.some((one, member) => {
      const next = after[index]?.[member] ?? null;
      if (
        !(one && touchesCompanyRule(one)) &&
        !(next && touchesCompanyRule(next))
      )
        return false;
      return canonicalize(one) !== canonicalize(next);
    }),
  );
}
