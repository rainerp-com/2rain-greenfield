"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EARLY-OUT-1, pure: what a hand-over before the agreed start charges from.
 * One start for the clock, the line and the evidence; the form, the preview,
 * the approver and the assistant; and the rules approved before the choice.
 * The sums over random hires are in early-out-sums.test.ts.
 *
 * Hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const early_start_words_js_1 = require("../../packages/customization/src/early-start-words.js");
const billing_evidence_js_1 = require("../../packages/canonical-model/src/billing-evidence.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const early_out_js_1 = require("../helpers/early-out.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const START = (0, rate_start_js_1.at)('2026-05-04T09:00');
const LONG = { start: START, end: START + 200 * rate_start_js_1.DAY };
const rule = (early, prices = rate_start_js_1.FOUR, more = {}) => ({ prices, schedule: 'days28', early, ...more });
const cents = (lines) => lines.map((line) => Number(line.cents));
const day = (value) => new Date(value).toISOString();
(0, node_test_1.default)('an hour early and still out after 28 days: billed under either choice, refused as before without one', () => {
    const asOf = START + 28 * rate_start_js_1.DAY + rate_start_js_1.HOUR;
    strict_1.default.throws(() => new early_out_js_1.Hire(rule('ask'), LONG, START - rate_start_js_1.HOUR, null).press(asOf), {
        message: 'billing.possessionBeforeStart: The booked unit was handed over on 4 May, 08:00, before this record starts (4 May, 09:00). Change its start to 4 May, 08:00, then generate charges again.',
    });
    for (const [early, from] of [
        ['agreedStart', START],
        ['handOver', START - rate_start_js_1.HOUR],
    ]) {
        const hire = new early_out_js_1.Hire(rule(early), LONG, START - rate_start_js_1.HOUR, null);
        strict_1.default.equal(hire.press(from + 28 * rate_start_js_1.DAY - 1), null, 'billed too soon');
        const bill = hire.press(from + 28 * rate_start_js_1.DAY);
        strict_1.default.deepEqual(cents(bill.lines), [100000]);
        // One start: the clock, the line, its days, the window and the evidence.
        const [line] = bill.lines;
        const opened = new Date(from).toISOString();
        strict_1.default.equal(line.periodStart, opened);
        strict_1.default.equal(line.periodEnd, new Date(from + 28 * rate_start_js_1.DAY).toISOString());
        strict_1.default.deepEqual(line.covers, [[line.periodStart, line.periodEnd]]);
        strict_1.default.equal(bill.quote.timeWindows[0].from.at, opened);
        strict_1.default.equal(bill.evidence.anchor, opened);
        strict_1.default.deepEqual((0, billing_evidence_js_1.earlyHandOver)(bill.evidence), {
            out: new Date(START - rate_start_js_1.HOUR).toISOString(),
            agreed: new Date(START).toISOString(),
            from: early,
        });
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(bill.quote).resultDigest, bill.quote.resultDigest);
    }
});
(0, node_test_1.default)('the hour before the start is charged only when the rule says so', () => {
    const prices = { hour: 25 };
    const back = START + 3 * rate_start_js_1.HOUR;
    const total = (early, quantity) => {
        const hire = new early_out_js_1.Hire(rule(early, prices, { schedule: 'end' }), { start: START, end: START + rate_start_js_1.DAY }, START - rate_start_js_1.HOUR, back, quantity);
        return cents(hire.pressAll(back + rate_start_js_1.HOUR));
    };
    strict_1.default.deepEqual(total('agreedStart'), [7500]);
    strict_1.default.deepEqual(total('handOver'), [10000]);
    strict_1.default.deepEqual(total('agreedStart', '3'), [22500]);
    strict_1.default.deepEqual(total('handOver', '3'), [30000]);
});
(0, node_test_1.default)('back before the agreed start: the hand-over is charged, the agreed start says there is no time to charge', () => {
    const agreed = { start: START, end: START + 5 * rate_start_js_1.DAY };
    const early = (choice, bill = 'actualEnd', asOf = START + 6 * rate_start_js_1.DAY) => {
        const hire = new early_out_js_1.Hire(rule(choice, { hour: 25 }, { schedule: 'end', bill }), agreed, START - 5 * rate_start_js_1.HOUR, START - 2 * rate_start_js_1.HOUR);
        return cents(hire.pressAll(asOf));
    };
    strict_1.default.deepEqual(early('handOver'), [7500]);
    // Due at once, also before the agreed start has come.
    strict_1.default.deepEqual(early('handOver', 'actualEnd', START - rate_start_js_1.HOUR), [7500]);
    strict_1.default.throws(() => early('agreedStart'), {
        message: 'billing.returnedBeforeStart: The booked unit came back on 4 May, 07:00, before the agreed start (4 May, 09:00), and this rule charges from the agreed start, so there is no time to charge. To charge the time it was out, change the start to 4 May, 04:00, then generate charges again.',
    });
    // Billed to the agreed end: that time is owed whichever start it has.
    strict_1.default.deepEqual(early('agreedStart', 'agreedEnd'), [5 * 24 * 2500]);
    strict_1.default.deepEqual(early('handOver', 'agreedEnd'), [(5 * 24 + 5) * 2500]);
});
(0, node_test_1.default)('month by month, each billed month keeps its own price when the start moves', () => {
    const dear = { day: 200 };
    for (const [from, to] of [
        [-rate_start_js_1.HOUR, rate_start_js_1.HOUR],
        [rate_start_js_1.HOUR, -rate_start_js_1.HOUR],
        [-2 * rate_start_js_1.DAY, 0],
    ]) {
        const hire = new early_out_js_1.Hire(rule('handOver', { day: 100 }, { schedule: 'month' }), LONG, START + from, null);
        // The second month has a price of its own, published before it began.
        const second = START - 3 * rate_start_js_1.DAY + 31 * rate_start_js_1.DAY;
        hire.published.push({ prices: dear, from: second, at: START + rate_start_js_1.DAY });
        const now = START + 63 * rate_start_js_1.DAY;
        hire.pressAll(now);
        const kept = cents(hire.live);
        // 31 days of May at 100, 30 days of June at 200.
        strict_1.default.deepEqual(kept, [310000, 600000]);
        hire.published.push({ prices: { day: 900 }, from: 0, at: now });
        hire.correct({ out: START + to });
        let added = [];
        try {
            added = cents(hire.pressAll(now + rate_start_js_1.HOUR));
        }
        catch (error) {
            // Two days are two days of May in June: neither price is right.
            strict_1.default.match(error.message, to - from >= rate_start_js_1.DAY
                ? /^billing\.movedAcrossPrices: /u
                : /^billing\.negativeDifference$/u);
        }
        strict_1.default.ok(added.reduce((a, b) => a + b, 0) <= 20000, `billed months were priced anew: ${JSON.stringify(added)}`);
    }
});
(0, node_test_1.default)('after a correction one press still bills the next period', () => {
    for (const early of ['agreedStart', 'handOver'])
        for (const [from, to] of [
            [-rate_start_js_1.HOUR, rate_start_js_1.HOUR],
            [rate_start_js_1.HOUR, -rate_start_js_1.HOUR],
        ]) {
            const hire = new early_out_js_1.Hire(rule(early, { day: 100 }), LONG, START + from, null);
            hire.press(START + 29 * rate_start_js_1.DAY);
            strict_1.default.deepEqual(cents(hire.live), [280000]);
            hire.correct({ out: START + to });
            const next = hire.press(START + 57 * rate_start_js_1.DAY);
            strict_1.default.equal(hire.billed, 560000, `${early} ${String(from)}`);
            strict_1.default.equal(next.lines.length, 1);
        }
});
(0, node_test_1.default)('voided and billed again: the same time and the same amount', () => {
    for (const early of ['agreedStart', 'handOver']) {
        const hire = new early_out_js_1.Hire(rule(early), LONG, START - rate_start_js_1.HOUR, null);
        const asOf = START + 57 * rate_start_js_1.DAY;
        const first = cents(hire.pressAll(asOf));
        hire.void();
        const again = hire.pressAll(asOf);
        strict_1.default.equal(cents(again).reduce((a, b) => a + b, 0), first.reduce((a, b) => a + b, 0));
        strict_1.default.equal(again.map((line) => line.periodStart).sort()[0], new Date(early === 'handOver' ? START - rate_start_js_1.HOUR : START).toISOString());
    }
});
(0, node_test_1.default)('a recurring fee whose periods a corrected hand-over moved is refused with a way out that works', () => {
    const { plan: base } = (0, early_out_js_1.planOf)(rule('handOver', { day: 100 }));
    const { plan, digest } = (0, terms_js_1.compileRatePlan)({
        ...base,
        components: [
            ...base.components,
            {
                id: 'fee',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'price',
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'fixedDays', days: 28 },
                },
            },
        ],
    });
    const review = (out, prior) => {
        const { evidence } = new early_out_js_1.Hire(rule('handOver', { day: 100 }), LONG, out, null).review(START);
        const owner = { entityId: 'hires', recordId: 'hire', companyId: 'c' };
        const asOf = new Date(START + 30 * rate_start_js_1.DAY).toISOString();
        return (0, arrears_js_1.reviewArrearsCharges)(plan, {
            ...evidence,
            tables: evidence.tables.map((t) => ({ ...t, planDigest: digest })),
            anchor: new Date(START).toISOString(),
            agreedStart: undefined,
            periodStart: new Date(START).toISOString(),
            serviceEnd: new Date(LONG.end).toISOString(),
            asOf,
            ...(prior && {
                termPins: prior.quote.terms,
                allocations: prior.quote.lines.map((l) => ({
                    componentId: l.componentId,
                    occurrence: l.occurrence,
                    allocatedCents: l.entitlementCents,
                    reservedCents: '0',
                })),
            }),
        }, {
            snapshot: {
                schemaVersion: 'northstar.service-use/v1',
                owner,
                asOf,
                cursor: '1',
                complete: true,
                engagements: [
                    {
                        id: 'booking',
                        subjectId: 'slot',
                        mode: 'actual',
                        unit: 'each',
                        legs: [
                            {
                                id: 'leg',
                                revision: '1',
                                start: new Date(out).toISOString(),
                                end: null,
                                quantity: '1',
                                unit: 'each',
                            },
                        ],
                        pauses: [],
                    },
                ],
            },
            subjectId: 'slot',
            owner,
            earlyReturn: { bill: 'actualEnd' },
            earlyHandOver: 'handOver',
        }, {
            checkpoint: prior !== undefined,
            billedFrom: [START - rate_start_js_1.HOUR].map((at) => ({
                at: new Date(at).toISOString(),
                through: new Date(at + 28 * rate_start_js_1.DAY).toISOString(),
            })),
        });
    };
    const billed = review(START - rate_start_js_1.HOUR);
    strict_1.default.ok(billed.status === 'due');
    strict_1.default.throws(() => review(START - 2 * rate_start_js_1.HOUR, billed), {
        message: /^billing\.issuedChargesUnmatched: .*Void those charges, then/u,
    });
});
(0, node_test_1.default)('the line says since when it is out and from when it is charged', () => {
    const out = day('2026-05-04T14:00:00Z');
    const agreed = day('2026-05-04T15:00:00Z');
    const said = (from, since = out) => (0, index_js_2.earlyChargeWords)({ out: since, agreed, from }, rate_start_js_1.ZONE);
    strict_1.default.equal(said('agreedStart'), 'Out since 4 May, 08:00, charged from the agreed 09:00.');
    strict_1.default.equal(said('handOver'), 'Out since 4 May, 08:00, charged from then, before the agreed 09:00.');
    strict_1.default.equal(said('agreedStart', day('2026-05-03T23:00:00Z')), 'Out since 3 May, 17:00, charged from the agreed start on 4 May, 09:00.');
    // It is said with one price too, and never pushed out by a long reason.
    const one = (0, early_out_js_1.planOf)(rule('agreedStart', { day: 100 })).plan;
    const none = { before: '0', now: '0' };
    strict_1.default.equal((0, index_js_2.timeChargeWords)(one, [], none), null);
    strict_1.default.equal((0, index_js_2.timeChargeWords)(one, [], none, said('agreedStart')), said('agreedStart'));
    const hire = new early_out_js_1.Hire(rule('agreedStart'), LONG, START - rate_start_js_1.DAY, null);
    for (let k = 1; k < 7; k++) {
        const bill = hire.press(START + 28 * k * rate_start_js_1.DAY + rate_start_js_1.HOUR);
        const words = (0, index_js_2.timeChargeWords)((0, early_out_js_1.planOf)(hire.rule).plan, bill.quote.timeWindows, {
            before: bill.quote.lines[0].allocatedCents,
            now: bill.quote.lines[0].differenceCents,
        }, said('agreedStart'));
        strict_1.default.ok(words.startsWith(said('agreedStart') + ' '), words);
        strict_1.default.ok(words.length <= billing_js_1.BILLING_LINE_WORDS_LIMIT, words);
    }
});
(0, node_test_1.default)('a rule that chose nothing keeps its bytes, and an older program refuses one that chose', () => {
    const floor = (early) => (0, billing_js_1.billingReleaseTerms)([(0, early_out_js_1.planOf)(rule(early, { day: 100 })).plan]).floor;
    const source = (early) => (0, early_out_js_1.planOf)(rule(early)).plan.bindings.arrearsSource;
    strict_1.default.ok(floor('ask') < billing_js_1.BILLING_EARLY_START_SURFACE_READER);
    strict_1.default.ok(!('earlyHandOver' in source('ask')));
    for (const early of ['agreedStart', 'handOver']) {
        strict_1.default.equal(floor(early), billing_js_1.BILLING_EARLY_START_SURFACE_READER);
        strict_1.default.deepEqual(source(early), {
            ...source('ask'),
            earlyHandOver: early,
        });
    }
});
(0, node_test_1.default)('a rule made again with the other choice does not count billed time anew', () => {
    const live = (early) => {
        const hire = new early_out_js_1.Hire(rule(early), LONG, START - rate_start_js_1.HOUR, null);
        hire.press(START + 29 * rate_start_js_1.DAY);
        strict_1.default.equal(hire.live.length, 1);
        return hire.live;
    };
    const agreed = live('agreedStart'), out = live('handOver');
    strict_1.default.equal((0, billing_charge_set_js_1.countedFromOtherStart)(agreed, false).length, 0);
    strict_1.default.equal((0, billing_charge_set_js_1.countedFromOtherStart)(out, true).length, 0);
    strict_1.default.equal((0, billing_charge_set_js_1.countedFromOtherStart)(agreed, true).length, 1);
    strict_1.default.equal((0, billing_charge_set_js_1.countedFromOtherStart)(out, false).length, 1);
    // Made again with another start AND another form: either check finds it.
    const months = (0, early_out_js_1.planOf)(rule('agreedStart', rate_start_js_1.FOUR, { eachPeriod: true })).plan;
    strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)(out, months).length, 1);
    strict_1.default.equal((0, billing_charge_set_js_1.countedFromOtherStart)(out, false).length, 1);
});
(0, node_test_1.default)('before the yes: the time before the agreed start is free or charged, as the rule says, with its day when it is another', () => {
    const at = { out: START - rate_start_js_1.HOUR, agreed: START };
    strict_1.default.equal((0, early_start_words_js_1.earlyHoursWords)('handOver', at, rate_start_js_1.ZONE), 'The contract starts at 09:00. This time is charged from 08:00.');
    strict_1.default.equal((0, early_start_words_js_1.earlyHoursWords)('agreedStart', at, rate_start_js_1.ZONE), 'The contract starts at 09:00. It is charged from then: the time before is not charged.');
    strict_1.default.equal((0, early_start_words_js_1.earlyHoursWords)('handOver', { ...at, out: START - rate_start_js_1.DAY }, rate_start_js_1.ZONE), 'The contract starts at 4 May, 09:00. This time is charged from 3 May, 09:00.');
});
const NS = 'northstar.app:';
const stored = (authored, change) => {
    const recorded = (0, index_js_2.preparePatchForRecording)(change);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [recorded], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
    const patch = (0, index_js_2.pinCompiledPostings)(recorded, (0, index_js_1.normalizeApplicationPackage)(result.authored));
    strict_1.default.ok(patch);
    return { patch, authored: result.authored };
};
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const visits = stored(base, (0, index_js_2.draftBookedRecord)(base, {
    label: 'Service visits',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Rooms' },
})).authored;
const choice = (over = {}) => ({
    record: NS + 'entity.custom_service_visits',
    name: 'Daily rate',
    unit: 'day',
    schedule: 'days28',
    currency: 'CAD',
    customer: NS + 'relation.custom_service_visits_customer',
    currencyField: NS + 'field.custom_service_visits_currency',
    start: NS + 'field.custom_service_visits_starts_at',
    end: NS + 'field.custom_service_visits_ends_at',
    zone: rate_start_js_1.ZONE,
    slot: NS + 'slot.custom_service_visits_rooms',
    early: 'actualEnd',
    invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
    ...over,
});
const bound = (change) => {
    const member = change.kind === 'changeSet' && change.patches.at(-1);
    strict_1.default.ok(member && member.kind === 'bindRatePlan');
    return member;
};
(0, node_test_1.default)('the form drafts each choice, the worker rebuilds it, and no choice is the rule as it was', () => {
    const before = (0, index_js_2.draftPriceRule)(visits, choice());
    strict_1.default.deepEqual(bound(before).source, {
        kind: 'bookingPossession',
        slotId: choice().slot,
        earlyReturn: { bill: 'actualEnd' },
    });
    strict_1.default.ok(!('wordsField' in bound(before).drafts));
    strict_1.default.deepEqual((0, index_js_2.draftPriceRule)(visits, choice({ earlyStart: 'ask' })), before);
    for (const earlyStart of ['agreedStart', 'handOver']) {
        const change = (0, index_js_2.draftPriceRule)(visits, choice({ earlyStart }));
        const { source, drafts } = bound(change);
        strict_1.default.deepEqual(source, {
            ...bound(before).source,
            earlyHandOver: earlyStart,
        });
        // One price has no reason to give, but this line says from when.
        strict_1.default.ok(drafts.wordsField);
        strict_1.default.ok((0, index_js_2.matchesPriceRule)(visits, stored(visits, change).patch));
    }
    // The agreed time has no hand-over, so there is nothing to choose.
    const { slot, ...agreed } = choice({ earlyStart: 'handOver' });
    strict_1.default.ok(slot);
    strict_1.default.deepEqual(bound((0, index_js_2.draftPriceRule)(visits, agreed)).source, {
        kind: 'agreedInterval',
    });
});
(0, node_test_1.default)('the preview, the approver and the assistant say what each choice does', () => {
    const said = (earlyStart) => (0, index_js_2.priceRuleSentences)(visits, choice(earlyStart && { earlyStart }));
    const approver = (earlyStart) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(visits),
        to: (0, index_js_1.normalizeApplicationPackage)(stored(visits, (0, index_js_2.draftPriceRule)(visits, choice(earlyStart && { earlyStart }))).authored),
    }).text;
    for (const earlyStart of ['agreedStart', 'handOver']) {
        strict_1.default.ok(said(earlyStart).includes(index_js_2.EARLY_START_EFFECTS[earlyStart]));
        strict_1.default.ok(approver(earlyStart).includes(index_js_2.EARLY_START_EFFECTS[earlyStart]), 'the approver is not told what an early hand-over charges');
    }
    strict_1.default.match(index_js_2.EARLY_START_EFFECTS.handOver, /the customer pays for time before the agreed start/u);
    strict_1.default.ok(said().includes(index_js_2.EARLY_START_EFFECTS.ask));
    // Rules approved before the choice are described with the words they had.
    strict_1.default.doesNotMatch(approver(), /goes out earlier/u);
    const { input, guidance } = index_js_2.DRAFTER_KINDS.bindRatePlan;
    strict_1.default.match(guidance, /earlyHandOver .* agreedStart unless/u);
    // What the assistant writes has no version of the change kind.
    const { schemaVersion, ...member } = bound((0, index_js_2.draftPriceRule)(visits, choice({ earlyStart: 'agreedStart' })));
    strict_1.default.ok(schemaVersion);
    strict_1.default.ok(input.safeParse(member).success, 'the assistant cannot draft it');
});
(0, node_test_1.default)('the posted choice round-trips; an older form keeps what it said; anything else is refused', () => {
    const posted = (earlyStart) => ({
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({
            kind: 'priceRule',
            ...choice(earlyStart && { earlyStart }),
        })),
    });
    for (const earlyStart of ['agreedStart', 'handOver'])
        strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(posted(earlyStart)), {
            kind: 'priceRule',
            ...choice({ earlyStart }),
        });
    const asked = { kind: 'priceRule', ...choice() };
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(posted('ask')), asked);
    const { designEarlyStart, ...older } = posted('ask');
    strict_1.default.equal(designEarlyStart, 'ask');
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(older), asked);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...older, designEarlyStart: 'yesterday' }), null);
});
