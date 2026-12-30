"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.repairPeople = repairPeople;
exports.jobWithTechnician = jobWithTechnician;
exports.clockTime = clockTime;
/**
 * HOURS-TO-BILL-1: the two repair journeys (parts at cost; time billed and
 * paid) start alike, each in its own copy of the configured company: a job and
 * a technician invited to their own computer.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const three_in_one_js_1 = require("./three-in-one.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
/** The people and the one part; the technician's own contact record. */
async function repairPeople(o, supplier) {
    await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
    if (supplier)
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
    await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
    await (0, three_in_one_js_1.newParty)(o, 'W-01', 'Terry Tech');
    await o.sidebar('Customers and suppliers');
    await o.open('Terry Tech');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    return contact;
}
/** The job, open, and the technician at their own computer, on its page. */
async function jobWithTechnician(shop, { company, contact }) {
    const job = await (0, three_in_one_js_1.newJob)(shop.o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
    });
    let technicianPage;
    const technician = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Terry Tech',
        role: three_in_one_setup_js_1.TECHNICIAN_ROLE.name,
        company,
        contact,
        onPage: (page) => (technicianPage = page),
    });
    await technician.home();
    await technician.sidebar('Jobs');
    await technician.open('Job 1');
    return { job, technician, technicianPage };
}
/** The technician clocks a few seconds on the job on screen. */
async function clockTime({ f }, technician, job) {
    await (0, three_in_one_js_1.task)(technician, 'Clock in as Terry Tech');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await (0, three_in_one_js_1.task)(technician, 'Clock out as Terry Tech', {
        Note: 'Fitted three new seals.',
    });
    const entries = await (0, owner_clicks_repair_js_1.clockedEntries)(f);
    strict_1.default.equal(entries.length, 1);
    const entry = entries[0].entry;
    strict_1.default.deepEqual([entries[0].person, entry.record_id, entry.state], ['Terry Tech', job, 'closed']);
    const seconds = Number(entry.seconds);
    strict_1.default.ok(seconds >= 2, 'the clock did not run');
    return seconds;
}
