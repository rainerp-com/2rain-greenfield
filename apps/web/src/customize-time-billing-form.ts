import type { TimeBillingDraftInput } from '../../../packages/customization/src/time-billing-draft.js';

/**
 * HOURS-TO-BILL-1: what the Customize form for clocked time submits, as the
 * drafter's own `time` choice, so both reach the one builder. The form itself
 * is `timeBillingForms` in customize-screen.ts.
 */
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
