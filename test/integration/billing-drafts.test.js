"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-1 s3b: a review's charges become draft lines against the
 * service's coverage (the design note's worked numbers). Pure: an in-memory
 * coverage stands in for the provider's tables, and each step does what one
 * Generate does in its transaction.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const running_total_js_1 = require("../../packages/domain/src/billing/running-total.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const start = '2027-06-10T06:00:00.000Z';
const day = (n) => new Date(Date.parse(start) + 86_400_000 * n).toISOString();
const old = '2020-01-01T00:00:00.000Z';
function plan(options = {}) {
    return {
        schemaVersion: 'v6',
        id: 'rent',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'fixedDays', days: 7 },
        ...(options.window && { pricingWindow: options.window }),
        slots: [{ id: 'd', kind: 'money', currency: 'CAD', scale: 2 }],
        components: [
            {
                kind: 'time',
                id: 'time',
                base: 'serviceInterval',
                stage: 'beforeMinimum',
                taxClassification: 'standard',
                rates: { day: 'd' },
                timing: { when: options.timing ?? 'advance' },
            },
        ],
        bindings: {
            quoteQueryId: 'q',
            evidenceQueryId: 's',
            agreedInterval: {
                customerFieldId: 'c',
                currencyFieldId: 'cur',
                startFieldId: 'a',
                endFieldId: 'b',
                zone: 'America/Edmonton',
            },
            arrearsSource: { kind: 'agreedInterval' },
            publishOperationId: 'p',
            overrideOperationId: 'o',
            assignmentOperationId: 'x',
            termsQueryId: 't',
            termsFieldId: 'tf',
        },
    };
}
function table(p, version, value, from = old, at = old, customerId) {
    return {
        schemaVersion: 'northstar.billing-rate-table/v1',
        publishedAt: at,
        version,
        planDigest: (0, terms_js_1.compileRatePlan)(p).digest,
        currency: 'CAD',
        effectiveFrom: from,
        selector: customerId ? { kind: 'customer', customerId } : { kind: 'base' },
        values: { d: value },
    };
}
/** One service: its source, its stored coverage and its documents. */
class Service {
    p;
    tables;
    coverage = billing_charge_set_js_1.EMPTY_BILLING_COVERAGE;
    revision = 1;
    end = null;
    issued = new Set();
    customer = 'account';
    quantity = '1';
    /** The service-use counter: moves on a return or a corrected pickup
     * without moving the record's revision. */
    cursor = 1;
    documents = [];
    counterparty = new Map();
    supplements = [];
    #sets = 0;
    #lines = 0;
    constructor(p, tables) {
        this.p = p;
        this.tables = tables;
    }
    get fence() {
        return {
            recordId: 'agreement',
            revision: this.revision,
            cursor: String(this.cursor),
        };
    }
    review(asOf) {
        const state = (0, billing_charge_set_js_1.coverageEvidence)(this.coverage, this.fence, start, this.customer);
        const end = this.end === null ? null : day(this.end);
        const evidence = {
            schemaVersion: 'northstar.billing-quote-evidence/v1',
            release: 'r',
            sourceQueryId: 's',
            sourceRevision: String(this.revision),
            cursor: String(this.revision),
            serviceId: 'agreement',
            companyId: 'co',
            tenantId: 't',
            environmentId: 'e',
            customerId: this.customer,
            serviceUnit: 'each',
            currency: 'CAD',
            anchor: start,
            zone: 'America/Edmonton',
            asOf: day(asOf),
            periodStart: state.periodStart,
            serviceEnd: end,
            basis: 'agreed',
            bands: [
                {
                    id: 'band',
                    quantity: this.quantity,
                    intervals: [{ id: 'leg', revision: '1', start, end }],
                },
            ],
            usage: [],
            pauses: [],
            assignments: [],
            tables: this.tables,
            allocations: state.allocations,
            ...(state.termPins.length && { termPins: state.termPins }),
        };
        const review = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(this.p).plan, evidence, undefined, { checkpoint: true });
        return { review, evidence, checkpoint: state.periodStart };
    }
    /** One Generate: returns the drafted [from, to, cents] or a status. */
    generate(asOf) {
        const { review, evidence, checkpoint } = this.review(asOf);
        if (review.status !== 'due')
            return review.status;
        // A re-reviewed cycle is already checkpointed: only a cycle that closes
        // after the checkpoint is a new closed cycle.
        const closed = review.cycle !== null &&
            Date.parse(review.cycle.end) > Date.parse(checkpoint);
        const set = (0, billing_charge_set_js_1.chargeSetOf)(review.quote.lines, closed, this.coverage, this.fence, {
            start,
            owed: (0, running_total_js_1.owedThrough)((0, terms_js_1.compileRatePlan)(this.p).plan, evidence),
        });
        if (set.status === 'refused')
            return set.reason;
        if (set.status !== 'draft')
            return set.status;
        this.supplements = set.supplements;
        // Only an open draft of the same counterparty, currency and company is
        // reused (design read fix 4).
        const open = (0, billing_charge_set_js_1.reusableDraft)(this.documents
            .filter((d) => !this.issued.has(d) &&
            this.coverage.lines.some((l) => l.documentId === d && !l.released))
            .map((d) => ({
            documentId: d,
            counterpartyId: this.counterparty.get(d),
            currency: 'CAD',
            companyId: 'co',
        })), { counterpartyId: this.customer, currency: 'CAD', companyId: 'co' });
        const document = open ?? `D${String(this.documents.length + 1)}`;
        if (!open) {
            this.documents.push(document);
            this.counterparty.set(document, this.customer);
        }
        const chargeSetId = `CS${String(++this.#sets)}`;
        this.coverage = {
            revision: this.coverage.revision + 1,
            termPins: review.quote.terms,
            pinsCustomerId: this.customer,
            chargeSets: [
                ...this.coverage.chargeSets,
                { chargeSetId, cycleEnd: closed ? review.cycle.end : null },
            ],
            lines: [
                ...this.coverage.lines.map((l) => set.withdraw.includes(l.lineId) ? { ...l, released: true } : l),
                ...set.lines.map((l) => ({
                    lineId: `L${String(++this.#lines)}`,
                    documentId: document,
                    chargeSetId,
                    componentId: l.componentId,
                    occurrence: l.occurrence,
                    periodStart: l.periodStart,
                    periodEnd: l.periodEnd,
                    covers: l.covers,
                    cents: l.cents,
                    issued: false,
                    released: false,
                    fence: this.fence,
                })),
            ],
        };
        return set.lines.map((l) => [
            document,
            (Date.parse(l.periodStart) - Date.parse(start)) / 86_400_000,
            (Date.parse(l.periodEnd) - Date.parse(start)) / 86_400_000,
            l.cents,
        ]);
    }
    issue(document) {
        // The issue fence: a live line whose source moved refuses.
        const lines = this.coverage.lines.filter((l) => l.documentId === document && !l.released);
        if (lines.some((l) => !(0, billing_charge_set_js_1.sameFence)(l.fence, this.fence)))
            return 'openItem.lineSourceChanged';
        this.issued.add(document);
        this.coverage = {
            ...this.coverage,
            lines: this.coverage.lines.map((l) => l.documentId === document ? { ...l, issued: true } : l),
        };
        return lines.reduce((sum, l) => sum + BigInt(l.cents), 0n).toString();
    }
    /** Void: every supplied row of the document is released. */
    void(document) {
        this.coverage = {
            ...this.coverage,
            lines: this.coverage.lines.map((l) => l.documentId === document ? { ...l, released: true } : l),
        };
    }
}
(0, node_test_1.default)('s3b: a weekly rental in advance, day 0 to a day-8 return (design note 7)', () => {
    const p = plan();
    const s = new Service(p, [table(p, 't1', '30')]);
    // Day 0: the first week, 210.00, on a new draft.
    strict_1.default.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
    // A re-run adds nothing: the coverage already holds the week.
    strict_1.default.equal(s.generate(0), 'nothingDue');
    strict_1.default.equal(s.generate(0), 'nothingDue');
    strict_1.default.equal(s.issue('D1'), '21000');
    // Day 7: the second week opens: +210.00 for [7, 14) on a new draft.
    strict_1.default.deepEqual(s.generate(7), [['D2', 7, 14, '21000']]);
    strict_1.default.equal(s.generate(7), 'nothingDue');
    // Day 8: returned, the end set to day 8 (revision 2): the draft is fenced.
    s.revision = 2;
    s.end = 8;
    strict_1.default.equal(s.issue('D2'), 'openItem.lineSourceChanged');
    // The refresh withdraws the stale 210.00 and drafts the 30.00 [7, 8).
    strict_1.default.deepEqual(s.generate(8), [['D2', 7, 8, '3000']]);
    strict_1.default.equal(s.issue('D2'), '3000');
    // Day 9: the final cycle [7, 8) closes with nothing left: a zero charge
    // set moves the checkpoint, and then nothing is due.
    strict_1.default.deepEqual(s.generate(9), []);
    strict_1.default.equal(s.generate(10), 'nothingDue');
    // 240.00 = 8 x 30.00 billed once each.
    const live = s.coverage.lines.filter((l) => !l.released);
    strict_1.default.equal(live.reduce((sum, l) => sum + BigInt(l.cents), 0n), 24000n);
});
(0, node_test_1.default)('s3b: carried pins keep an already billed week at its rate (s3a-ii-c review note 1)', () => {
    const p = plan({ window: 'day' });
    const s = new Service(p, [table(p, 't1', '30')]);
    strict_1.default.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
    // CAD 40 from day 5, published on day 3, after week one was billed.
    s.tables = [...s.tables, table(p, 't2', '40', day(5), day(3))];
    // Week two at 40.00 a day; week one keeps 30.00: +280.00, not +300.00.
    strict_1.default.deepEqual(s.generate(7), [['D1', 7, 14, '28000']]);
    // Without the pins the same review re-prices week one (510.00 cumulative).
    const fresh = new Service(p, s.tables);
    strict_1.default.deepEqual(fresh.generate(7), [['D1', 0, 14, '51000']]);
});
(0, node_test_1.default)('s3b: arrears progresses past the first cycle through the checkpoint', () => {
    const p = plan({ timing: 'arrears' });
    const s = new Service(p, [table(p, 't1', '30')]);
    s.end = 8;
    strict_1.default.equal(s.generate(3), 'notDue');
    strict_1.default.deepEqual(s.generate(7), [['D1', 0, 7, '21000']]);
    // The next review starts at the checkpoint: the final cycle [7, 8).
    strict_1.default.deepEqual(s.generate(8), [['D1', 7, 8, '3000']]);
    // Past the last cycle, it is reviewed again (design read fix 1): nothing.
    strict_1.default.equal(s.generate(9), 'nothingDue');
});
(0, node_test_1.default)('s3b: a negative difference refuses, never a negative line', () => {
    const p = plan();
    const s = new Service(p, [table(p, 't1', '30')]);
    s.end = 10;
    strict_1.default.deepEqual(s.generate(7), [['D1', 0, 10, '30000']]);
    strict_1.default.equal(s.issue('D1'), '30000');
    // Corrected to a nine-day hire after issue: 270.00 against 300.00 issued.
    s.revision = 2;
    s.end = 9;
    strict_1.default.equal(s.generate(8), 'billing.negativeDifference');
    // Shortened behind the checkpoint: the last cycle under the new end is
    // reviewed, and the 210.00 too much stays a visible refusal.
    s.end = 3;
    strict_1.default.equal(s.generate(8), 'billing.negativeDifference');
});
/** Issue each weekly cycle through the return, at CAD 30 per day. */
function issuedArrears(end = 21) {
    const p = plan({ timing: 'arrears' });
    const s = new Service(p, [table(p, 't1', '30')]);
    s.end = end;
    for (let from = 0; from < end; from += 7) {
        const to = Math.min(from + 7, end);
        const document = `D${String(from / 7 + 1)}`;
        const cents = String((to - from) * 3000);
        strict_1.default.deepEqual(s.generate(to), [[document, from, to, cents]]);
        strict_1.default.equal(s.issue(document), cents);
    }
    return s;
}
(0, node_test_1.default)('s3b: a lengthened return after issue drafts the difference', () => {
    const s = issuedArrears(17);
    s.revision++;
    s.end = 21;
    // CAD 630 owed less 510 issued. Only the four uncovered days are drafted.
    strict_1.default.deepEqual(s.generate(21), [['D4', 17, 21, '12000']]);
    strict_1.default.equal(s.generate(21), 'nothingDue');
});
(0, node_test_1.default)('s3b: a return lengthened within the same week drafts one more day', () => {
    const s = issuedArrears(8);
    s.revision++;
    s.end = 9;
    strict_1.default.deepEqual(s.generate(9), [['D3', 8, 9, '3000']]);
    strict_1.default.equal(s.generate(9), 'nothingDue');
});
(0, node_test_1.default)('s3b: removing an issued return bills the remaining days when the week closes', () => {
    const s = issuedArrears(8);
    s.revision++;
    s.end = null;
    strict_1.default.equal(s.generate(8), 'notDue');
    strict_1.default.equal(s.generate(10), 'notDue');
    strict_1.default.deepEqual(s.generate(15), [['D3', 8, 14, '18000']]);
    strict_1.default.equal(s.issue('D3'), '18000');
    strict_1.default.deepEqual(s.generate(21), [['D4', 14, 21, '21000']]);
});
(0, node_test_1.default)('s3b fix 1 and finding 8: a voided week after the last cycle is billed again, under its own period', () => {
    const s = issuedArrears();
    s.void('D2');
    // 210.00 again, labelled [7, 14) (not the next line's), not a supplement.
    strict_1.default.deepEqual(s.generate(23), [['D4', 7, 14, '21000']], 'a voided week after the last cycle must be billed again, under its own period (lost period)');
    strict_1.default.deepEqual(s.supplements, []);
    strict_1.default.equal(s.generate(23), 'nothingDue');
});
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a voided FIRST week is billed again under its own period, never as a later week', () => {
    const s = issuedArrears();
    s.void('D1');
    strict_1.default.deepEqual(s.generate(23), [['D4', 0, 7, '21000']], 'a voided first week must be billed again under its own days');
    strict_1.default.deepEqual(s.supplements, []);
    strict_1.default.equal(s.generate(23), 'nothingDue');
});
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a week at no price is not among the days a later line is for', () => {
    const p = plan({ window: 'day', timing: 'arrears' });
    const s = new Service(p, [
        table(p, 'free', '0'),
        table(p, 'paid', '30', day(7)),
    ]);
    s.end = 21;
    strict_1.default.deepEqual(s.generate(7), []);
    strict_1.default.deepEqual(s.generate(14), [['D2', 7, 14, '21000']]);
    strict_1.default.deepEqual(s.coverage.lines[0].covers, [[day(7), day(14)]]);
});
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a line that also corrects billed weeks covers them, and one that does not covers only its own', () => {
    const s = issuedArrears(14);
    strict_1.default.deepEqual(s.coverage.lines.map((l) => l.covers), [[[day(0), day(7)]], [[day(7), day(14)]]]);
    // Two of them from the start, noticed a week later: the new week and the
    // second unit of the two weeks before are one amount.
    s.revision = 2;
    s.end = 21;
    s.quantity = '2';
    strict_1.default.deepEqual(s.generate(21), [['D3', 14, 21, '84000']]);
    strict_1.default.deepEqual(s.coverage.lines.at(-1).covers, [[day(0), day(21)]], 'a correction must cover the days it corrects, whatever dates it prints');
});
(0, node_test_1.default)('s3b fix 1: a return corrected after the last cycle is reviewed, the excess refused', () => {
    const s = issuedArrears();
    // Corrected to day 17: owed 510.00, billed 630.00: a visible refusal.
    s.revision = 2;
    s.end = 17;
    strict_1.default.equal(s.generate(23), 'billing.negativeDifference', 'an issued charge must keep counting after its source moves (double billing)');
});
(0, node_test_1.default)('s3b fix 1 and 7: a quantity change after the last cycle drafts a supplement', () => {
    const s = issuedArrears();
    s.revision = 2;
    s.quantity = '2';
    const drafted = s.generate(23);
    strict_1.default.ok(Array.isArray(drafted));
    strict_1.default.deepEqual(drafted.map((l) => l[3]), ['63000']);
    // It adds no period: it corrects the issued ones, linked to them.
    strict_1.default.deepEqual(s.supplements, ['D1', 'D2', 'D3']);
    strict_1.default.equal(s.generate(23), 'nothingDue');
});
(0, node_test_1.default)('s3b fix 2: a service-use change fences the draft without a record revision', () => {
    const p = plan();
    const s = new Service(p, [table(p, 't1', '30')]);
    strict_1.default.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
    // The pickup is corrected in Booking: the record's revision is unchanged.
    s.cursor = 2;
    strict_1.default.equal(s.issue('D1'), 'openItem.lineSourceChanged', 'a draft must not issue after its service use moved (fence bypass)');
});
(0, node_test_1.default)('s3b fix 3: another customer starts with no pins, or refuses while an issued line is live', () => {
    const p = plan();
    const tables = [table(p, 't1', '30'), table(p, 'b1', '24', old, old, 'b')];
    const s = new Service(p, tables);
    strict_1.default.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
    // The link is corrected to B before issue: B's override, 168.00.
    s.revision = 2;
    s.customer = 'b';
    const drafted = s.generate(1);
    strict_1.default.ok(Array.isArray(drafted));
    strict_1.default.deepEqual(drafted.map((l) => l[3]), ['16800'], 'another customer must never be priced at the pins chosen for the first (wrong price)');
    strict_1.default.deepEqual(drafted.map((l) => l[0]), ['D2'], "another customer's charges must never join the first customer's draft (wrong customer)");
    strict_1.default.equal(s.issue('D2'), '16800');
    // Back to A while B's week is issued: refused by name (void first).
    s.revision = 3;
    s.customer = 'account';
    strict_1.default.throws(() => s.generate(2), { code: 'billing.customerChanged' });
});
(0, node_test_1.default)('s3b: a return before the first week ends re-drafts the days used (the PostgreSQL scenario)', () => {
    const p = plan();
    const s = new Service(p, [table(p, 't1', '30')]);
    strict_1.default.deepEqual(s.generate(3), [['D1', 0, 7, '21000']]);
    strict_1.default.equal(s.generate(3), 'nothingDue');
    s.revision = 2;
    s.end = 2;
    strict_1.default.equal(s.issue('D1'), 'openItem.lineSourceChanged');
    strict_1.default.deepEqual(s.generate(3), [['D1', 0, 2, '6000']]);
    strict_1.default.equal(s.issue('D1'), '6000');
    strict_1.default.equal(s.generate(3), 'nothingDue');
    s.void('D1');
    strict_1.default.deepEqual(s.generate(3), [['D2', 0, 2, '6000']]);
    strict_1.default.equal(s.generate(3), 'nothingDue');
});
(0, node_test_1.default)('BATCH-251L B1: a plan version without a billed component cannot account for its live lines, though its own review finds nothing due', () => {
    const p = plan({ timing: 'arrears' });
    const s = new Service(p, [table(p, 't1', '30')]);
    strict_1.default.deepEqual(s.generate(8), [['D1', 0, 7, '21000']]);
    const missing = (ids) => (0, billing_charge_set_js_1.unaccountedLines)((0, billing_charge_set_js_1.liveCoverage)(s.coverage, s.fence).live, {
        components: ids.map((id) => ({ id })),
    }).map((l) => l.componentId);
    // The same ID bound again for a fee: the billed week is not its own, drafted
    // or issued, whatever schedule or timing the fee has.
    strict_1.default.deepEqual(missing(['cleaning']), ['time']);
    s.issue('D1');
    strict_1.default.deepEqual(missing(['cleaning']), ['time']);
    // A newer version that keeps the component, alone or with more, has none.
    strict_1.default.deepEqual(missing(['time']), []);
    strict_1.default.deepEqual(missing(['cleaning', 'time']), []);
    // Voided, nothing is left to account for.
    s.void('D1');
    strict_1.default.deepEqual(missing(['cleaning']), []);
    // A stale draft line is withdrawn by the next Generate, never refused: it
    // could be neither issued nor voided.
    strict_1.default.deepEqual(s.generate(8), [['D2', 0, 7, '21000']]);
    s.revision = 2;
    strict_1.default.deepEqual(missing(['cleaning']), []);
});
(0, node_test_1.default)('BATCH-251L B1: a newer version of a weekly plan never bills an issued week again: its new prices disagree with the pinned ones, aloud', () => {
    const p = plan({ timing: 'arrears' });
    const s = new Service(p, [table(p, 't1', '30')]);
    strict_1.default.deepEqual(s.generate(8), [['D1', 0, 7, '21000']]);
    s.issue('D1');
    const newer = { ...p, version: '2' };
    const after = new Service(newer, [table(newer, 't1', '30')]);
    after.coverage = s.coverage;
    strict_1.default.throws(() => after.generate(8), /Pinned billing terms disagree/u);
});
