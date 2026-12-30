"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-392 (estimate 311 s)
/**
 * COST-MANY-1 on the THREE-IN-ONE-1 company, the repair half: a job shows
 * what it was invoiced less what it cost (gap R4), and the unit it repaired,
 * which collects cost beside it (gap R5), shows the job as a linked record.
 * `three-in-one-profit-rental` adds the rental of the same unit. The records'
 * costs add up to the account, and reading posts nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const UNIT = 'Loader 1';
/** The rows of one named table on the page. */
const rowsOf = async (o, caption) => (await o.tables()).find((table) => table.caption === caption)?.rows;
(0, node_test_1.default)('a job shows its own profit, and the unit it repaired shows it too', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, ['job']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.buyTogether)(o, 'Lot 1', [
            { item: 'Seal kit', quantity: '10', cost: '2.5' },
            { item: 'Compact loader', quantity: '1', cost: '5000' },
        ]);
        await (0, three_in_one_js_1.newFleetUnit)(o, UNIT, 'Compact loader');
        mark('company, stock and unit');
        const job = await (0, three_in_one_js_1.newJob)(o, {
            name: 'Job 1',
            customer: 'Customer A',
            parts: '3',
            charge: '45',
            unit: UNIT,
        });
        await (0, three_in_one_js_1.takeParts)(o, o, job.address, {
            quantity: '3',
            value: 'CAD -7.50',
        });
        await o.visit(job.address);
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        mark('repaired and billed');
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        const moves = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        const figures = async (address) => {
            await o.visit(address);
            return {
                invoiced: await rowsOf(o, 'Invoiced from this record'),
                margin: (await rowsOf(o, 'Margin'))?.[0]?.at(-1),
            };
        };
        strict_1.default.deepEqual(await figures(job.address), { invoiced: [['CAD', '45.00', '0.00', '7.50']], margin: '37.50' }, 'the job does not show its own profit');
        await o.sidebar('Fleet units');
        await o.open(UNIT);
        strict_1.default.deepEqual(await rowsOf(o, 'This record and the records linked to it'), [
            ['This record', 'CAD', '0.00', '0.00', '0.00'],
            ['Jobs (1)', 'CAD', '45.00', '7.50', '37.50'],
            ['Rental orders (0)', 'CAD', '0.00', '0.00', '0.00'],
            ['Together', 'CAD', '45.00', '7.50', '37.50'],
        ], 'the unit does not show the job that repaired it');
        mark('profit read on two pages');
        // The records' costs add up to the account, and reading posted nothing.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1100', 'Accounts receivable', '45.00', '0.00'],
            ['1200', 'Inventory', '5017.50', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5025.00'],
            ['4000', 'Revenue', '0.00', '45.00'],
            ['5000', 'Cost of sales', '7.50', '0.00'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), net);
        strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), moves);
        mark('books and stock agree');
    }, { costs: true });
});
