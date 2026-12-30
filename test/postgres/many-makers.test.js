"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-461 (estimate 195 s)
/**
 * MANY-MAKERS-1 (a) on PostgreSQL: a work order bills its Hours by one button
 * and its Costs by another, onto one type of invoice, and raises a supply
 * request from each. 3 hours at 90.00 are 270.00; the costs are 40.00 and
 * 15.50. Whatever the order of the presses, every line is billed once.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const many_makers_world_js_1 = require("../helpers/many-makers-world.js");
const HOURS = [['3', '90']];
const COSTS = ['40', '15.5'];
const all = (name) => [
    [`${name} cost 1`, '40.00'],
    [`${name} cost 2`, '15.50'],
    [`${name} work 1`, '270.00'],
];
const shared = (0, many_makers_world_js_1.sharedManyMakers)('many-makers');
let w;
(0, node_test_1.before)(async () => {
    w = await shared.open();
});
(0, node_test_1.after)(() => shared.close());
(0, node_test_1.default)('either order puts all on one draft, once', async () => {
    for (const [name, one, two] of [
        ['A', 'hours', 'costs'],
        ['B', 'costs', 'hours'],
    ]) {
        const order = await w.order(name, HOURS, COSTS);
        await w.pressed(one, order.id);
        await w.pressed(two, order.id);
        strict_1.default.deepEqual(await w.shown(name), [['draft', ...all(name)]]);
        for (const again of [one, two])
            strict_1.default.match(await w.refusal(w.pressed(again, order.id)), /Nothing new to bill/u);
        strict_1.default.deepEqual(await w.shown(name), [['draft', ...all(name)]]);
    }
});
(0, node_test_1.default)('after the first bill is issued the second table gets its own', async () => {
    const before = BigInt(await w.revenue());
    const order = await w.order('C', HOURS, COSTS);
    await w.pressed('hours', order.id);
    await w.issue((await w.invoices('C'))[0].id, '270.00');
    await w.pressed('costs', order.id);
    const [first, second] = await w.invoices('C');
    strict_1.default.deepEqual(first.lines, [['C work 1', '270.00']]);
    strict_1.default.deepEqual(second.lines, all('C').slice(0, 2));
    await w.issue(second.id, '55.50');
    strict_1.default.equal(BigInt(await w.revenue()) - before, 32550n);
    for (const again of ['hours', 'costs'])
        strict_1.default.match(await w.refusal(w.pressed(again, order.id)), /Nothing new to bill/u);
    // Undo: voiding the hours' bill frees the hours, and only them.
    await w.voidInvoice(first.id);
    strict_1.default.match(await w.refusal(w.pressed('costs', order.id)), /Nothing new to bill/u);
    await w.pressed('hours', order.id);
    const third = (await w.invoices('C')).filter((i) => i.state === 'draft');
    strict_1.default.deepEqual(third.map(({ lines }) => lines), [[['C work 1', '270.00']]]);
    strict_1.default.equal(BigInt(await w.revenue()) - before, 5550n);
});
(0, node_test_1.default)('one button never takes the other one’s lines off', async () => {
    const order = await w.order('D', HOURS, COSTS);
    await w.pressed('hours', order.id);
    await w.pressed('costs', order.id);
    await w.edit('work_order_costs', order.costs[0], { amount: '41' });
    await w.archive('work_order_costs', order.costs[1]);
    strict_1.default.match(await w.refusal(w.pressed('hours', order.id)), /Nothing new to bill/u);
    strict_1.default.deepEqual(await w.shown('D'), [['draft', ...all('D')]]);
    await w.pressed('costs', order.id);
    strict_1.default.deepEqual(await w.shown('D'), [
        ['draft', ['D cost 1', '41.00'], ['D work 1', '270.00']],
    ]);
});
(0, node_test_1.default)('the same press twice, and both buttons at once', async () => {
    const order = await w.order('E', HOURS, COSTS);
    const key = (0, node_crypto_1.randomUUID)();
    const at = await w.revision('work_order', order.id);
    const twice = await Promise.allSettled([
        w.pressed('hours', order.id, key, at),
        w.pressed('hours', order.id, key, at),
        w.pressed('hours', order.id, (0, node_crypto_1.randomUUID)(), at),
        w.pressed('costs', order.id, (0, node_crypto_1.randomUUID)(), at),
        w.pressed('costs', order.id, (0, node_crypto_1.randomUUID)(), at),
    ]);
    strict_1.default.ok(twice.some(({ status }) => status === 'fulfilled'));
    // One that met the other's locks is pressed again by its person.
    for (const button of ['hours', 'costs'])
        await w.refusal(w.pressed(button, order.id));
    const lines = (await w.invoices('E')).flatMap((i) => i.lines);
    strict_1.default.deepEqual(lines.sort(([a], [b]) => a.localeCompare(b)), all('E'));
});
(0, node_test_1.default)('one line never stands on two types of invoice, and a removed draft frees it', async () => {
    const before = BigInt(await w.revenue());
    const order = await w.order('J', HOURS, COSTS);
    await w.pressed('hours', order.id);
    strict_1.default.match(await w.refusal(w.pressed('finalHours', order.id)), /J work 1 on J is already billed on the draft invoice of CAD 270\.00 \(it has no number yet\), so it is not billed here\. Nothing new to bill on J\./u);
    const [draft] = await w.invoices('J');
    await w.issue(draft.id, '270.00');
    strict_1.default.match(await w.refusal(w.pressed('finalHours', order.id)), /J work 1 on J is already billed on FN-\d+, so it is not billed here\./u);
    strict_1.default.deepEqual(await w.shown('J', 'final_invoice'), []);
    await w.voidInvoice(draft.id);
    await w.pressed('finalHours', order.id);
    const [last] = await w.invoices('J', 'final_invoice');
    strict_1.default.deepEqual(last.lines, [['J work 1', '270.00']]);
    await w.issue(last.id, '270.00', 'final_invoice');
    strict_1.default.match(await w.refusal(w.pressed('hours', order.id)), /already billed on FF-\d+/u);
    strict_1.default.equal(BigInt(await w.revenue()) - before, 27000n);
    // A draft a person threw away holds nothing.
    const other = await w.order('K', HOURS, []);
    await w.pressed('hours', other.id);
    await w.dropInvoice((await w.invoices('K'))[0].id);
    await w.pressed('finalHours', other.id);
    strict_1.default.deepEqual(await w.shown('K', 'final_invoice'), [
        ['draft', ['K work 1', '270.00']],
    ]);
    strict_1.default.deepEqual(await w.shown('K'), []);
});
(0, node_test_1.default)('both types at once: the database lets one of them have the line', async () => {
    // Both have read that nobody bills it when the database is asked.
    const order = await w.order('S', HOURS, []);
    const at = await w.revision('work_order', order.id);
    const pressed = await w.heldAt(`northstar.openitem.origin:${w.scope[0]}:${w.scope[1]}:${order.hours[0]}`, 2, () => ['hours', 'finalHours'].map((button) => w.pressed(button, order.id, (0, node_crypto_1.randomUUID)(), at)));
    strict_1.default.deepEqual(pressed.map(({ status }) => status).sort(), ['fulfilled', 'rejected'], 'one line was billed on two types of invoice');
    const lost = pressed.find(({ status }) => status === 'rejected');
    strict_1.default.match(String(lost.reason), /This line is already billed on another bill\. Press the button again: it says which one\./u);
    for (const name of ['L', 'M', 'N']) {
        const order = await w.order(name, HOURS, []);
        const at = await w.revision('work_order', order.id);
        await Promise.allSettled(['hours', 'finalHours'].map((button) => w.pressed(button, order.id, (0, node_crypto_1.randomUUID)(), at)));
        const lines = [
            ...(await w.invoices(name)),
            ...(await w.invoices(name, 'final_invoice')),
        ].flatMap((i) => i.lines);
        strict_1.default.deepEqual(lines, [[`${name} work 1`, '270.00']]);
    }
    strict_1.default.deepEqual(await w.billedTwice(), []);
});
(0, node_test_1.default)('a line that stood twice before stays, is listed, and is named', async () => {
    const order = await w.order('O', HOURS, []);
    await w.pressed('hours', order.id);
    const [draft] = await w.invoices('O');
    await w.issue(draft.id, '270.00');
    await w.pretendBilledAgain(order.hours[0]);
    strict_1.default.deepEqual(await w.billedTwice(), [order.hours[0], order.hours[0]]);
    strict_1.default.match(await w.refusal(w.pressed('hours', order.id)), /O work 1 on O is billed twice: here and on .*\. Void or remove one of them\./u);
    strict_1.default.deepEqual(await w.shown('O'), [['open', ['O work 1', '270.00']]]);
});
(0, node_test_1.default)('two buttons pressed together share one draft', async () => {
    const order = await w.order('T', HOURS, COSTS);
    const at = await w.revision('work_order', order.id);
    const pressed = await w.heldAt(w.keyOf('northstar.docgen.draft', 'northstar.app:entity.custom_work_order', 'northstar.app:entity.custom_invoice', order.id), 2, () => ['hours', 'costs'].map((button) => w.pressed(button, order.id, (0, node_crypto_1.randomUUID)(), at)));
    strict_1.default.ok(pressed.every(({ status }) => status === 'fulfilled'));
    strict_1.default.deepEqual(await w.shown('T'), [['draft', ...all('T')]]);
    for (const name of ['P', 'Q', 'R']) {
        const order = await w.order(name, HOURS, COSTS);
        const at = await w.revision('work_order', order.id);
        await Promise.all(['hours', 'costs'].map((button) => w.pressed(button, order.id, (0, node_crypto_1.randomUUID)(), at)));
        strict_1.default.deepEqual(await w.shown(name), [['draft', ...all(name)]]);
    }
});
(0, node_test_1.default)('a request from each table, each once', async () => {
    const order = await w.order('F', HOURS, COSTS);
    const lines = async () => (await w.requests(order.id)).map((r) => r.lines);
    const help = [['F work 1'], ['F cost 1', 'F cost 2']];
    await w.pressed('requestHours', order.id);
    await w.pressed('requestCosts', order.id);
    strict_1.default.deepEqual(await lines(), help);
    for (const again of ['requestHours', 'requestCosts'])
        strict_1.default.match(await w.refusal(w.pressed(again, order.id)), /this record already raised one/u);
    // Taking one away frees that button alone; a restore takes it back.
    const [first] = await w.requests(order.id);
    await w.dropRequest(first.id);
    strict_1.default.match(await w.refusal(w.pressed('requestCosts', order.id)), /this record already raised one/u);
    await w.archive('supply_request', first.id, true);
    strict_1.default.match(await w.refusal(w.pressed('requestHours', order.id)), /this record already raised one/u);
    await w.dropRequest(first.id);
    await w.pressed('requestHours', order.id);
    strict_1.default.notEqual(await w.refusal(w.archive('supply_request', first.id, true)), 'accepted');
    strict_1.default.deepEqual((await lines()).sort(), [...help].sort());
});
(0, node_test_1.default)('two people press one raise at once: one record', async () => {
    const order = await w.order('G', HOURS, COSTS);
    const at = await w.revision('work_order', order.id);
    const pressed = await Promise.allSettled(['requestCosts', 'requestCosts', 'requestHours'].map((button) => w.pressed(button, order.id, (0, node_crypto_1.randomUUID)(), at)));
    strict_1.default.equal(pressed.filter(({ status }) => status === 'fulfilled').length, 2);
    strict_1.default.equal((await w.requests(order.id)).length, 2);
});
(0, node_test_1.default)('a button that copied no lines, declared again with lines, raises nothing more', async () => {
    const order = await w.order('U', HOURS, COSTS);
    await w.pressed('requestHours', order.id);
    // As the button without lines wrote it, under the same ID.
    await w.rewriting('docgen_raised_records', (client) => client.query("UPDATE platform.docgen_raised_records SET source_table='' WHERE source_record_id=$1", [order.id]));
    for (const button of ['requestHours', 'requestCosts'])
        strict_1.default.match(await w.refusal(w.pressed(button, order.id)), /this record already raised one/u, 'a record was raised once more from the same one');
    strict_1.default.equal((await w.requests(order.id)).length, 1);
});
(0, node_test_1.default)('of two drafts of one line from before, the first is issued and the second is not', async () => {
    const before = BigInt(await w.revenue());
    const one = await w.onTwoDrafts('V');
    strict_1.default.equal((await w.billedTwice([one.order.hours[0]])).length, 2);
    await w.issue(one.first, '270.00');
    strict_1.default.match(await w.refusal(w.issue(one.second, '270.00', 'final_invoice')), /“V work 1” is already billed on FN-\d+\. Void that bill first, or remove this draft and use .* again: it bills the rest\./u);
    // Both at the same moment: the second reads the first.
    const two = await w.onTwoDrafts('W');
    const issued = await w.heldAt(`northstar.openitem.origin:${w.scope[0]}:${w.scope[1]}:${two.order.hours[0]}`, 2, () => [
        w.issue(two.first, '270.00'),
        w.issue(two.second, '270.00', 'final_invoice'),
    ]);
    strict_1.default.deepEqual(issued.map(({ status }) => status).sort(), ['fulfilled', 'rejected'], 'one line was issued on two bills');
    strict_1.default.equal(BigInt(await w.revenue()) - before, 54000n);
});
(0, node_test_1.default)('a press costs what it reads, not what was ever billed', async (t) => {
    const timed = async (name) => {
        const order = await w.order(name, HOURS, COSTS);
        const began = performance.now();
        await w.pressed('hours', order.id);
        await w.pressed('costs', order.id);
        return { order, took: performance.now() - began };
    };
    const few = await timed('X');
    await w.billedLongAgo(few.order.hours[0], 50_000);
    const many = await timed('Y');
    t.diagnostic(`two presses: ${few.took.toFixed(0)} ms, with 50,000 billed lines ${many.took.toFixed(0)} ms`);
    strict_1.default.ok(many.took < few.took * 3 + 1000, 'the press reads every old bill');
});
(0, node_test_1.default)('a record raised before the table was kept counts for its own button', async () => {
    const order = await w.order('H', HOURS, COSTS);
    await w.pressed('requestHours', order.id);
    await w.pool.query('ALTER TABLE platform.docgen_raised_records DISABLE TRIGGER ALL');
    const older = await w.pool.query('UPDATE platform.docgen_raised_records SET source_table=NULL WHERE source_record_id=$1', [order.id]);
    await w.pool.query('ALTER TABLE platform.docgen_raised_records ENABLE TRIGGER ALL');
    strict_1.default.equal(older.rowCount, 1);
    strict_1.default.match(await w.refusal(w.pressed('requestHours', order.id)), /this record already raised one/u);
    await w.pressed('requestCosts', order.id);
    strict_1.default.equal((await w.requests(order.id)).length, 2);
    // Its button is gone: nobody can tell, so nothing is raised again.
    await w.pool.query('ALTER TABLE platform.docgen_raised_records DISABLE TRIGGER ALL');
    const lost = await w.order('I', HOURS, COSTS);
    await w.pressed('requestHours', lost.id);
    await w.pool.query(`UPDATE platform.docgen_raised_records SET source_table=NULL, operation_id='northstar.app:operation.custom_gone'
            WHERE source_record_id=$1`, [lost.id]);
    await w.pool.query('ALTER TABLE platform.docgen_raised_records ENABLE TRIGGER ALL');
    strict_1.default.match(await w.refusal(w.pressed('requestCosts', lost.id)), /this record already raised one/u);
});
