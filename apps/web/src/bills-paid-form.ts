/**
 * GOING-OUT-1: the form "Rule on an action: only when it is paid", and what was
 * chosen on it.
 */
import type { BillsPaidRequirement } from '../../../packages/customization/src/bills-paid-draft.js';
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import { escapeHtml } from './html.js';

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
  return {
    kind: 'billsPaid',
    ...(share && share !== '100' ? { share } : {}),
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

export function billsPaidForms(target: GuardMoveTarget): string[] {
  const offer = target.billsPaid;
  if (!offer) return [];
  const option = (value: string, label: string) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const actions = target.moves
    .map((move) => option(move.operationId, `${move.label} (to ${move.to})`))
    .join('');
  const type = escapeHtml(target.label);
  return [
    `<form method="post" data-customize-form="billsPaid"><fieldset class="panel"><legend>Rule on an action: ${type} only when it is paid</legend><p>Before the action, it is looked at what the issued bills of this ${type} still owe (${escapeHtml(offer.bills.join(', '))}). ${offer.held.length ? `Money held for it (${escapeHtml(offer.held.join(', '))}) counts as paid. ` : ''}A bill in draft is not enough. If something is missing, the action is refused and the person reads what. Every action into the same stage is looked at too.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="billsPaid"><label>Action <select name="operationId">${actions}</select></label><label>How much has to be paid, in percent (leave empty for all of it) <input name="share" inputmode="decimal" maxlength="8"></label>${offer.goesOut ? '<label><input type="checkbox" name="atOut" value="yes" checked> Ask again when it is handed over or its stock is taken, so that a payment taken back meanwhile stops it</label>' : ''}<label>Somebody may let one ${type} go unpaid with <select name="letThrough"><option value="">Nobody</option>${actions}</select></label><p class="hint">Add an action of its own for this first, for example “Let go unpaid”${offer.goesOut ? ', with a stage of its own' : ''}. Only the roles you give that action to can press it, and it moves only that one ${type}.</p>${target.texts?.length ? `<label>The reason stands in <select name="reason">${target.texts.map((text) => option(text.fieldId, text.label)).join('')}</select></label>` : `<p class="hint">Letting one go needs a text for the reason. Add an optional text to ${type} first.</p>`}<button>Add rule on an action</button></fieldset></form>`,
  ];
}
