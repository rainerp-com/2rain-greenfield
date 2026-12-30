"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RATE-START-1 (review B3), pure: a rule with several time prices, rolled back
 * and made again under its own name in its other form (one stretch, or month by
 * month), sees the time its earlier form billed, and drops the price lists it
 * can no longer read once nothing live was charged at them. BILL-AT-CAP-1: so
 * does a rule made again with or without billing at the reached price. The
 * route itself is in test/postgres/rate-rule-remade.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
(0, node_test_1.default)('a rule made again in its other form sees the time its earlier form billed', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    const fence = { recordId: 'hire', revision: 1, cursor: '1' };
    for (const late of [0, rate_start_js_1.HOUR])
        for (const eachPeriod of [false, true]) {
            const use = {
                prices: rate_start_js_1.FOUR,
                agreed,
                out: agreed + late,
                back: agreed + late + 21 * rate_start_js_1.DAY,
            };
            const first = (0, rate_start_js_1.atOnce)({ ...use, eachPeriod });
            const line = {
                lineId: 'l',
                documentId: 'd',
                chargeSetId: 's',
                componentId: 'time_rates',
                occurrence: first.lines[0].occurrence,
                periodStart: new Date(agreed).toISOString(),
                periodEnd: first.lines[0].servicePeriodEnd,
                covers: null,
                cents: first.lines[0].entitlementCents,
                issued: true,
                released: false,
                // As Generate keeps it with the line.
                fence: {
                    ...fence,
                    ...(first.pricedAt && { pricedAt: first.pricedAt }),
                },
            };
            const own = (0, rate_start_js_1.planFor)(rate_start_js_1.FOUR, 'end', eachPeriod).plan;
            const other = (0, rate_start_js_1.planFor)(rate_start_js_1.FOUR, 'end', !eachPeriod).plan;
            strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([line], own), []);
            strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([line], other), [line], 'time billed under the other form of the rule was not seen');
            strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([{ ...line, released: true }], other), []);
            // A fee beside the time was never priced by a window.
            const fee = { ...line, componentId: 'fee', fence };
            strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([fee], own), []);
            strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([fee], other), []);
            // The pins of the earlier form stay while a line is live, and go with
            // the last one: the rule cannot read the prices they name.
            const coverage = (released) => ({
                ...billing_charge_set_js_1.EMPTY_BILLING_COVERAGE,
                termPins: first.terms,
                lines: [{ ...line, released }],
            });
            const pins = (released, tables) => (0, billing_charge_set_js_1.usablePins)(coverage(released), fence, tables.inputs.evidence.tables);
            const again = (0, rate_start_js_1.atOnce)({ ...use, eachPeriod: !eachPeriod });
            strict_1.default.deepEqual(pins(false, again), first.terms);
            strict_1.default.deepEqual(pins(true, again), []);
            strict_1.default.deepEqual(pins(true, first), first.terms);
        }
});
(0, node_test_1.default)('a rule made again with or without billing at the reached price is another form', () => {
    const prices = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
    const reached = (0, rate_start_js_1.planFor)(prices, 'days28Reached').plan;
    const ended = (0, rate_start_js_1.planFor)(prices, 'days28').plan;
    const line = (more) => ({
        componentId: 'time_rates',
        released: false,
        fence: {
            recordId: 'hire',
            revision: 1,
            cursor: '1',
            pricedAt: '2026-05-04T16:00:00.000Z',
            ...more,
        },
    });
    // Its periods can be shorter than 28 days; only the mark tells them apart.
    const early = line({ reached: true }), late = line({});
    strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([early, late], reached), [late]);
    strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([early, late], ended), [early], 'periods of the reached price are billed on by a rule without it');
    strict_1.default.deepEqual((0, billing_charge_set_js_1.otherFormLines)([{ ...early, released: true }], ended), []);
});
