"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Hire = void 0;
exports.planOf = planOf;
/**
 * EARLY-OUT-1: a hire billed by its actual time, reviewed as Generate charges
 * reviews it: the use as booking reports it, the coverage earlier bills left
 * behind, and the charge set of the next one. Nothing is stored; the pieces
 * are the shipped functions, in the order the provider calls them.
 */
const node_crypto_1 = require("node:crypto");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const rate_start_js_1 = require("./rate-start.js");
const iso = (at) => new Date(at).toISOString();
const compiled = new Map();
function planOf(rule) {
    const key = JSON.stringify(rule);
    let plan = compiled.get(key);
    if (!plan) {
        const [unit, ...also] = Object.keys(rule.prices);
        const field = (name) => `example:field.${name}`;
        plan = (0, terms_js_1.compileRatePlan)({
            ...(0, index_js_1.pricePlan)({
                name: 'Time rates',
                unit: unit,
                also,
                eachPeriod: rule.eachPeriod ?? false,
                schedule: rule.schedule,
                currency: 'CAD',
            }),
            bindings: {
                quoteQueryId: 'example:query.quote',
                evidenceQueryId: 'example:query.get',
                agreedInterval: {
                    customerFieldId: field('customer'),
                    currencyFieldId: field('currency'),
                    startFieldId: field('start'),
                    endFieldId: field('end'),
                    zone: rate_start_js_1.ZONE,
                },
                arrearsSource: {
                    kind: 'evidenceQuery',
                    queryId: 'example:query.use',
                    protocol: 'northstar.evidence:protocol.service_use_v1',
                    subjectId: 'slot',
                    earlyReturn: { bill: rule.bill ?? 'actualEnd' },
                    ...(rule.early !== 'ask' && { earlyHandOver: rule.early }),
                },
                termsQueryId: 'example:query.get',
                termsFieldId: field('terms'),
                publishOperationId: 'example:operation.publish',
                overrideOperationId: 'example:operation.override',
                assignmentOperationId: 'example:operation.assign',
            },
        });
        compiled.set(key, plan);
    }
    return plan;
}
/** One hire and the bills made for it. */
class Hire {
    rule;
    agreed;
    out;
    back;
    quantity;
    carries;
    coverage = billing_charge_set_js_1.EMPTY_BILLING_COVERAGE;
    published;
    /** What the last press said is billed too much so far (BILL-AT-CAP-1). */
    tooMuch;
    cursor = 1;
    revision = 1;
    /** `from`: the first prices apply from this moment only. */
    constructor(rule, agreed, out, back, quantity = '1', 
    /** False to see what a review without the carried prices would say. */
    carries = true, from = 0) {
        this.rule = rule;
        this.agreed = agreed;
        this.out = out;
        this.back = back;
        this.quantity = quantity;
        this.carries = carries;
        this.published = [{ prices: rule.prices, from, at: 0 }];
    }
    correct(moved) {
        this.cursor++;
        if (moved.out !== undefined)
            this.out = moved.out;
        if (moved.back !== undefined)
            this.back = moved.back;
    }
    /** An ordinary edit of the record: its agreed start. */
    startAt(start) {
        this.revision++;
        this.agreed = { ...this.agreed, start };
    }
    get fence() {
        return {
            recordId: 'hire',
            revision: this.revision,
            cursor: String(this.cursor),
        };
    }
    reviewed(asOf, prior, issuedFrom, billed) {
        const { plan, digest } = planOf(this.rule);
        const back = this.back !== null && this.back <= asOf ? this.back : null;
        const one = Object.keys(this.rule.prices).length === 1;
        const prices = prior ?? billed;
        const evidence = {
            schemaVersion: 'northstar.billing-quote-evidence/v1',
            tenantId: 't',
            environmentId: 'e',
            companyId: 'c',
            serviceId: 'hire',
            sourceQueryId: 'source',
            sourceRevision: '1',
            cursor: String(this.cursor),
            release: 'r',
            customerId: 'customer',
            currency: 'CAD',
            serviceUnit: 'each',
            zone: rate_start_js_1.ZONE,
            anchor: iso(this.agreed.start),
            periodStart: prior?.periodStart ?? iso(this.agreed.start),
            serviceEnd: iso(this.agreed.end),
            asOf: iso(asOf),
            basis: 'agreed',
            bands: [
                {
                    id: 'hire',
                    quantity: '1',
                    intervals: [
                        {
                            id: 'hire',
                            revision: '1',
                            start: iso(this.agreed.start),
                            end: iso(this.agreed.end),
                        },
                    ],
                },
            ],
            pauses: [],
            usage: [],
            tables: this.published
                .filter((p) => p.at <= asOf)
                .map((p, k) => ({
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: `v${String(k)}`,
                planDigest: digest,
                currency: 'CAD',
                effectiveFrom: iso(p.from),
                selector: { kind: 'base' },
                values: Object.fromEntries(Object.entries(p.prices).map(([unit, price]) => [
                    one ? 'price' : unit,
                    String(price),
                ])),
                publishedAt: iso(p.at),
            })),
            assignments: [],
            allocations: prior?.allocations ?? [],
            ...(prices?.termPins.length && { termPins: prices.termPins }),
            ...(prices?.pricedAt &&
                plan.pricingWindow === 'serviceTerm' && { pricedAt: prices.pricedAt }),
        };
        const side = {
            checkpoint: prior !== undefined,
            billedFrom: this.carries ? prices?.billedFrom : undefined,
        };
        const owner = { entityId: 'hires', recordId: 'hire', companyId: 'c' };
        const result = (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, {
            snapshot: {
                schemaVersion: 'northstar.service-use/v1',
                owner,
                asOf: iso(asOf),
                cursor: String(this.cursor),
                complete: true,
                engagements: [
                    {
                        id: 'booking',
                        subjectId: 'slot',
                        mode: 'actual',
                        unit: 'each',
                        agreedEnd: iso(this.agreed.end),
                        legs: [
                            {
                                id: 'leg',
                                revision: '1',
                                start: iso(this.out),
                                end: back === null ? null : iso(back),
                                quantity: this.quantity,
                                unit: 'each',
                            },
                        ],
                        pauses: [],
                    },
                ],
            },
            subjectId: 'slot',
            owner,
            earlyReturn: { bill: this.rule.bill ?? 'actualEnd' },
            ...(this.rule.early !== 'ask' && { earlyHandOver: this.rule.early }),
            ...(issuedFrom !== undefined && { issuedFrom }),
        }, side);
        return { result, evidence, owed: side?.owed };
    }
    /** What a review with no bill before it says. */
    review(asOf) {
        return this.reviewed(asOf);
    }
    /** The review that knows of no bill; a start before its prices apply is
     * reviewed with the prices of what is billed, as the provider does. */
    first(asOf, issuedFrom) {
        try {
            return this.reviewed(asOf, undefined, issuedFrom);
        }
        catch (error) {
            const billed = (0, billing_charge_set_js_1.pricesOfBilled)(this.coverage, 'customer');
            if (error.message !== 'Missing effective rate table' ||
                !billed)
                throw error;
            return this.reviewed(asOf, undefined, issuedFrom, billed);
        }
    }
    /** One press: null when nothing is due, else its lines, and what is kept. */
    press(asOf, issue = true) {
        const { plan } = planOf(this.rule);
        const issued = this.coverage.lines.filter((l) => l.issued && !l.released);
        const issuedFrom = issued.length
            ? iso(Math.min(...issued.map((l) => Date.parse(l.periodStart))))
            : undefined;
        const first = this.first(asOf, issuedFrom);
        const prior = (0, billing_charge_set_js_1.coverageEvidence)(this.coverage, this.fence, first.evidence.anchor, 'customer');
        const { result, evidence, owed } = this.reviewed(asOf, prior, issuedFrom);
        // Too much is billed so far: it is said, and nothing is refused.
        this.tooMuch = 'overBilled' in result ? result.overBilled : undefined;
        if (result.status !== 'due')
            return null;
        const closed = !this.tooMuch &&
            !!result.cycle &&
            Date.parse(result.cycle.end) > Date.parse(prior.periodStart);
        const set = (0, billing_charge_set_js_1.chargeSetOf)(result.quote.lines, closed, this.coverage, this.fence, { start: evidence.anchor, owed: owed ?? (() => null) }, this.tooMuch !== undefined);
        if (set.status === 'refused')
            throw new Error(set.reason);
        if (set.status === 'nothingDue')
            return null;
        const chargeSetId = (0, node_crypto_1.randomUUID)();
        const withdrawn = new Set(set.withdraw);
        const pins = new Map(this.coverage.termPins.map((p) => [p.opening, p]));
        for (const pin of result.quote.terms)
            pins.set(pin.opening, pin);
        this.coverage = {
            revision: this.coverage.revision + 1,
            termPins: [...pins.values()].sort((a, b) => a.opening < b.opening ? -1 : 1),
            pinsCustomerId: 'customer',
            chargeSets: [
                ...this.coverage.chargeSets,
                { chargeSetId, cycleEnd: closed ? result.cycle.end : null },
            ],
            lines: [
                ...this.coverage.lines.map((l) => withdrawn.has(l.lineId) ? { ...l, released: true } : l),
                ...set.lines.map((line) => ({
                    lineId: (0, node_crypto_1.randomUUID)(),
                    documentId: chargeSetId,
                    chargeSetId,
                    componentId: line.componentId,
                    occurrence: line.occurrence,
                    periodStart: line.periodStart,
                    periodEnd: line.periodEnd,
                    covers: line.covers,
                    cents: line.cents,
                    issued: issue,
                    released: false,
                    fence: {
                        ...this.fence,
                        ...(result.quote.pricedAt && {
                            pricedAt: result.quote.pricedAt,
                            ...((0, billing_js_1.hasBillingPriceReached)(plan) && { reached: true }),
                        }),
                        ...(this.rule.early === 'handOver'
                            ? { startedAt: evidence.anchor }
                            : (0, billing_charge_set_js_1.agreedStartToKeep)(this.coverage.lines, set.lines, evidence.anchor)),
                    },
                })),
            ],
        };
        return { lines: set.lines, evidence, quote: result.quote };
    }
    /** Every bill due by a moment; the lines of all of them. */
    pressAll(asOf) {
        const lines = [];
        for (let k = 0;; k++) {
            if (k > 80)
                throw new Error('the bills do not come to an end');
            const before = this.coverage;
            const bill = this.press(asOf);
            if (!bill)
                return lines;
            lines.push(...bill.lines);
            // A closed period that owes nothing is kept once and never again.
            if (!bill.lines.length &&
                before.chargeSets.at(-1)?.cycleEnd ===
                    this.coverage.chargeSets.at(-1)?.cycleEnd)
                return lines;
        }
    }
    /** Voids every invoice, or one of them. */
    void(documentId) {
        this.coverage = {
            ...this.coverage,
            lines: this.coverage.lines.map((l) => !documentId || l.documentId === documentId
                ? { ...l, released: true }
                : l),
        };
    }
    get live() {
        return this.coverage.lines.filter((l) => !l.released);
    }
    get billed() {
        return this.live.reduce((sum, l) => sum + Number(l.cents), 0);
    }
}
exports.Hire = Hire;
