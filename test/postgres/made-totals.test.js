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
// postgres-suite: postgres-435 (estimate 130 s)
/**
 * MADE-PLAN-1, part 3, on PostgreSQL: an order of 1,000.00 is billed 600.00 by
 * its button, then the rest. The totals read the records that this very order's
 * buttons made: not those of another order, not a draft, not a voided one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const made_totals_fixture_js_1 = require("../helpers/made-totals-fixture.js");
const many_makers_world_js_1 = require("../helpers/many-makers-world.js");
const shared = (0, many_makers_world_js_1.sharedManyMakers)('made-totals', (0, made_totals_fixture_js_1.madeTotalsDesign)());
let w;
(0, node_test_1.before)(async () => {
    w = await shared.open();
});
(0, node_test_1.after)(() => shared.close());
const read = async (id) => {
    const { values } = await w.world.read('custom_work_order', id);
    return [made_totals_fixture_js_1.WHOLE_AMOUNT, made_totals_fixture_js_1.BILLED, made_totals_fixture_js_1.LEFT].map((f) => Number(values[f]).toFixed(2));
};
const raised = async (id) => String((await w.world.read('custom_work_order', id)).values[made_totals_fixture_js_1.RAISED]);
(0, node_test_1.default)('billed so far and left, through drafts, issues and a void', async () => {
    const order = await w.order('A', [['6', '100']], []);
    const other = await w.order('B', [['3', '50']], []);
    await w.pressed('hours', other.id);
    await w.issue((await w.invoices('B'))[0].id, '150.00');
    strict_1.default.deepEqual(await read(order.id), ['600.00', '0.00', '600.00']);
    await w.pressed('hours', order.id);
    strict_1.default.deepEqual(await read(order.id), ['600.00', '0.00', '600.00'], 'a draft invoice counts as billed');
    const [first] = await w.invoices('A');
    await w.issue(first.id, '600.00');
    // The rest of the order: 4 x 100.00.
    await w.world.create('custom_work_order_hours', { line_number: '2', work: 'A work 2', worked: '4', rate: '100' }, { parent: order.id });
    strict_1.default.deepEqual(await read(order.id), ['1000.00', '600.00', '400.00']);
    await w.pressed('hours', order.id);
    strict_1.default.deepEqual(await read(order.id), ['1000.00', '600.00', '400.00']);
    const second = (await w.invoices('A')).find((i) => i.id !== first.id);
    await w.issue(second.id, '400.00');
    strict_1.default.deepEqual(await read(order.id), ['1000.00', '1000.00', '0.00']);
    await w.voidInvoice(second.id);
    strict_1.default.deepEqual(await read(order.id), ['1000.00', '600.00', '400.00'], 'a voided invoice still counts as billed');
    strict_1.default.deepEqual(await read(other.id), ['150.00', '150.00', '0.00']);
});
(0, node_test_1.default)('the records a button raised are counted, those of this record alone', async () => {
    const order = await w.order('C', [['1', '10']], []);
    const other = await w.order('D', [['1', '10']], []);
    await w.pressed('requestHours', other.id);
    strict_1.default.equal(await raised(order.id), '0');
    await w.pressed('requestHours', order.id);
    strict_1.default.equal(await raised(order.id), '1');
    // One typed by hand that names the order was not made by its button.
    await w.world.create('custom_supply_request', { name: 'By hand' }, { work_order: order.id });
    strict_1.default.equal(await raised(order.id), '1');
    const [mine] = (await w.requests(order.id)).filter((r) => r.lines.length);
    await w.dropRequest(mine.id);
    strict_1.default.equal(await raised(order.id), '0', 'a removed record is counted');
});
(0, node_test_1.default)('who may not read the invoices is told so, never a smaller figure', async () => {
    const order = await w.order('E', [['1', '10']], []);
    await w.pressed('hours', order.id);
    await w.issue((await w.invoices('E'))[0].id, '10.00');
    for (const type of ['invoice', 'invoice_lines'])
        await w.without(`northstar.app:permission.custom_${type}_read`, async () => {
            const record = await w.world.read('custom_work_order', order.id);
            for (const id of [made_totals_fixture_js_1.BILLED, made_totals_fixture_js_1.LEFT]) {
                strict_1.default.ok(record.withheldFieldIds?.includes(id), `${id} is told without the right to read ${type}`);
                strict_1.default.equal(record.values[id] ?? null, null);
            }
            strict_1.default.equal(Number(record.values[made_totals_fixture_js_1.WHOLE_AMOUNT]), 10);
        });
    strict_1.default.deepEqual(await read(order.id), ['10.00', '10.00', '0.00']);
});
