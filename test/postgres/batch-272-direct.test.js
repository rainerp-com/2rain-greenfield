"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-567 (estimate 240 s)
/**
 * BATCH-272, the second join: the supplier delivers straight to the customer
 * (DROP-SHIP-1) and bills it with tax (SALES-TAX-T7A). Tax that is claimed back
 * is no cost: the job costs 80.00 before and after, and nothing is on the shelf.
 * Tax that is not claimed back is one (TAX-IN-COST-1).
 * Invented: tax A 10 % claimed back, tax B 4 % not.
 *
 * | step                          | to be billed | owed   | tax A | cost  |
 * | delivered at 80.00            |        80.00 |        |       | 80.00 |
 * | billed, 80.00 and tax A 8.00  |         0.00 |  88.00 |  8.00 | 80.00 |
 * | the bill is taken back        |        80.00 |   0.00 |  0.00 | 80.00 |
 * | billed with tax B 3.20 too    |         0.00 |  91.20 |  8.00 | 83.20 |
 * | that bill is taken back       |        80.00 |   0.00 |  0.00 | 80.00 |
 * | the delivery is taken back    |         0.00 |   0.00 |  0.00 |  0.00 |
 *
 * And the customer's side: delivered at 80.00, billed at 120.00 with both taxes,
 * 12.00 and 4.80: owed 136.80, income 120.00, cost 80.00, so 40.00 is earned.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
(0, node_test_1.default)('BATCH-272: tax on the bill for a direct delivery', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('batch-272-direct', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.changed)((0, part_for_record_books_js_1.withBills)((0, direct_delivery_designs_js_1.withDirect)()), {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.BILL),
    }), 'batch-272-direct', connection, pool);
    try {
        const { ledger, drafted } = await (0, direct_delivery_world_js_1.directBooks)(w, pool);
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(pool, w.scope);
        await taxes.account('1300', [supplier_tax_world_js_1.TAX_A]);
        await taxes.account('1310', [supplier_tax_world_js_1.TAX_B]);
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        const item = await w.item('CRATE');
        const job = await d.job('Job 1', [[item, '1', true]]);
        const order = await w.order('Order 1', [
            { item, quantity: '1', for: job.lines[0], rate: '80' },
        ]);
        const truck = await w.arrival('Truck 1', order.recordId, [
            { item, quantity: '1', origin: order.lines[0], cost: '80' },
        ]);
        await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, truck));
        const delivered = { 2100: '-80.00', 5000: '80.00' };
        const nonZero = async () => Object.fromEntries(Object.entries(await ledger()).filter(([, net]) => Number(net)));
        strict_1.default.deepEqual(await nonZero(), delivered);
        const [arrived] = await w.linesOf(part_for_record_designs_js_1.ARRIVAL, truck);
        const bill = (code) => drafted(part_for_record_books_js_1.BILL, {
            description: 'Goods',
            billed: '1',
            price: '80',
            unit: 'EA',
            tax_code: code,
        }, { request: order.lines[0], delivery: arrived, product: item }, '80');
        const issue = `${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.BILL}_action_issue`;
        const taken = async (recordId) => w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.BILL}_action_void`, {
            recordId,
            expectedRevision: (await w.world.read(part_for_record_books_js_1.BILL, recordId)).revision,
            arguments: {},
        }));
        // TAX-IN-COST-1: tax B, 4 % of 80.00, is a cost of the goods, and
        // they are at the customer: the job costs 83.20.
        const both = await bill('BOTH');
        await w.posted(issue, both);
        strict_1.default.deepEqual(await nonZero(), { 1300: '8.00', 2000: '-91.20', 5000: '83.20' }, 'the tax that is not claimed back is no cost of what was delivered');
        strict_1.default.equal(await d.cost(job.recordId), '83.20');
        strict_1.default.equal(await d.onHand(item), 0);
        strict_1.default.deepEqual(await (0, direct_delivery_world_js_1.stockDifference)(w, pool), [
            { difference: '0', first: null },
        ]);
        await taken(both);
        strict_1.default.deepEqual(await nonZero(), delivered, 'not back to the cent');
        strict_1.default.equal(await d.cost(job.recordId), '80.00');
        const good = await bill('ONLY-A');
        await w.posted(issue, good);
        strict_1.default.deepEqual(await nonZero(), { 1300: '8.00', 2000: '-88.00', 5000: '80.00' }, 'the tax became a cost, or the delivery was not cleared');
        strict_1.default.equal(await d.cost(job.recordId), '80.00');
        strict_1.default.equal(await d.onHand(item), 0);
        strict_1.default.deepEqual(await (0, direct_delivery_world_js_1.stockDifference)(w, pool), [
            { difference: '0', first: null },
        ]);
        // Both taken back, the later one first.
        await taken(good);
        strict_1.default.deepEqual(await nonZero(), delivered, 'not back to the cent');
        await d.confirm(direct_delivery_world_js_1.SEND_BACK, await d.review(direct_delivery_world_js_1.SEND_BACK, await w.sendBack(truck, [order.lines[0]], ['1'])));
        strict_1.default.deepEqual(await nonZero(), {});
        strict_1.default.equal(await d.cost(job.recordId), '0.00');
        strict_1.default.equal(await d.onHand(item), 0);
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
(0, node_test_1.default)('BATCH-272: tax on what the customer pays for a direct delivery', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('batch-272-direct-sold', async ({ connection, pool }) => {
    const sold = (0, direct_delivery_designs_js_1.withBilledLines)();
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.changed)((0, part_for_record_books_js_1.withBills)((0, part_for_record_designs_js_1.changed)(sold, (0, direct_delivery_designs_js_1.directChange)(sold))), {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, part_for_record_designs_js_1.entity)(direct_delivery_designs_js_1.CUSTOMER_BILL),
    }), 'batch-272-direct-sold', connection, pool);
    try {
        const { ledger } = await (0, direct_delivery_world_js_1.directBooks)(w, pool);
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(pool, w.scope);
        await taxes.account('2300', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        await taxes.account('2310', [supplier_tax_world_js_1.TAX_B], 'tax_payable');
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool, '120');
        const item = await w.item('CRATE');
        const job = await d.job('Job 1', [[item, '1', true]]);
        const order = await w.order('Order 1', [
            { item, quantity: '1', for: job.lines[0], rate: '80' },
        ]);
        const truck = await w.arrival('Truck 1', order.recordId, [
            { item, quantity: '1', origin: order.lines[0], cost: '80' },
        ]);
        await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, truck));
        w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_${direct_delivery_designs_js_1.CUSTOMER_BILL.replace('custom_', '')}_generate`, {
            recordId: job.recordId,
            expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, job.recordId))
                .revision,
        }));
        const { rows: [bill], } = await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(direct_delivery_designs_js_1.CUSTOMER_BILL)).name}
              WHERE archived_at IS NULL`);
        await d.change(direct_delivery_designs_js_1.CUSTOMER_BILL, bill.id, {
            [`${part_for_record_designs_js_1.ns}field.${direct_delivery_designs_js_1.CUSTOMER_BILL}_document_date`]: (0, part_for_record_designs_js_1.companyDay)(),
        });
        const [line] = await w.linesOf(direct_delivery_designs_js_1.CUSTOMER_BILL, bill.id);
        await d.change(`${direct_delivery_designs_js_1.CUSTOMER_BILL}_lines`, line, {
            [`${part_for_record_designs_js_1.ns}field.${direct_delivery_designs_js_1.CUSTOMER_BILL}_lines_tax_code`]: 'BOTH',
        });
        await w.posted(`${part_for_record_designs_js_1.ns}operation.${direct_delivery_designs_js_1.CUSTOMER_BILL}_action_issue`, bill.id);
        strict_1.default.deepEqual(await ledger(), {
            1100: '136.80',
            1200: '0.00',
            2100: '-80.00',
            2300: '-12.00',
            2310: '-4.80',
            4000: '-120.00',
            5000: '80.00',
        });
        strict_1.default.equal(await d.cost(job.recordId), '80.00');
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
