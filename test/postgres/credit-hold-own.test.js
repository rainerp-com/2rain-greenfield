"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-700 (estimate 120 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: a customer on credit hold stops the records of
 * a company's own type that the company made stop at the credit limit, with a
 * limit or without one, in each of its companies, and nothing else. No yes that
 * passes a limit passes a hold. Orders are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const HOLD = `${taken_billing_fixture_js_1.NS}field.party_credit_hold`;
const HELD = /The customer of Order \d+ is on credit hold, and nobody can let it through while the hold stands\. .*“Release credit hold”/u;
(0, node_test_1.default)('a customer on credit hold', { timeout: 900_000 }, (t) => (0, credit_limit_world_js_1.withCreditLimit)('credit-hold-own', async (company) => {
    const { buyer, draft, move, stop, shown, stage, billed, world } = company;
    const { invoke, refusal, revision, runtime, customerPage } = company;
    const holds = async (recordId, value) => invoke('party_update', {
        recordId,
        expectedRevision: await revision('party', recordId),
        patch: { [HOLD]: value },
    });
    const charge = async (line, amount) => refusal(world.invoke(`${taken_billing_fixture_js_1.ORDER}_lines_update`, {
        recordId: line,
        expectedRevision: await revision(`${taken_billing_fixture_js_1.ORDER}_lines`, line),
        patch: { [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_lines_charge`]: amount },
    }));
    await t.test('stops with a limit and without one', async () => {
        for (const [title, limit] of [
            ['Order 1', null],
            ['Order 2', '5000'],
        ]) {
            const customer = await buyer(limit);
            const order = await draft(title, customer, ['10']);
            await holds(customer, true);
            // The review says it before the press, in the words of the refusal.
            strict_1.default.match((await stop(order.id)), HELD);
            strict_1.default.deepEqual(await shown(order.id), []);
            strict_1.default.match(await move(order.id), HELD);
            strict_1.default.equal(await stage(order.id), 'draft');
            strict_1.default.equal((await customerPage(customer)).status, 'On hold');
            await holds(customer, false);
            strict_1.default.equal(await stop(order.id), null);
            strict_1.default.equal(await move(order.id), 'accepted');
        }
    });
    await t.test('the yes that passes a limit does not pass it', async () => {
        const customer = await buyer('1');
        const order = await draft('Order 3', customer, ['10']);
        await company.giveReason(order.id);
        const before = await company.figures(order.id);
        strict_1.default.match(before.sentence, /CAD 9\.00 is over/u);
        await holds(customer, true);
        const now = await company.figures(order.id);
        strict_1.default.match(now.sentence, HELD);
        for (const seen of [before.seen, now.seen, undefined])
            strict_1.default.match(await company.through(order.id, seen), HELD);
        strict_1.default.equal(await stage(order.id), 'draft');
        await holds(customer, false);
        strict_1.default.equal(await company.through(order.id, before.seen), 'accepted');
    });
    await t.test('agreed work stays, and cannot become worth more', async () => {
        const customer = await buyer(null);
        const order = await draft('Order 4', customer, ['100']);
        strict_1.default.equal(await move(order.id), 'accepted');
        await holds(customer, true);
        strict_1.default.match(await charge(order.lines[0], '101'), HELD);
        strict_1.default.equal(await stage(order.id), 'open');
    });
    await t.test('a type without the rule goes on', async () => {
        const customer = await buyer(null);
        const { bill } = await billed('Order 5', customer, '20');
        const [line] = await company.billLines(bill);
        const credit = await company.creditOf(customer, bill, line.id, '5');
        await holds(customer, true);
        // Its bills and credits are no work that is agreed: they are issued.
        await company.confirm(taken_credit_world_js_1.issueCredit, credit);
        strict_1.default.equal((await customerPage(customer)).status, 'On hold');
    });
    await t.test('it counts in every company of the business', async () => {
        const south = (0, node_crypto_1.randomUUID)();
        await invoke('legal_entity_create', {
            recordId: south,
            values: {
                [`${taken_billing_fixture_js_1.NS}field.legal_entity_name`]: 'South Yard',
                [`${taken_billing_fixture_js_1.NS}field.legal_entity_code`]: 'SOUTH',
                [`${taken_billing_fixture_js_1.NS}field.legal_entity_is_default`]: false,
                [`${taken_billing_fixture_js_1.NS}field.legal_entity_status`]: `${taken_billing_fixture_js_1.NS}option.legal_entity_status_active`,
            },
        });
        const customer = await buyer(null);
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(`${taken_billing_fixture_js_1.ORDER}_create`, {
            recordId,
            legalEntityId: south,
            values: {
                [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_name`]: 'Order 7',
                [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_currency`]: 'CAD',
            },
            relations: {
                [`${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_customer`]: customer,
                [`${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_location`]: company.location,
            },
        });
        const open = () => move(recordId);
        await holds(customer, true);
        strict_1.default.match(await open(), HELD);
        await holds(customer, false);
        strict_1.default.doesNotMatch(await open(), HELD);
    });
    await t.test('the page of the customer names what it stops', async () => {
        const page = JSON.stringify(await runtime.entry.run(credit_limit_world_js_1.MANAGER, (view) => Promise.resolve(view.projections.surface.payload)));
        for (const words of Object.values((0, credit_limit_js_1.creditPageWords)(['Dispatch orders'])))
            strict_1.default.ok(page.includes(JSON.stringify(words).slice(1, -1)), words);
        strict_1.default.ok(!page.includes('Nothing reads this yet'));
    });
}));
