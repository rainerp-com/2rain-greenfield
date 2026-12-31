/**
 * GOING-OUT-1: what was chosen on the form "Rule on an action: only when it is
 * paid" (customize-screen.ts).
 */
import type { BillsPaidRequirement } from '../../../packages/customization/src/bills-paid-draft.js';
import { paidAmountSubmission } from './paid-amount-form.js';
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';

/** The tick of a kind of held money: this, then the kind. */
export const HELD_TICK = 'held:';

/** What was chosen, or null when it is not on offer. */
export function billsPaidSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): BillsPaidRequirement | null {
  if (form.requires !== 'billsPaid' || !target.billsPaid) return null;
  const through = target.moves.find(
    (move) => move.operationId === form.letThrough,
  );
  const amount = paidAmountSubmission(form);
  const share = typeof form.share === 'string' ? form.share.trim() : '';
  // By the kind itself, never by its place in the list, which another change
  // may have moved since; one that is gone is refused in words by the change.
  const held = Object.keys(form).flatMap((name) =>
    name.startsWith(HELD_TICK) && form[name] === 'yes'
      ? [name.slice(HELD_TICK.length)]
      : [],
  );
  return {
    kind: 'billsPaid',
    ...(share && share !== '100' ? { share } : {}),
    ...(amount ? { amount } : {}),
    ...(held.length ? { held } : {}),
    ...(target.billsPaid.goesOut && form.atOut === 'yes'
      ? { atOut: true as const }
      : {}),
    // Without a text for the reason the change itself says what is missing.
    ...(through
      ? {
          letThrough: {
            action: through.label,
            reason:
              typeof form.reason === 'string' && form.reason
                ? form.reason
                : 'none',
          },
        }
      : {}),
  };
}
