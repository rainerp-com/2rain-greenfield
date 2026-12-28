/**
 * GOING-OUT-1: what was chosen on the form "Rule on an action: only when it is
 * paid" (customize-screen.ts).
 */
import type { BillsPaidRequirement } from '../../../packages/customization/src/bills-paid-draft.js';
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';

/** What was chosen, or null when it is not on offer. */
export function billsPaidSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): BillsPaidRequirement | null {
  if (form.requires !== 'billsPaid' || !target.billsPaid) return null;
  const through = target.moves.find(
    (move) => move.operationId === form.letThrough,
  );
  const share = typeof form.share === 'string' ? form.share.trim() : '';
  const held = target.billsPaid.held.flatMap(({ entityId }, index) =>
    form[`held${String(index)}`] === 'yes' ? [entityId] : [],
  );
  return {
    kind: 'billsPaid',
    ...(share && share !== '100' ? { share } : {}),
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
