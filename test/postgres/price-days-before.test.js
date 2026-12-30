"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-603 (estimate 200 s)
/**
 * PRICE-DAYS-1 on PostgreSQL: a rule approved before the owner's decision of
 * 25 December 2026 (a month from the day it began, a part of it by the time
 * used) goes on as it was billed, to the cent and by bytes, and a rule made
 * again the new way never gives what is billed a difference. The rule is
 * compiled into the release, as one recorded earlier is.
 *
 * Agreements are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const at = (civil) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil,
    zone: role_binding_fixture_js_1.ZONE,
});
const plan = {
    schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
    pricingWindow: 'month',
};
const BEFORE = {
    plan,
    time: { rates: { month: 'daily' }, combination: { rule: 'prorate' } },
};
const NOW = {
    plan: { ...plan, pricingWindow: 'calendarMonth' },
    time: {
        rates: { month: 'daily' },
        partial: { month: 'prorate' },
        partialBy: 'startedDays',
    },
};
(0, node_test_1.default)('PRICE-DAYS-1: a rule approved before bills on as it did, and one made again bills nothing anew', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('price-days-before', {
        member: true,
        posting: true,
        lines: [
            { componentId: 'time', roleId: 'northstar.ledger:role.revenue' },
        ],
        terms: BEFORE,
    }, { daily: '930' }, async (w) => {
        /** 11 June to 1 August 2026, over by now. */
        const agreement = async (name) => {
            const one = await w.service(name);
            await w.updateAgreement(one.hire.recordId, {
                [role_binding_fixture_js_1.STARTS]: at('2026-06-11T00:00'),
                [role_binding_fixture_js_1.ENDS]: at('2026-08-01T00:00'),
            });
            return one;
        };
        const amounts = async (one) => (await one.lines()).map((line) => Number(line.amount)).sort();
        const issued = async (one, total) => {
            const [line] = await one.lines();
            await w.dateNote(line.note);
            strict_1.default.equal(await w.issue(line.note, total), 'succeeded');
        };
        const [kept, drafted] = [
            await agreement('Kept'),
            await agreement('Drafted'),
        ];
        await t.test('billed as before: 620.00 and 940.00', async () => {
            const { quote } = await w.readQuote(kept.hire.recordId);
            const replayed = (0, quote_js_1.replayBillingQuote)(quote);
            strict_1.default.deepEqual(JSON.parse(JSON.stringify(replayed.lines)), quote.lines);
            for (const one of [kept, drafted]) {
                for (let press = 0; press < 3; press += 1)
                    strict_1.default.equal(await w.generate(one.hire.recordId), 'succeeded');
                strict_1.default.deepEqual(await amounts(one), [620, 940]);
            }
            await issued(kept, '1560');
            strict_1.default.equal(await w.generate(kept.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(await amounts(kept), [620, 940]);
        });
        await t.test('made again by the calendar: what is issued is refused in words, a draft is made anew', async () => {
            await w.activateOptions({ terms: NOW });
            await w.publishRates();
            strict_1.default.match(await w.generate(kept.hire.recordId), /billed under an earlier form of this rule .*which priced it another way/u);
            strict_1.default.deepEqual(await amounts(kept), [620, 940]);
            for (let press = 0; press < 3; press += 1)
                strict_1.default.equal(await w.generate(drafted.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(await amounts(drafted), [620, 930]);
        });
        await t.test('voided, it is billed once by the calendar', async () => {
            const [line] = await kept.lines();
            strict_1.default.equal(await w.voidNote(line.note), 'succeeded');
            for (let press = 0; press < 3; press += 1)
                strict_1.default.equal(await w.generate(kept.hire.recordId), 'succeeded');
            strict_1.default.ok((await amounts(kept)).includes(930));
        });
    });
});
