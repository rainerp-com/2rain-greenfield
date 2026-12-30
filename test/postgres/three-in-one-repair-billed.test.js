"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-564 (estimate 242 s)
/**
 * HOURS-TO-BILL-1 on the three-in-one company: an invited technician clocks
 * time on a job at a pay rate only the owner sees, the owner bills the job's lines and that time at its selling
 * rate with two presses, nobody typing the charge, and the invoice is paid.
 * What the job's parts cost is `three-in-one-repair.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const three_in_one_repair_js_1 = require("../helpers/three-in-one-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('a repair job is billed for its lines and its clocked time, and paid', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
        const contact = await (0, three_in_one_repair_js_1.repairPeople)(o, false);
        // Sold at CAD 480.00 an hour, so a started quarter hour is CAD 120.00.
        await o.sidebar('Billing rates');
        await o.press('New');
        await o.fill('Name', 'Terry Tech, bench');
        await o.fill('Rate per hour', '480');
        await o.fill('Person', 'Terry Tech');
        await o.press('Save');
        mark('company, item, people and selling rate');
        const { job, technician, technicianPage } = await (0, three_in_one_repair_js_1.jobWithTechnician)(shop, {
            company,
            contact,
        });
        // CAD 36.00 an hour is one cent a second, so the cost can be checked.
        await o.visit(job.address);
        await (0, three_in_one_js_1.task)(o, 'Add a pay rate', {
            Person: 'Terry Tech',
            'From date (YYYY-MM-DD)': '2026-01-01',
            'Rate per hour': '36',
            'Currency (for example CAD)': 'CAD',
        });
        const seconds = await (0, three_in_one_repair_js_1.clockTime)(shop, technician, job.record);
        strict_1.default.ok(seconds < 900, 'more than one started quarter hour');
        strict_1.default.doesNotMatch(await technician.text(), /Customer A|Pay rates|Profit and loss/u);
        mark('job and time');
        // The owner reads what the time cost on the job; the technician does not.
        const table = async (caption) => (await o.tables()).find((one) => one.caption === caption)?.rows;
        await o.visit(job.address);
        const margin = await table('Posted to this record');
        const cost = (seconds / 100).toFixed(2);
        strict_1.default.deepEqual(await table('Labour'), [['CAD', cost]]);
        // Bill the parts and the clocked time, nobody typing the charge.
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        await o.visit(job.address);
        await (0, three_in_one_js_1.task)(o, 'Bill time');
        const invoice = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        strict_1.default.deepEqual(invoice.rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
            ['1100 Accounts receivable', '165.00', ''],
            ['4000 Revenue', '', '165.00'],
        ]);
        const sent = await o.text();
        strict_1.default.match(sent, /Terry Tech, 15 min at CAD 480\.00 an hour, \d{1,2} \w{3} \d{4}/u, 'the invoice does not say whose time, how much and at which rate');
        strict_1.default.doesNotMatch(sent, /36\.00/u, 'the invoice shows the pay rate');
        await o.visit(job.address);
        strict_1.default.match(await o.text(), new RegExp(`${invoice.number} · CAD 165\\.00`, 'u'), 'the job does not count the time it was billed for');
        // One margin: billed 165.00 less what the time cost. No part was taken.
        const spent = Number(cost);
        strict_1.default.deepEqual(await table('Margin'), [
            ['CAD', '165.00', '0.00', cost, cost, (165 - spent).toFixed(2)],
        ]);
        strict_1.default.doesNotMatch(await o.text(), /Invoiced less cost|Margin after labour/u, 'a second margin stands on the job');
        await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 1',
            customer: 'Customer A',
            amount: '165',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, `${invoice.called} · CAD 165.00`, '165.00');
        await o.visit(job.address);
        // Gap R4: the invoiced CAD 165 does not reach the job's own margin.
        strict_1.default.deepEqual(await table('Posted to this record'), margin);
        mark('invoiced and paid');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1050', 'Undeposited funds', '165.00', '0.00'],
            ['4000', 'Revenue', '0.00', '165.00'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            receivable: '0',
            revenue: '-16500',
            undeposited_funds: '16500',
        });
        mark('books agree');
        // The technician's role opens no invoice. Their menu leaves the list out;
        // the list and the invoice's own address both say that it is not theirs.
        await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
        const list = o.address();
        await shop.unwatched(async () => {
            technician.stop();
            for (const address of [list, invoice.address]) {
                await technicianPage.goto(address);
                const shown = await technicianPage.locator('body').innerText();
                strict_1.default.doesNotMatch(shown, /INV-0|165\.00/u, 'the technician was shown the invoices');
                strict_1.default.match(shown, /You may not open [^.]+\. Ask who gives out roles here\./u);
            }
        }, false);
    }, { worker: true });
});
