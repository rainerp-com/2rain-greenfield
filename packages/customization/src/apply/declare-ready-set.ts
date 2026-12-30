import {
  readySetProblem,
  readySetsInOrder,
  readySetsOf,
  type ReadySet,
} from '../../../canonical-model/src/ready-set.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, isTenantId, refusal } from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareReadySet' }>;
const CODE = 'CUSTOMIZE_READY_SET_INVALID';

/** BOOKS-START-1: a ready-made set of a company, new, changed or taken off. It
 * writes the set into the design and nothing else: no page, action, permission
 * or stored value. One that is taken off is kept, so that what it did can still
 * be taken back. */
export function applyReadySet(authored: Json, patch: Patch): Outcome | null {
  const sets = readySetsOf(authored);
  const { show, set } = patch;
  const setId = show ? set?.setId : patch.setId;
  if (!setId || (show ? patch.setId : set) !== undefined)
    return refusal(CODE, 'Say the whole set, or which set goes.');
  if (!isTenantId(setId))
    return refusal(CODE, 'Only a set of your own can be changed here.');
  const there = sets.find((one) => one.setId === setId);
  const write = (next: ReadySet) => {
    authored.readySets = readySetsInOrder([
      ...sets.filter((one) => one.setId !== setId),
      next,
    ]);
    return null;
  };
  if (!show || !set) {
    if (there?.lifecycle !== 'active')
      return refusal(CODE, 'There is no such ready-made set to take off.');
    return write({ ...there, lifecycle: 'retired' });
  }
  const next: ReadySet = set;
  if (next.lifecycle !== 'active')
    return refusal(CODE, 'A set is taken off by its own change.');
  const same = sets.find(
    (one) =>
      one.setId !== setId &&
      one.lifecycle === 'active' &&
      one.label.trim().toLowerCase() === next.label.trim().toLowerCase(),
  );
  if (same)
    return refusal(CODE, `There is a ready-made set “${same.label}” already.`);
  if (there && JSON.stringify(there) === JSON.stringify(next))
    return refusal(CODE, `“${next.label}” is like this already.`);
  const problem = readySetProblem(next, authored);
  return problem
    ? refusal(CODE, `This set cannot be saved: ${problem}`)
    : write(next);
}
