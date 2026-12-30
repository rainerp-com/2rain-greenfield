"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ratePlanCharges = ratePlanCharges;
exports.ratePlanPriced = ratePlanPriced;
/**
 * BILLING-1 s3a-i (rule 12): a drafted rate-plan structure is scored by what
 * it charges, not by its keys. The request's prices are published into the
 * drafted plan's own slots by role (a time rate by its period, a fixed fee as
 * its amount); any other slot (a cap or a minimum the model added) gets a
 * value that never binds. Then the released calculator quotes each case.
 */
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const start = '2025-01-28T16:00:00.000Z';
const roll = (days) => new Date(Date.parse(start) + days * 86_400_000).toISOString();
/** The cents each quote charges, or the first reason the plan cannot be
 * priced as requested. */
function ratePlanCharges(input, prices) {
    let compiled;
    try {
        compiled = (0, terms_js_1.compileRatePlan)(input);
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    const { plan, digest } = compiled;
    const values = {};
    for (const slot of plan.slots)
        values[slot.id] = slot.kind === 'money' ? '1000000' : '0';
    for (const c of plan.components) {
        if (c.kind === 'time')
            for (const [period, slot] of Object.entries(c.rates)) {
                const value = prices.values[period];
                if (value === undefined)
                    return `an unrequested ${period} rate`;
                values[slot] = value;
            }
        else if (c.kind === 'fixed') {
            if (prices.values.amount === undefined)
                return 'an unrequested fee';
            values[c.amount] = prices.values.amount;
        }
    }
    try {
        return prices.quotes.map(({ days, quantity = '1' }) => {
            const quote = (0, quote_js_1.quoteBillingService)(plan, {
                schemaVersion: 'northstar.billing-quote-evidence/v1',
                release: 'eval',
                sourceQueryId: 'eval',
                sourceRevision: '1',
                cursor: '1',
                serviceId: 'service',
                companyId: 'company',
                tenantId: 'tenant',
                environmentId: 'environment',
                customerId: 'customer',
                serviceUnit: plan.serviceUnit,
                currency: plan.currency,
                anchor: start,
                zone: 'America/Edmonton',
                asOf: roll(days),
                periodStart: start,
                serviceEnd: roll(days),
                basis: 'agreed',
                bands: [
                    {
                        id: 'band',
                        quantity,
                        intervals: [{ id: 'leg', revision: '1', start, end: roll(days) }],
                    },
                ],
                pauses: [],
                usage: [],
                assignments: [],
                allocations: [],
                tables: [
                    {
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        publishedAt: '2020-01-01T00:00:00.000Z',
                        version: 'eval',
                        planDigest: digest,
                        currency: plan.currency,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        selector: { kind: 'base' },
                        values,
                    },
                ],
            });
            return String(quote.lines.reduce((sum, l) => sum + BigInt(l.differenceCents), 0n));
        });
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
/** Whether the plan charges exactly the request's cents for every quote. */
function ratePlanPriced(plan, prices) {
    const charges = ratePlanCharges(plan, prices);
    return (Array.isArray(charges) &&
        charges.every((cents, i) => cents === prices.quotes[i].cents));
}
