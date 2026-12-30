export function normalizeBillingPlan(plan) {
    return {
        ...plan,
        pricingWindow: plan.pricingWindow ?? 'month',
        components: plan.components.map((component) => {
            switch (component.kind) {
                case 'time':
                    return {
                        ...component,
                        partialTime: component.partialTime ?? 'wholeStarted',
                        minimumScope: component.minimumScope ?? 'perEnrollment',
                    };
                case 'meter':
                    return {
                        ...component,
                        allowanceProration: component.allowanceProration ?? 'activeCoverage',
                    };
                case 'percentage':
                    return component;
                case 'fixed': {
                    const fee = component.occurrence;
                    return {
                        ...component,
                        occurrence: fee.kind === 'oneOff'
                            ? fee
                            : {
                                ...fee,
                                fixedFeeDuringPause: fee.fixedFeeDuringPause ?? 'suspend',
                                feeProration: fee.feeProration ?? 'activeCoverage',
                            },
                    };
                }
            }
        }),
    };
}
/** RHYTHM-CUSTOMER-1: the plan as it is declared, whatever answer of a record or
 * a customer was put on it (`withRhythm`). */
export function declaredPlan(plan) {
    const { company, ...rhythm } = plan.bindings?.rhythm ?? {};
    if (!plan.bindings || !company)
        return plan;
    return {
        ...plan,
        schedule: company.schedule,
        components: plan.components.map((c) => {
            if (c.kind !== 'time')
                return c;
            const own = { ...c };
            delete own.timing;
            const timing = company.timing[c.id];
            return timing ? { ...own, timing } : own;
        }),
        bindings: { ...plan.bindings, rhythm },
    };
}
/** Pricing and term pins share a table across changes to supplied classifications. */
export function billingPricingPlan(billed) {
    const plan = declaredPlan(billed);
    const { lines, prepared } = plan.bindings?.drafts ?? {};
    if (!plan.bindings?.drafts || (!lines && !prepared))
        return plan;
    const drafts = { ...plan.bindings.drafts };
    delete drafts.lines;
    // REPEAT-BILL-1: who presses changes no price (0291 leaves it out too).
    delete drafts.prepared;
    return { ...plan, bindings: { ...plan.bindings, drafts } };
}
