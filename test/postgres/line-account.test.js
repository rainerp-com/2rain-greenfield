"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-446 (estimate 185 s)
/**
 * QUANTITY-1, slice (c): the figures of today beside the one account, on
 * PostgreSQL. Generated histories of slips, returns, presses, issues, credits
 * and voids, also two at once, held against the plain model as well, so that
 * the account is right and not only the same. The cases the walk cannot make
 * are in `line-account-cases`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const line_account_beside_js_1 = require("../helpers/line-account-beside.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_walk_js_1 = require("../helpers/taken-credit-walk.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The same figures from the plain model, which knows no code. */
function told(m) {
    const credited = (claim) => m.credits
        .filter((c) => c.live && c.claim === claim)
        .reduce((n, c) => n + c.quantity, 0);
    const live = m.claims.flatMap((c, k) => (c.live ? [{ ...c, k }] : []));
    const on = (slip) => live.filter((c) => c.slip === slip);
    const charged = (slip) => on(slip).reduce((n, c) => n + c.quantity - credited(c.k), 0);
    const total = (of) => m.slips.reduce((n, out, slip) => n + of(out, slip), 0);
    const above0 = (n) => Math.max(0, n);
    return {
        out: total((out) => out),
        toTake: m.ordered - total((out) => out),
        billed: live.reduce((n, c) => n + c.quantity, 0),
        credited: live.reduce((n, c) => n + credited(c.k), 0),
        overBilled: total((out, slip) => above0(charged(slip) - out)),
        kept: total((out, slip) => on(slip).length ? above0(out - charged(slip)) : 0),
        toBill: total((out, slip) => (on(slip).length ? 0 : out)),
    };
}
const said = (a) => Object.fromEntries([
    'out',
    'toTake',
    'billed',
    'credited',
    'overBilled',
    'kept',
    'toBill',
].map((key) => [key, Number(a[key].quantity ?? NaN)]));
(0, node_test_1.default)('QUANTITY-1: the figures of today beside the one account', async (t) => {
    await (0, taken_credit_world_js_1.withCreditedBills)('line-account', async (company) => {
        const { runtime, reader, positions, partBack, billedSeven, credit, confirm, } = company;
        const beside = (recordId) => runtime.entry.run(MANAGER, (view) => (0, line_account_beside_js_1.besideOf)(view, reader, positions, agent_world_js_1.COMPANY, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
            recordId,
        }));
        await t.test('generated histories, also two at once', async (walked) => {
            const counts = { steps: 0, pairs: 0, refused: 0 };
            const met = new Map();
            let compared = 0;
            for (const seed of [21, 22, 23, 24, 25, 'stand-in'])
                await (0, taken_credit_walk_js_1.walkOrder)(company, seed, `Beside ${String(seed)}`, counts, new Set(), 14, async (id, model, turn, before, accepted) => {
                    const both = await beside(id);
                    const at = JSON.stringify({ seed, turn, model });
                    strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), [], at);
                    const now = told(model);
                    strict_1.default.deepEqual(said(both.accounts[0]), now, at);
                    compared += 1;
                    for (const [key, value] of Object.entries(now))
                        if (value > 0)
                            met.set(key, (met.get(key) ?? 0) + 1);
                    // What the press of today bills anew is what was "to bill".
                    const drafted = model.claims.slice(before.claims.length);
                    if (turn.length === 1 &&
                        turn[0].kind === 'press' &&
                        accepted[0] &&
                        drafted.length) {
                        const was = told(before);
                        const again = drafted
                            .filter((c) => before.claims.some((b) => b.live && b.slip === c.slip))
                            .reduce((n, c) => n + c.quantity, 0);
                        strict_1.default.equal(drafted.reduce((n, c) => n + c.quantity, 0) - again, was.toBill, at);
                        strict_1.default.equal(now.toBill, 0, at);
                    }
                });
            walked.diagnostic(JSON.stringify({ ...counts, compared, met: Object.fromEntries(met) }));
            for (const key of ['overBilled', 'kept', 'toBill', 'credited'])
                strict_1.default.ok((met.get(key) ?? 0) > 2, `${key} was met`);
        });
        await t.test('a credit without a quantity settles no goods in either', async () => {
            const sold = await billedSeven('Money back');
            await partBack(sold.id, sold.slip, '2');
            await confirm(taken_credit_world_js_1.issueCredit, await credit(sold.bill, sold.billLine, '10'));
            const both = await beside(sold.id);
            strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), []);
            const [a] = both.accounts;
            strict_1.default.equal(a.overBilled.quantity, '2');
            strict_1.default.equal(a.moneyBack, 1000n);
        });
    });
});
