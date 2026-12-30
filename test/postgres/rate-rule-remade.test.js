"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-99 (estimate 552 s)
/**
 * RATE-START-1 (review B3), on PostgreSQL, through the Customize service a
 * person uses: a rule rolled back and made again under its own name, its time
 * priced as one stretch instead of month by month or the other way round,
 * never prices billed time anew. A draft holds nothing; a voided bill is
 * billed once at the new prices.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_remade_world_js_1 = require("../helpers/rate-remade-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** A rule with a day and a week price: one stretch, or month by month. */
const dayAndWeek = (version, stretch) => {
    const [add, bind] = (0, rate_remade_world_js_1.weekly)(rate_remade_world_js_1.WEEK, version, { kind: 'onServiceEnd' });
    const plan = add.ratePlan;
    return [
        {
            ...add,
            ratePlan: {
                ...plan,
                ...(stretch && { pricingWindow: 'serviceTerm' }),
                slots: ['daily', 'weekly'].map((id) => ({
                    kind: 'money',
                    id,
                    currency: 'CAD',
                    scale: 2,
                })),
                components: [
                    { ...plan.components[0], rates: { day: 'daily', week: 'weekly' } },
                ],
            },
        },
        bind,
        ...(0, rate_remade_world_js_1.cleaning)('service-cleaning', '1'),
    ];
};
(0, node_test_1.default)('RATE-START-1 B3: a rule rolled back and made again under its own name, its time priced another way: billed time is never priced anew', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-rule-remade', async (postgres) => {
        const world = await (0, rate_remade_world_js_1.openRollbackWorld)(postgres);
        const { opened, order, linesOf, generate, issue } = world;
        /** The rule goes live again in the other form, at these prices. */
        const remake = async (version, stretch, values, table) => {
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            const rule = dayAndWeek(version, stretch);
            await world.ship((0, rate_remade_world_js_1.changeSet)(rule));
            await world.publish([...rate_remade_world_js_1.example.patches.slice(0, -1), ...rule], rate_remade_world_js_1.WEEK, '', values, table);
        };
        const billed = async (name, total) => {
            const on = await order(name);
            strict_1.default.equal(await generate(on.recordId), 'succeeded');
            const amounts = (await linesOf(on.client)).map((l) => l.amount);
            strict_1.default.deepEqual(amounts, [total]);
            return on;
        };
        try {
            // The week costs 210.00, then 420.00, then 630.00.
            await remake('1', false, { daily: '40', weekly: '210' });
            for (const [step, form, was, now] of [
                [1, 'one stretch', '210.00', '420.00'],
                [2, 'month by month', '420.00', '630.00'],
            ]) {
                const same = await billed(`Same start ${String(step)}`, was);
                const later = await billed(`Later start ${String(step)}`, was);
                const unpressed = await billed(`Unpressed ${String(step)}`, was);
                const drafted = await billed(`Draft only ${String(step)}`, was);
                const invoices = [
                    await issue(same.client, was),
                    await issue(unpressed.client, was),
                ];
                await issue(later.client, was);
                await (step === 1
                    ? remake('2', true, { daily: '80', weekly: '420' })
                    : remake('3', false, { daily: '120', weekly: '630' }, 'b'));
                await world.startLater(later.recordId);
                await world.startLater(unpressed.recordId);
                for (const [k, on] of [same, later].entries())
                    await t.test(`made again as ${form}, ${k ? 'the start an hour later' : 'the same start'}: refused in words, nothing drafted`, async () => {
                        const pressed = await generate(on.recordId);
                        strict_1.default.deepEqual((await linesOf(on.client)).map((l) => l.amount), [was], 'time billed under an earlier form of the rule was priced anew');
                        strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. .*billed under an earlier form of this rule .*which priced it another way, .*Void the invoice that carries that charge \(take any payment or credit off it first\), then generate the charges again at the prices of the rule as it is now\. Or put the earlier billing rules back, or bill the rest by hand\./u);
                    });
                await t.test(`made again as ${form}: a draft never issued is made again at the new prices`, async () => {
                    strict_1.default.equal(await generate(drafted.recordId), 'succeeded');
                    strict_1.default.equal(await generate(drafted.recordId), 'succeeded');
                    strict_1.default.deepEqual((await linesOf(drafted.client)).map((l) => l.amount), [now]);
                });
                await t.test(`made again as ${form}: voided, the time bills once at the new prices`, async () => {
                    for (const [k, on] of [same, unpressed].entries())
                        strict_1.default.deepEqual(await world.voidAndBillAgain(on, invoices[k]), [now]);
                });
            }
        }
        finally {
            await world.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
