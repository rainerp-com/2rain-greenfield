"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-9 (estimate 900 s)
/**
 * SEVERAL-UNITS-1, slices 2a and 2b on PostgreSQL: one press for an order with
 * several units, through the product alone. What is left out is named, a line
 * that goes takes its charge with it, and the customer stays once a unit is
 * billed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const docgen_invoiced_guard_js_1 = require("../../packages/postgres-provider/src/docgen-invoiced-guard.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const several_units_ahead_js_1 = require("../helpers/several-units-ahead.js");
const several_units_run_js_1 = require("../helpers/several-units-run.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NINE = '2027-06-01T09:00';
(0, node_test_1.default)('one order, one bill', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('several-units-bills', several_units_js_1.OPEN_STEPS, async (w) => {
        const s = await (0, several_units_js_1.openOrders)(w);
        const { alder, ordered, cents, invoicesOf, generate } = s;
        await w.clock('2027-05-31T09:00');
        const first = await ordered([NINE, '2027-06-04T09:00'], [NINE, '2027-06-06T09:00'], ['2027-06-20T09:00', '2027-06-25T09:00']);
        const [a, b, c] = first.units;
        await s.prices(a.line);
        await t.test('a hand-over taken back: its line comes off, the others stay', async () => {
            // Put right today, by the real clock: stock is not recorded backwards.
            const hour = (n) => (0, proof_hire_price_js_1.wall)(Date.now() + n * proof_world_js_1.HOUR);
            await w.clock(Date.now() - 2 * proof_world_js_1.HOUR);
            const o = await ordered([hour(-1), hour(240)], [hour(-1), hour(240)]);
            const [x, y] = o.units;
            await w.clock(Date.now());
            await x.out();
            await w.clock(Date.now());
            await y.out();
            await w.clock(Date.now());
            await x.back();
            strict_1.default.equal(await generate(o.id), 'succeeded');
            strict_1.default.deepEqual([await cents(x.line), await cents(y.line)], [['9000'], []]);
            await w.clock(Date.now());
            await s.neverOut(x.line);
            await w.clock(Date.now());
            await y.back();
            strict_1.default.equal(await generate(o.id), 'succeeded');
            strict_1.default.deepEqual(await cents(x.line), []);
            strict_1.default.equal((await cents(y.line)).length, 1);
            strict_1.default.match(await s.preview(o.id), /Left out: Unit 1.*never handed over/u);
            const [invoice] = await invoicesOf(y.line);
            strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, (0, proof_hire_price_js_1.wall)(Date.now()).slice(0, 10)), 'succeeded');
        });
        await t.test('a unit not handed over is named, and holds up nobody', async () => {
            await w.clock(NINE);
            await a.out();
            await b.out();
            await w.clock('2027-06-04T09:00');
            await a.back();
            const shown = await s.preview(first.id);
            strict_1.default.match(shown, /Total CAD 270\.00/u);
            strict_1.default.match(shown, /Left out: Unit 3\. It is not handed over yet\./u);
            strict_1.default.match(shown, /Unit 1, M-11 \| Unit rate \| 2027-06-01/u);
            strict_1.default.equal(await generate(first.id), 'succeeded');
            strict_1.default.deepEqual([await cents(a.line), await cents(b.line), await cents(c.line)], [['27000'], [], []]);
            const [invoice] = await invoicesOf(a.line);
            strict_1.default.deepEqual(await s.said(invoice), [
                'Unit 1, M-11, 1 to 4 June 2027. 3 days, counted from the hand-over on 1 Jun, 09:00: 3 x daily rate 90.00. = 270.00',
            ]);
        });
        await t.test('the order shows one sum, each line its own', async () => {
            await w.clock('2027-06-06T09:00');
            await b.back();
            const whole = await s.soFar(several_units_js_1.ORDER, first.id);
            strict_1.default.ok(whole.status === 'charge', JSON.stringify(whole));
            strict_1.default.deepEqual([whole.total, whole.billed, whole.unbilled], ['720.00', '270.00', '450.00']);
            strict_1.default.match(String(whole.waits), /Left out: Unit 3\./u);
            const line = await s.soFar(several_units_js_1.UNIT, b.line);
            strict_1.default.ok(line.status === 'charge' && line.unbilled === '450.00');
            strict_1.default.match(await w.page(several_units_js_1.ORDER, first.id), /720\.00/u);
            const row = await s.soFar(several_units_js_1.ORDER, first.id, true);
            strict_1.default.ok(row.status === 'charge');
            strict_1.default.deepEqual([row.unbilled, row.due?.drafts.map((d) => d.cents)], ['450.00', ['27000']]);
        });
        await t.test('a removed line takes its charge with it', async () => {
            strict_1.default.equal(await generate(first.id), 'succeeded');
            const [invoice, ...more] = await invoicesOf(a.line, b.line);
            strict_1.default.equal(more.length, 0);
            const words = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.chargesSoFar.removalWords(view, {
                entityId: `northstar.app:entity.${several_units_js_1.UNIT}`,
                recordId: a.line,
                company: agent_world_js_1.COMPANY,
            }));
            strict_1.default.match(String(words), /CAD 270\.00\. That charge is taken off/u);
            strict_1.default.equal(await a.remove(), 'succeeded');
            strict_1.default.deepEqual(await cents(b.line), ['45000']);
            strict_1.default.equal((await s.said(invoice)).length, 1);
            strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, '2027-06-06'), 'succeeded');
        });
        await t.test('one on an issued invoice stays', async () => {
            strict_1.default.match(await b.remove(), /This line cannot be archived: it is on issued order invoice OI-/u);
        });
        await t.test('the customer stays once a unit is billed', async () => {
            // Customize gives nobody a button for it; the writer that sets a link
            // asks this same check.
            const { host, port, database } = w.pool.options;
            const runtime = new pg_1.default.Pool({
                host,
                port,
                database,
                user: 'north_star_runtime',
            });
            const to = (id) => w.app.runtime.entry.run(MANAGER, async (view) => {
                const storage = await (0, charge_so_far_js_1.storageOf)(runtime, view);
                const { surface, operation, query } = view.projections;
                return (0, request_context_js_1.withTrustedRequestTransaction)(runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, docgen_invoiced_guard_js_1.requireCollectedUnchanged)(client, storage, {
                    surface: surface.payload,
                    operation: operation.payload,
                    query: query.payload,
                }, {
                    effectKind: 'setRelationEffect',
                    entityId: `northstar.app:entity.${several_units_js_1.ORDER}`,
                    recordId: id,
                    company: () => Promise.resolve(agent_world_js_1.COMPANY),
                    columns: () => ({}),
                    relations: {},
                    linkSet: (0, proof_names_js_1.relation)(`${several_units_js_1.ORDER}_customer`),
                    stage: undefined,
                    label: () => 'Customer',
                    mayOpen: () => Promise.resolve(false),
                }, (_code, message) => new Error(message))));
            });
            await strict_1.default.rejects(to(first.id), /“Customer” cannot change: a part of this record is billed to this customer already\. Make a new record/u);
            const other = await s.order(alder, 'Not billed yet');
            await to(other.id);
            await runtime.end();
        });
        await t.test('many hands and many days', (own) => (0, several_units_run_js_1.unitRun)(own, w, s));
    });
});
(0, node_test_1.default)('time billed ahead: one unit back early gets its own days back', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('several-units-ahead', several_units_js_1.AHEAD_STEPS, several_units_ahead_js_1.unitAhead));
