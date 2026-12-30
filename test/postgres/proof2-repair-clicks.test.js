"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-363 (estimate 325 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S1 h, S18, S21, S34 and S36 as they are clicked:
 * the owner is told of an invoice typed by hand before the yes, and a
 * technician, signed in with a role of their own, works on the job but finds
 * no button that bills, reopens or cancels it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_repair_js_1 = require("../helpers/proof-repair.js");
const proof2_repair_staff_js_1 = require("../helpers/proof2-repair-staff.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('repair jobs, clicked by an owner and a technician', {
    timeout: 1_500_000,
}, (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    const { o } = shop;
    await (0, proof_repair_js_1.openWorkshop)(shop, [['Oil filter', '20', '7.5']]);
    // Before the day's work: signing in is counted by address and minute.
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const company = o.record();
    await (0, three_in_one_js_1.newParty)(o, 'W-02', 'Toni Tech');
    await o.sidebar('Customers and suppliers');
    await o.open('Toni Tech');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    let theirs;
    /** How many buttons or links say this on the technician's page, those
     * behind its "More" menu too. */
    const offered = (name) => theirs
        .locator('main')
        .locator('button, a')
        .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
        .count();
    const toni = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Toni Tech',
        role: proof2_repair_staff_js_1.WORKSHOP_TECHNICIAN.name,
        company,
        contact,
        onPage: (their) => (theirs = their),
    });
    const day = (0, proof_repair_js_1.repairDay)(shop, o, 'Pilot owner');
    const job = await day.job('Pump', [(0, proof_repair_js_1.FILTER)('3')]);
    const other = await day.job('Second', [(0, proof_repair_js_1.FILTER)('1')]);
    await t.test('S1 h the review names the invoice typed by hand, before the yes', async () => {
        await day.take(job);
        const typed = await day.typed('Pump, by hand', '54.00');
        await o.visit(job);
        await o.press('Bill what was taken');
        await o.press('Review Bill what was taken');
        const review = await o.text();
        strict_1.default.match(review, new RegExp(`Check ${typed.number} .*typed by hand.* of the same customer before you issue`, 'u'));
        strict_1.default.match(review, /Confirm Bill what was taken/u);
        strict_1.default.equal(await day.drafts(), 0, 'drafted before the yes');
    });
    await t.test('S21 a second clock is refused and says where the first one runs', async () => {
        await day.clockIn(job);
        await o.visit(other);
        await o.press('Clock in as Pilot owner');
        await o.press('Review Clock in as Pilot owner');
        await o.press('Confirm Clock in as Pilot owner');
        strict_1.default.match(await o.text(), /is clocked in to Pump since .*\. Clock out there first\./u);
        await day.clockOut(job);
    });
    await t.test('S34, S36 a technician completes a job and finds no button that bills, reopens or cancels', async () => {
        await toni.visit(other);
        strict_1.default.equal(await offered('Complete'), 1);
        await (0, three_in_one_js_1.move)(toni, 'Complete');
        await toni.visit(other);
        for (const button of [
            'Reopen',
            'Cancel',
            'Close completed',
            'Bill what was taken',
            'Bill time',
            'Add a pay rate',
        ])
            strict_1.default.equal(await offered(button), 0, `${button} is offered`);
        await o.visit(other);
        await (0, three_in_one_js_1.move)(o, 'Reopen');
        strict_1.default.match(await o.text(), /Reopen complete\./u);
    });
}, { worker: true, initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)(proof2_repair_staff_js_1.STAFFED_STEPS) }));
