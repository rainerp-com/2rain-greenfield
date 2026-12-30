/**
 * HOURS-TO-BILL-1: what the Customize form for clocked time submits, as the
 * drafter's own `time` choice, so both reach the one builder. The form itself
 * is `timeBillingForms` in customize-screen.ts.
 */
export function timeBillingSubmission(form) {
    const value = (name) => String(form[name] ?? '').trim();
    const approvedStates = Object.keys(form)
        .filter((name) => /^timeApproved\d+$/u.test(name))
        .map(value)
        .filter(Boolean);
    return {
        mapping: value('timeMapping'),
        rate: value('timeRate'),
        rounding: value('timeRounding'),
        detail: value('timeDetail'),
        describe: value('timeDescribe'),
        ...(approvedStates.length && { approvedStates }),
        ...(value('timeRole') && { roleId: value('timeRole') }),
        ...(value('timeTax') && { taxCode: value('timeTax') }),
    };
}
