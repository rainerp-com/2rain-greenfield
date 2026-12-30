"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openedFillsDays = openedFillsDays;
/**
 * OPENED-FILLS-1: the days of `opened-fills.test.ts`, each press as its page
 * sends it. Hires, pumps and checks are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const happened_world_js_1 = require("./happened-world.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_world_js_1 = require("./proof-world.js");
async function openedFillsDays(t, w) {
    await w.books();
    const y = await (0, proof_hire_stock_js_1.stocked)(w);
    const alder = await w.party('Alder');
    const today = (0, proof_hire_price_js_1.later)(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    /** Hours of their own for each test, so no pump is taken twice. */
    let week = 0;
    const hired = async () => {
        week += 1;
        const starts = (0, proof_hire_price_js_1.later)(today, week * 7);
        await w.clock(starts);
        const hire = await y.hire(alder, starts, (0, proof_hire_price_js_1.later)(starts, 2));
        await hire.move('agree');
        return hire;
    };
    /** The checks of one hire, and the pump each one's page names. */
    const checks = async (hire) => {
        const of = (await w.world.read(proof_hire_stock_js_1.HIRE, hire)).values[(0, proof_world_js_1.field)(`${proof_hire_stock_js_1.HIRE}_name`)];
        const rows = (await w.world.list(`${proof_world_js_1.N}query.${proof_hire_stock_js_1.CHECK}_list`)).filter(({ values }) => values[(0, proof_world_js_1.field)(`${proof_hire_stock_js_1.CHECK}_name`)] === of);
        return Promise.all(rows.map(async ({ recordId }) => {
            const page = await w.page(proof_hire_stock_js_1.CHECK, recordId);
            strict_1.default.ok(page.includes(`Hire ${String(of)}`), page);
            return { id: recordId, pump: / Pump (P-\d)/u.exec(page)?.[1] ?? null };
        }));
    };
    const pumps = async (hire) => (await checks(hire)).map(({ pump }) => pump).toSorted();
    await t.test('agreed and held: none; confirmed: one, with its hire and its pump; the same press again: still one', async () => {
        const hire = await hired();
        await hire.hold(y.p1);
        strict_1.default.deepEqual(await checks(hire.id), []);
        const input = await w.onRecord(proof_hire_stock_js_1.HIRE, hire.id, hire.now());
        const idempotencyKey = (0, node_crypto_1.randomUUID)();
        for (let n = 0; n < 2; n += 1)
            strict_1.default.equal((await w.world.invoke(`${proof_hire_stock_js_1.HIRE}_pump_confirm`, input, {
                idempotencyKey,
            })).outcome, 'succeeded');
        const [check, ...more] = await checks(hire.id);
        strict_1.default.deepEqual([check.pump, more.length], ['P-1', 0]);
        strict_1.default.equal(await w.state(proof_hire_stock_js_1.CHECK, check.id), 'new');
    });
    await t.test('cancelled later, the check stays as it is; the next booking has its own', async () => {
        const hire = await hired();
        await hire.hold(y.p1);
        await hire.confirm();
        const [first] = await checks(hire.id);
        await w.edit(proof_hire_stock_js_1.CHECK, first.id, { note: 'Hose is worn' });
        await hire.cancel();
        strict_1.default.deepEqual(await pumps(hire.id), ['P-1']);
        await hire.hold(y.p2);
        await hire.confirm();
        strict_1.default.deepEqual(await pumps(hire.id), ['P-1', 'P-2']);
        const { values } = await w.world.read(proof_hire_stock_js_1.CHECK, first.id);
        strict_1.default.equal(values[(0, proof_world_js_1.field)(`${proof_hire_stock_js_1.CHECK}_note`)], 'Hose is worn');
        await hire.cancel();
    });
    await t.test('exchanged before the hand-over: as the approver read, no check for the other one; the Return opens its own', async () => {
        const hire = await hired();
        await hire.hold(y.p1);
        await hire.confirm();
        await hire.exchange(y.p2);
        strict_1.default.deepEqual(await pumps(hire.id), ['P-1']);
        await hire.out();
        strict_1.default.equal(await y.pieces(), '2/1');
        // Out and back at one instant would have no order in the stock.
        await w.clock((0, proof_hire_price_js_1.later)(today, week * 7 + 1));
        await hire.back();
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.deepEqual(await pumps(hire.id), ['P-1', 'P-2']);
        strict_1.default.equal(await w.state(proof_hire_stock_js_1.PUMP, y.p1), 'available');
        strict_1.default.equal(await w.state(proof_hire_stock_js_1.PUMP, y.p2), 'in_check');
    });
    await t.test('who may not add a check confirms nothing', async () => {
        const hire = await hired();
        await hire.hold(y.p3);
        const right = (on) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
              WHERE permission_id = ANY($1)`, [
            w.authored().operations
                .filter((op) => op.operationId === `${proof_world_js_1.N}operation.${proof_hire_stock_js_1.CHECK}_create`)
                .map((op) => op.permission.targetId),
        ]);
        await right(false);
        try {
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(hire.confirm()), /Confirm Pump was not recorded, because it also opens a Checks record and that was refused\. You need permission to add one\. Nothing was changed\./u);
        }
        finally {
            await right(true);
        }
        strict_1.default.deepEqual(await checks(hire.id), []);
        // Still only held: the same step goes through now.
        await hire.confirm();
        strict_1.default.deepEqual(await pumps(hire.id), ['P-3']);
    });
    await t.test('by clicking: the page says before the yes that a check is opened', async () => {
        const hire = await hired();
        await hire.hold(y.p3);
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(w.app.baseUrl);
        try {
            await page.goto(w.urlOf(proof_hire_stock_js_1.HIRE, hire.id).href);
            await o.press('Confirm Pump');
            await o.press('Review Confirm Pump');
            strict_1.default.match(await o.text(), /also opens one Checks record/u);
            strict_1.default.deepEqual(await checks(hire.id), []);
            await o.press('Confirm Confirm Pump');
            strict_1.default.match(await o.text(), /Confirm Pump: done/u);
            strict_1.default.deepEqual(await pumps(hire.id), ['P-3']);
        }
        finally {
            await close();
        }
    });
    await t.test('a yes/no starts as the customer’s, may be typed over, and stays', async () => {
        const said = async (id) => {
            const { values } = await w.world.read(proof_hire_stock_js_1.HIRE, id);
            return ['', '_looked_up', '_comes_from'].map((more) => values[(0, proof_world_js_1.field)(`${proof_hire_stock_js_1.HIRE}_pays_cash${more}`)] ?? null);
        };
        const pays = async (answer) => w.press('party_update', {
            ...(await w.onRecord('party', alder)),
            patch: { [(0, proof_world_js_1.field)('custom_party_pays_cash')]: answer },
        });
        const from = 'Pays cash of Customer';
        await pays(true);
        const yes = (await hired()).id;
        strict_1.default.deepEqual(await said(yes), [true, true, from]);
        await w.edit(proof_hire_stock_js_1.HIRE, yes, { pays_cash: false });
        strict_1.default.deepEqual(await said(yes), [false, true, `Typed over: ${from}`]);
        await pays(false);
        strict_1.default.deepEqual(await said(yes), [false, true, `Typed over: ${from}`]);
        strict_1.default.deepEqual(await said((await hired()).id), [false, false, from]);
        await pays(null);
        strict_1.default.equal((await said((await hired()).id))[0], null);
    });
}
