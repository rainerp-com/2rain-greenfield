"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-432 (estimate 300 s)
/**
 * ROLE-CHOICES-1, by clicking: a technician whose role reads no receipt, order
 * or bill is stopped at the parts. The owner gives the same role with three
 * boxes: it sees items and locations and takes stock without seeing its cost.
 * Then the technician takes the parts onto the job and puts them back, and no
 * page they were sent holds what they cost: not the review, the slip, its
 * history or its print. The role is changed back: the open page takes nothing
 * more. (Ticking the boxes by clicking: owner-clicks-role-boxes.)
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const role_choices_journey_js_1 = require("../helpers/role-choices-journey.js");
const three_in_one_repair_js_1 = require("../helpers/three-in-one-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const COST_READS = /^(?:inventory_movement|goods_receipt|purchase_order|vendor_bill)/u;
const PLAIN = {
    name: three_in_one_setup_js_1.TECHNICIAN_ROLE.name,
    permissions: [
        ...three_in_one_setup_js_1.TECHNICIAN_ROLE.permissions.filter((label) => !COST_READS.test(label) && !/^(?:item|location) read$/u.test(label)),
        'Put work lines back on Jobs',
        'Jobs work lines return read',
    ],
};
const TICKED = {
    name: 'Parts technician',
    permissions: PLAIN.permissions,
    ticks: ['items', 'locations', 'takeStock'],
};
/** Three at 21.37, and one of them. */
const AMOUNTS = /21\.37|64\.11/u;
(0, node_test_1.default)('a technician takes parts and puts them back, and never sees what they cost', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['job', 'jobBack']);
        const contact = await (0, three_in_one_repair_js_1.repairPeople)(o, true);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Seal kit',
            quantity: '10',
            cost: '21.37',
        });
        const job = await (0, three_in_one_js_1.newJob)(o, {
            name: 'Job 1',
            customer: 'Customer A',
            parts: '3',
            charge: '45',
        });
        mark('company, parts and job');
        let sent = [];
        let staffPage;
        const technician = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Terry Tech',
            role: PLAIN.name,
            company,
            contact,
            onPage: (theirs) => {
                staffPage = theirs;
                sent = (0, role_choices_journey_js_1.everythingSent)(theirs);
            },
        });
        await technician.home();
        const nothingOfCost = () => {
            strict_1.default.ok(sent.length > 0);
            for (const html of sent)
                strict_1.default.doesNotMatch(html, AMOUNTS, 'a cost was sent');
        };
        const before = async (when) => {
            await technician.visit(job.address);
            const text = await technician.text();
            strict_1.default.match(text, /not shown to you/u, when);
            strict_1.default.doesNotMatch(text, /Seal kit|North depot/u, when);
        };
        await before('without a tick');
        const staffId = (await f.pool.query("SELECT principal_id AS id FROM platform.staff_accounts WHERE display_name = 'Terry Tech'")).rows[0].id;
        const give = (name) => shop.unwatched(async () => {
            await (0, owner_clicks_repair_js_1.giveRole)(page, f, {
                staffId,
                person: 'Terry Tech',
                company,
                role: name,
            });
            await o.home();
        });
        await give(TICKED.name);
        mark('role with the boxes given');
        await technician.visit(job.address);
        strict_1.default.match(await technician.text(), /Seal kit/u);
        await (0, three_in_one_js_1.task)(technician, 'Take work lines from stock');
        await technician.press('Open work lines slip');
        const slip = technician.address();
        await technician.press('Take from stock');
        const review = await technician.preview();
        strict_1.default.deepEqual(review.rows[0]?.slice(0, 3), [
            'Seal kit (PART-AX19)',
            'North depot (NORTH)',
            '3',
        ]);
        strict_1.default.equal(review.rows[0]?.at(-1), 'Recorded, not shown to you');
        await technician.press('Confirm Take from stock');
        strict_1.default.match(await technician.text(), /Take from stock complete\./u);
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '7',
            owed: '0',
            value: 'CAD 149.59',
        });
        nothingOfCost();
        mark('taken');
        await technician.visit(slip);
        await (0, three_in_one_js_1.task)(technician, 'Prepare return');
        await technician.press('Open return');
        await technician.press('Put back in stock');
        strict_1.default.equal((await technician.preview()).rows[0]?.at(-1), 'Recorded, not shown to you');
        await technician.press('Confirm Put back in stock');
        strict_1.default.match(await technician.text(), /Put back in stock complete\./u);
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '10',
            owed: '3',
            value: 'CAD 213.70',
        });
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-21370',
            cost_of_sales: '0',
            inventory_asset: '21370',
        });
        mark('put back');
        // Everywhere else they may go: the item, the job, the slip.
        await technician.sidebar('Items');
        await technician.open('PART-AX19');
        strict_1.default.match(await technician.text(), /Standard cost.*not shown to you/u);
        await technician.visit(job.address);
        await technician.visit(slip);
        await staffPage.goto(`${slip}&print=document`);
        nothingOfCost();
        // The boxes are gone while the next slip lies open for the press.
        await technician.visit(job.address);
        await (0, three_in_one_js_1.task)(technician, 'Take work lines from stock');
        // The job shows two slips now: the first, taken, and this one.
        const first = new URL(slip).searchParams.get('record');
        const links = staffPage.getByRole('link', {
            name: 'Open work lines slip',
        });
        const next = (await links.evaluateAll((all) => all.map((link) => link.href))).filter((href) => new URL(href).searchParams.get('record') !== first);
        strict_1.default.equal(next.length, 1);
        await technician.visit(next[0]);
        await technician.press('Take from stock');
        await technician.preview();
        await give(PLAIN.name);
        await technician.pressRefused('Confirm Take from stock');
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Seal kit')).onHand, '10');
        nothingOfCost();
        mark('taken away');
    }, {
        worker: true,
        initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)([
            ...three_in_one_setup_js_1.STEPS.map((step) => step.name === `Staff role ${PLAIN.name}` ? (0, three_in_one_setup_js_1.role)(PLAIN) : step),
            (0, three_in_one_setup_js_1.role)(TICKED),
        ]),
    });
});
