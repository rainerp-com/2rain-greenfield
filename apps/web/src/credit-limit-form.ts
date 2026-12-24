/**
 * CREDIT-LIMIT-2: the form "stop when the customer's credit limit is reached",
 * one for each customer link of a record type, and what was chosen on it.
 */
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import type { CreditLimitRequirement } from '../../../packages/customization/src/credit-limit-draft.js';
import { escapeHtml } from './html.js';

/** What was chosen, or null when it is not on offer. */
export function creditLimitSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): CreditLimitRequirement | null {
  const offer = target.creditLimit;
  if (form.requires !== 'creditLimit' || !offer) return null;
  const customer = offer.customers.find(
    (one) => one.relationId === form.customer,
  );
  const amount = offer.amounts[Number(form.amount)];
  const agreed = offer.stages.filter(
    (_stage, index) => form[`agreed${String(index)}`] !== undefined,
  );
  const through = target.moves.find(
    (move) => move.operationId === form.letThrough,
  );
  if (!customer || !amount || !agreed.length) return null;
  return {
    kind: 'creditLimit',
    customer: customer.relationId,
    limit: String(form.limit),
    amount: {
      field: amount.fieldId,
      ...(amount.relationId ? { lines: amount.relationId } : {}),
    },
    agreed,
    // Without a text for the reason the change itself says what is missing.
    ...(through
      ? {
          letThrough: {
            action: through.label,
            reason: String(form.reason ?? '') || 'none',
          },
        }
      : {}),
  };
}

const option = (value: string, label: string) =>
  `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

export function creditLimitForms(target: GuardMoveTarget): string[] {
  const offer = target.creditLimit;
  if (!offer) return [];
  const actions = target.moves.map((move) =>
    option(move.operationId, `${move.label} (to ${move.to})`),
  );
  const type = escapeHtml(target.label);
  return offer.customers.map(
    (customer) =>
      `<form method="post" data-customize-form="creditLimit"><fieldset class="panel"><legend>Rule on an action: ${type} stops at the credit limit of ${escapeHtml(customer.label)}</legend><p>Before the action, three figures are added up: what the customer has open on invoices less payments and credits, what is agreed and not billed, and this ${type}. If that is more than the limit, the action is refused and the person reads the figures. No limit filled in is no limit; 0.00 is nothing on credit.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="guardMove"><input type="hidden" name="entityId" value="${escapeHtml(target.entityId)}"><input type="hidden" name="requires" value="creditLimit"><input type="hidden" name="customer" value="${escapeHtml(customer.relationId)}"><label>Action <select name="operationId">${actions.join('')}</select></label><label>The limit on the customer <select name="limit">${customer.limits.map((limit) => option(limit.fieldId, limit.label)).join('')}</select></label><label>What a ${type} is worth <select name="amount">${offer.amounts.map((amount, index) => option(String(index), amount.linesLabel ? `${amount.label}, added up over its ${amount.linesLabel}` : amount.label)).join('')}</select></label><fieldset><legend>A ${type} counts as agreed work while it is</legend><p class="hint">Tick the stage the action leads to and those after it, until the work is finished or cancelled. The first stage cannot be one. Every action that leads into these stages from outside is stopped too.</p>${offer.stages.map((stage, index) => `<label><input type="checkbox" name="agreed${String(index)}"> ${escapeHtml(stage)}</label>`).join(' ')}</fieldset><label>Somebody may let one ${type} through with <select name="letThrough"><option value="">Nobody</option>${actions.join('')}</select></label><p class="hint">Add an action of its own for this first, for example “Confirm over the limit”. Only the roles you give that action to can press it, and it moves only that one ${type}.</p>${target.texts?.length ? `<label>The reason stands in <select name="reason">${target.texts.map((text) => option(text.fieldId, text.label)).join('')}</select></label>` : `<p class="hint">Letting one through needs a text for the reason. Add an optional text to ${type} first.</p>`}<button>Add rule on an action</button></fieldset></form>`,
  );
}
