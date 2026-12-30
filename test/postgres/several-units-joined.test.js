"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-75 (estimate 600 s)
/**
 * SEVERAL-UNITS-1 beside BATCH-271 to 273 on PostgreSQL: an order with units,
 * a deposit and an agreed part billed in shares, through issue, both ways of
 * voiding and billing again. What a void let go is billed by nobody, and it
 * holds up no other unit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const let_go_js_1 = require("../helpers/let-go.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const STEPS = [...several_units_js_1.OPEN_STEPS, ...several_units_js_1.sections];
(0, node_test_1.default)('units beside what else an order bills', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('several-units-joined', STEPS, async (w) => {
    const s = await (0, several_units_js_1.openOrders)(w);
    const { ordered, cents, invoicesOf, generate } = s;
    const issue = async (invoice, on) => strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, on), 'succeeded');
    await w.clock('2026-06-01T09:00');
    const priced = await s.order(s.alder, 'Prices');
    await s.prices((await priced.unit('2026-06-02T09:00', '2026-06-03T09:00')).line);
    await t.test('a unit let go by a void, whose hand-over is then taken back, stops no other unit', async () => {
        const hour = (n) => (0, proof_hire_price_js_1.wall)(Date.now() + n * proof_world_js_1.HOUR);
        await w.clock(Date.now() - 2 * proof_world_js_1.HOUR);
        const o = await ordered([hour(-1), hour(240)], [hour(-1), hour(240)]);
        const [x, y] = o.units;
        for (const unit of o.units) {
            await w.clock(Date.now());
            await unit.out();
        }
        await w.clock(Date.now());
        await x.back();
        strict_1.default.equal(await generate(o.id), 'succeeded');
        const [invoice] = await invoicesOf(x.line);
        await issue(invoice, (0, proof_hire_price_js_1.wall)(Date.now()).slice(0, 10));
        await (0, let_go_js_1.letGo)(w.world, several_units_js_1.INVOICE, invoice);
        await s.neverOut(x.line);
        await w.clock(Date.now());
        await y.back();
        strict_1.default.match(await s.preview(o.id), /Left out: Unit 1.*never handed over/u);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        // What was let go keeps its line on the void invoice, and only there.
        strict_1.default.deepEqual(await invoicesOf(x.line), [invoice]);
        const [drafted] = await invoicesOf(y.line);
        strict_1.default.notEqual(drafted, invoice);
        strict_1.default.equal((await s.said(drafted)).length, 1);
        const page = await s.soFar(several_units_js_1.ORDER, o.id);
        strict_1.default.ok(page.status === 'charge', JSON.stringify(page));
        strict_1.default.equal(page.unbilled, '0.00');
    });
    await t.test('720.00 voided and not billed again: only the third unit is drafted, and the page agrees', async () => {
        const start = '2027-06-01T09:00';
        await w.clock('2027-05-31T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)], [(0, proof_hire_price_js_1.later)(start, 6), (0, proof_hire_price_js_1.later)(start, 8)]);
        const lines = o.units.map((unit) => unit.line);
        await w.clock(start);
        await o.units[0].out();
        await o.units[1].out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        strict_1.default.equal(await generate(o.id), 'succeeded');
        const [invoice] = await invoicesOf(...lines);
        await issue(invoice, '2027-06-06');
        await (0, let_go_js_1.letGo)(w.world, several_units_js_1.INVOICE, invoice);
        await w.clock((0, proof_hire_price_js_1.later)(start, 6));
        await o.units[2].out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 8));
        await o.units[2].back();
        const before = await s.soFar(several_units_js_1.ORDER, o.id);
        strict_1.default.ok(before.status === 'charge', JSON.stringify(before));
        strict_1.default.equal(before.unbilled, '180.00');
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await cents(lines[2]), ['18000']);
        const [third] = await invoicesOf(lines[2]);
        strict_1.default.notEqual(third, invoice);
        strict_1.default.deepEqual((await s.said(third)).map((line) => line.split(' = ')[1]), ['180.00']);
        const after = await s.soFar(several_units_js_1.ORDER, o.id);
        strict_1.default.ok(after.status === 'charge' && after.unbilled === '0.00');
        // It is void already, so nobody is sent to void it.
        strict_1.default.match(await o.units[0].remove(), /This line cannot be archived: voided .* left it marked as not to be billed again\. Open that invoice and choose “Bill it again” first/u);
        await (0, let_go_js_1.billAgain)(w.world, several_units_js_1.INVOICE, invoice);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await Promise.all(lines.map(cents)), [
            ['27000'],
            ['45000'],
            ['18000'],
        ]);
        strict_1.default.deepEqual(await invoicesOf(...lines), [third]);
    });
    await t.test('a share, a deposit and two units: two drafts that leave each other alone, issued, voided both ways, billed again', async () => {
        await w.ship([several_units_js_1.deposit]);
        const start = '2027-08-02T09:00';
        await w.clock('2027-08-01T09:00');
        const o = await ordered([start, (0, proof_hire_price_js_1.later)(start, 3)], [start, (0, proof_hire_price_js_1.later)(start, 5)]);
        await w.edit(several_units_js_1.ORDER, o.id, {
            from: (0, proof_world_js_1.when)(start),
            until: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)(start, 5)),
        });
        await w.publish(several_units_js_1.ORDER, o.id, 'Deposit', { price: '200' });
        const part = (0, node_crypto_1.randomUUID)();
        await w.press(`${several_units_js_1.PART}_create`, {
            recordId: part,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, proof_names_js_1.field)(`${several_units_js_1.PART}_line_number`)]: '1',
                [(0, proof_names_js_1.field)(`${several_units_js_1.PART}_part`)]: 'Plan',
                [(0, proof_names_js_1.field)(`${several_units_js_1.PART}_agreed`)]: '1000',
            },
            relations: { [(0, proof_names_js_1.relation)(`${several_units_js_1.PART}_parent`)]: o.id },
        });
        const button = w.authored().documentGenerations.find((g) => g.target.kind === 'bill');
        const share = async (upTo) => {
            const done = await w.press(String(button.operationId).split(':operation.')[1], {
                ...(await w.onRecord(several_units_js_1.ORDER, o.id)),
                shares: [{ lineId: part, upTo }],
            });
            return done.capabilityResult.documentId;
        };
        await w.clock(start);
        for (const unit of o.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(start, 3));
        await o.units[0].back();
        await w.clock((0, proof_hire_price_js_1.later)(start, 5));
        await o.units[1].back();
        const records = [o.id, ...o.units.map((unit) => unit.line)];
        const once = [['20000'], ['27000'], ['45000']];
        const total = async (invoice) => (await s.said(invoice)).map((line) => line.split(' = ')[1]).sort();
        const shared = await share('40');
        strict_1.default.equal(await generate(o.id), 'succeeded');
        const [rent, ...more] = await invoicesOf(...records);
        strict_1.default.equal(more.length, 0);
        strict_1.default.notEqual(rent, shared, 'the charges joined the draft of the shares');
        // Pressed again, the other way round: neither takes the other's lines.
        await strict_1.default.rejects(share('40'), /Nothing new to bill/u);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await total(shared), ['400.00']);
        strict_1.default.deepEqual(await Promise.all(records.map(cents)), once);
        const day = (0, proof_hire_price_js_1.later)(start, 5).slice(0, 10);
        await issue(shared, day);
        await issue(rent, day);
        await (0, let_go_js_1.voided)(w.world, several_units_js_1.INVOICE, rent);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await Promise.all(records.map(cents)), once);
        const [second] = await invoicesOf(...records);
        await issue(second, day);
        await (0, let_go_js_1.letGo)(w.world, several_units_js_1.INVOICE, second);
        await w.tried(`${several_units_js_1.ORDER}_billing_generate`, await w.onRecord(several_units_js_1.ORDER, o.id));
        strict_1.default.deepEqual(await invoicesOf(...records), [second], 'what was let go was drafted again');
        await (0, let_go_js_1.billAgain)(w.world, several_units_js_1.INVOICE, second);
        strict_1.default.equal(await generate(o.id), 'succeeded');
        strict_1.default.deepEqual(await Promise.all(records.map(cents)), once);
        strict_1.default.deepEqual(await total(shared), ['400.00']);
    });
}));
