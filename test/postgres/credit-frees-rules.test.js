"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-598 (estimate 420 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: days credited whole and billed again under a
 * newer version of the price rule, or by a rule moved to the lines of the
 * order, are the same days: the credit is not voided while they stand billed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_frees_rules_js_1 = require("../helpers/credit-frees-rules.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const TWICE = /is billed on issued .+, so it would be billed twice/u;
(0, node_test_1.default)('days billed again by a changed rule', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('credit-frees-rules', credit_frees_rules_js_1.ORDER_STEPS, async (w) => {
    await w.books();
    const customer = await w.party('Alder');
    const { issued } = (0, credit_frees_world_js_1.answering)(w.app.runtime, credit_frees_rules_js_1.CREDIT);
    /** 1 to 3 June, on the order and on its one line. */
    const order = async () => {
        const [from, until] = ['2027-06-01T09:00', '2027-06-04T09:00'];
        const id = await w.create(credit_frees_rules_js_1.ORDER, {
            name: 'Three days',
            currency: 'CAD',
            from: (0, proof_world_js_1.when)(from),
            until: (0, proof_world_js_1.when)(until),
        }, { customer });
        const line = (0, node_crypto_1.randomUUID)();
        await w.press(`${credit_frees_rules_js_1.UNIT}_create`, {
            recordId: line,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, proof_world_js_1.field)(`${credit_frees_rules_js_1.UNIT}_line_number`)]: '1',
                [(0, proof_world_js_1.field)(`${credit_frees_rules_js_1.UNIT}_what`)]: 'One',
                [(0, proof_world_js_1.field)(`${credit_frees_rules_js_1.UNIT}_starts_at`)]: (0, proof_world_js_1.when)(from),
                [(0, proof_world_js_1.field)(`${credit_frees_rules_js_1.UNIT}_ends_at`)]: (0, proof_world_js_1.when)(until),
            },
            relations: { [(0, proof_world_js_1.relation)(`${credit_frees_rules_js_1.UNIT}_parent`)]: id },
        });
        return { id, line };
    };
    const live = async ({ id, line }) => [
        ...(await w.charges(id, credit_frees_rules_js_1.INVOICE)),
        ...(await w.charges(line, credit_frees_rules_js_1.INVOICE)),
    ];
    const amounts = async (one) => (await live(one)).map((c) => (Number(c.cents) / 100).toFixed(2)).sort();
    const generate = async (one, expected) => {
        strict_1.default.equal(await w.generate(credit_frees_rules_js_1.ORDER, one.id), 'succeeded');
        strict_1.default.deepEqual(await amounts(one), expected);
    };
    const issue = async (one) => {
        const { invoice } = (await live(one)).at(-1);
        strict_1.default.equal(await w.issue(credit_frees_rules_js_1.INVOICE, invoice, '2027-06-05'), 'succeeded');
        return invoice;
    };
    /** Every line of an invoice, or one, credited whole, "Bill it again". */
    const credit = async (invoice, only) => {
        const id = await w.create(credit_frees_rules_js_1.CREDIT, { name: 'Wrong price', currency: 'CAD', document_date: '2027-06-05' }, { customer, invoice });
        const lines = (await w.linesOf(credit_frees_rules_js_1.INVOICE, invoice)).filter(({ recordId }) => !only || recordId === only);
        for (const [k, line] of lines.entries())
            await w.create(`${credit_frees_rules_js_1.CREDIT}_lines`, {
                line_number: String(k + 1),
                amount: String(Number(line.values[(0, proof_world_js_1.field)(`${credit_frees_rules_js_1.INVOICE}_lines_amount`)])),
            }, { parent: id, invoice_line: line.recordId });
        await issued(id, 'bill');
        return id;
    };
    const voidCredit = async (id) => w.press(`${credit_frees_rules_js_1.CREDIT}_action_void`, await w.onRecord(credit_frees_rules_js_1.CREDIT, id, {})).then(() => 'done', (error) => error.sentence ?? error.message);
    const price = async (type, values) => {
        const holder = await order();
        const id = type === credit_frees_rules_js_1.UNIT ? holder.line : holder.id;
        await w.publish(type, id, credit_frees_rules_js_1.RULE, values);
    };
    await w.ship([(0, credit_frees_rules_js_1.rule)(credit_frees_rules_js_1.ORDER, '1', 'days')]);
    await w.clock('2027-06-05T20:00');
    await price(credit_frees_rules_js_1.ORDER, { price: '90' });
    /** Billed 270.00 under version 1, and issued. */
    const billed = async () => {
        const one = await order();
        await generate(one, ['270.00']);
        return { one, invoice: await issue(one) };
    };
    const [renamed, kept, moved] = [
        await billed(),
        await billed(),
        await billed(),
    ];
    await w.ship([(0, credit_frees_rules_js_1.rule)(credit_frees_rules_js_1.ORDER, '2', 'hire_days')], 'instead');
    await price(credit_frees_rules_js_1.ORDER, { price: '80' });
    await t.test('a newer version names its part otherwise: 510.00 never stands for three days', async () => {
        const { one, invoice } = renamed;
        const first = await credit(invoice);
        await generate(one, ['240.00']);
        await issue(one);
        const said = await voidCredit(first);
        strict_1.default.deepEqual(await amounts(one), ['240.00'], 'three days stand on two invoices');
        strict_1.default.match(said, TWICE);
    });
    await w.ship([(0, credit_frees_rules_js_1.rule)(credit_frees_rules_js_1.ORDER, '3', 'days', true)], 'instead');
    await price(credit_frees_rules_js_1.ORDER, { price: '80', desk: '10' });
    await t.test('a newer version that keeps its part: a fee of its own holds nothing', async () => {
        const { one, invoice } = kept;
        const first = await credit(invoice);
        await generate(one, ['10.00', '240.00']);
        const again = await issue(one);
        // The days alone are credited again: the fee stays billed.
        const days = (await live(one)).find((c) => c.component === 'days');
        await credit(again, days.line);
        strict_1.default.deepEqual(await amounts(one), ['10.00']);
        strict_1.default.equal(await voidCredit(first), 'done');
        strict_1.default.deepEqual(await amounts(one), ['10.00', '270.00']);
    });
    await w.ship([(0, credit_frees_rules_js_1.rule)(credit_frees_rules_js_1.UNIT, '1', 'unit_days')], 'instead');
    await price(credit_frees_rules_js_1.UNIT, { price: '80' });
    await t.test('the rule moved from the order to its lines: the same days, both ways round', async () => {
        const { one, invoice } = moved;
        const first = await credit(invoice);
        await generate(one, ['240.00']);
        const again = await issue(one);
        strict_1.default.match(await voidCredit(first), TWICE, 'days of the order and of its line stand on two invoices');
        const second = await credit(again);
        strict_1.default.equal(await voidCredit(first), 'done');
        strict_1.default.match(await voidCredit(second), TWICE);
        strict_1.default.deepEqual(await amounts(one), ['270.00']);
    });
}));
