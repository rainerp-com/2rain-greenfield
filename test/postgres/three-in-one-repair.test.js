"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-445 (estimate 296 s)
/**
 * THREE-IN-ONE-1, repair: in its own copy of the configured company, a job
 * takes parts off stock at cost, confirmed by an invited technician, on the
 * signed-in staff pages, by two people. The technician's time, the invoice and
 * the payment are `three-in-one-repair-billed.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_repair_js_1 = require("../helpers/three-in-one-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('the same company runs a repair job with parts at cost, taken by a technician', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['job']);
        const contact = await (0, three_in_one_repair_js_1.repairPeople)(o, true);
        const receipt = await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Seal kit',
            quantity: '10',
            cost: '2.5',
        });
        mark('company, items, people and parts');
        const { job, technician } = await (0, three_in_one_repair_js_1.jobWithTechnician)(shop, {
            company,
            contact,
        });
        const slip = await (0, three_in_one_js_1.takeParts)(o, technician, job.address, {
            quantity: '3',
            value: 'CAD -7.50',
        });
        const page = await technician.text();
        strict_1.default.doesNotMatch(page, /Customer A|Pay rates|Profit and loss/u);
        mark('job, technician and parts');
        // The owner reads what the parts cost on the job.
        await o.visit(job.address);
        strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Posted to this record')?.rows, [['CAD', '0.00', '7.50', '0.00', '7.50']]);
        await (0, three_in_one_js_1.move)(o, 'Close');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '7',
            owed: '0',
            value: 'CAD 17.50',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1200', 'Inventory', '17.50', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '25.00'],
            ['5000', 'Cost of sales', '7.50', '0.00'],
        ]);
        strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), [
            { record: receipt, quantity: '10', value: '25' },
            { record: slip, quantity: '-3', value: '-7.5' },
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-2500',
            cost_of_sales: '750',
            inventory_asset: '1750',
        });
        mark('books and stock agree');
    }, { worker: true });
});
