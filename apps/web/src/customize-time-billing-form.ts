import {
  TIME_DETAIL_WORDS,
  TIME_ROUNDING_WORDS,
  type TimeBillingChoice,
  type TimeBillingDraftInput,
  type TimeBillingTarget,
} from '../../../packages/customization/src/time-billing-draft.js';
import { escapeHtml } from './html.js';

/**
 * HOURS-TO-BILL-1: the Customize form for a button that bills clocked time.
 * It offers exactly what the AI drafter may draft, and its submission is the
 * drafter's `time` choice, so both reach the one builder.
 */
const options = (choices: readonly TimeBillingChoice[]) =>
  choices
    .map(
      (c) =>
        `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`,
    )
    .join('');
const words = (of: Readonly<Record<string, string>>) =>
  options(Object.entries(of).map(([id, label]) => ({ id, label })));

export function timeBillingForms(
  targets: readonly TimeBillingTarget[],
): string {
  return targets
    .map(
      (t) =>
        `<form method="post"><fieldset class="panel"><legend>Bill clocked time: ${escapeHtml(t.description)}</legend><p>Add a button to the record. After a person confirms, it drafts the time clocked on the record that is not billed yet onto the customer’s invoice, at a selling rate per hour. Each time entry is billed once; voiding the invoice frees it. The selling rate is a number you keep on a record. It is never the pay rate, and a pay rate is never shown on the invoice.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="timeMapping" value="${escapeHtml(t.mapping)}"><label>Selling rate per hour <select name="timeRate" required><option value="">Choose a rate</option>${options(t.rates)}</select></label><label>Rounding <select name="timeRounding">${words(TIME_ROUNDING_WORDS)}</select></label><label>What the customer sees <select name="timeDetail">${words(TIME_DETAIL_WORDS)}</select></label><label>Written in the invoice line’s <select name="timeDescribe">${options(t.describe)}</select></label>${
          t.states.length
            ? `<p>Bill only approved time: the record must be in one of these, and the time must have ended before it got there. Tick none to bill all finished time.</p>${t.states
                .map(
                  (s, i) =>
                    `<label><input type="checkbox" name="timeApproved${String(i)}" value="${escapeHtml(s.id)}"> ${escapeHtml(s.label)}</label>`,
                )
                .join(' ')}`
            : ''
        }${t.roles ? `<label>Posts to <select name="timeRole" required><option value="">Choose an account role</option>${options(t.roles)}</select></label>` : ''}${t.taxed ? '<label>Tax code <input required name="timeTax" maxlength="64"></label>' : ''}<label>Button name <input required name="label" maxlength="60" placeholder="Bill time"></label><button type="submit">Preview change</button></fieldset></form>`,
    )
    .join('');
}

export function timeBillingSubmission(
  form: Readonly<Record<string, string | undefined>>,
): TimeBillingDraftInput {
  const value = (name: string) => String(form[name] ?? '').trim();
  const approvedStates = Object.keys(form)
    .filter((name) => /^timeApproved\d+$/u.test(name))
    .map(value)
    .filter(Boolean);
  return {
    mapping: value('timeMapping'),
    rate: value('timeRate'),
    rounding: value('timeRounding') as TimeBillingDraftInput['rounding'],
    detail: value('timeDetail') as TimeBillingDraftInput['detail'],
    describe: value('timeDescribe'),
    ...(approvedStates.length && { approvedStates }),
    ...(value('timeRole') && { roleId: value('timeRole') }),
    ...(value('timeTax') && { taxCode: value('timeTax') }),
  };
}
