"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-449 (estimate 295 s)
/**
 * LINE-HOST-1 on the configured company: a job whose work lines take stock,
 * can book a unit and have a clock of their own beside the job's clock. The
 * invited technician opens one work line from the job, clocks in there, then
 * clocks on the job itself; the job shows both, each once, and still closes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const three_in_one_repair_js_1 = require("../helpers/three-in-one-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('a technician clocks on one work line of a job that takes stock, and the job shows those hours beside its own', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['job']);
        const contact = await (0, three_in_one_repair_js_1.repairPeople)(o, true);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Seal kit',
            quantity: '10',
            cost: '2.5',
        });
        const { job, technician } = await (0, three_in_one_repair_js_1.jobWithTechnician)(shop, {
            company,
            contact,
        });
        mark('company, job and technician');
        // The line, by its "Open line", at the technician's own computer.
        await technician.open('Open line');
        strict_1.default.equal(await technician.heading(), 'Replace the seals');
        const line = technician.record();
        strict_1.default.notEqual(line, job.record);
        const address = technician.address();
        // Long enough on the line for the hours to read more than 0.00.
        for (const [place, seconds] of [
            [address, 20],
            [job.address, 2],
        ]) {
            await technician.visit(place);
            await (0, three_in_one_js_1.task)(technician, 'Clock in as Terry Tech');
            await new Promise((resolve) => setTimeout(resolve, seconds * 1_000));
            await technician.visit(place);
            await (0, three_in_one_js_1.task)(technician, 'Clock out as Terry Tech');
        }
        const entries = (await (0, owner_clicks_repair_js_1.clockedEntries)(f)).map(({ entry }) => entry);
        strict_1.default.deepEqual(entries.map((entry) => entry.record_id).sort(), [line, job.record].sort());
        mark('clocked on the line and on the job');
        // The hours of the line stand on the job; its own time stays its own.
        const seconds = Number(entries.find((entry) => entry.record_id === line).seconds);
        const hours = (Math.round((seconds / 3600) * 100) / 100).toFixed(2);
        strict_1.default.notEqual(hours, '0.00');
        const hoursOnLines = `Hours on work lines ${hours} · Removed lines are not counted.`;
        for (const person of [o, technician]) {
            await person.visit(job.address);
            strict_1.default.ok((await person.text()).includes(hoursOnLines), `${hoursOnLines} is not in: ${await person.text()}`);
        }
        // The same line still gives its parts, and the owner can book on it.
        await (0, three_in_one_js_1.takeParts)(o, technician, job.address, {
            quantity: '3',
            value: 'CAD -7.50',
        });
        await o.visit(job.address);
        await o.open('Open line');
        strict_1.default.ok(await o.offers('Hold Spare unit'));
        await o.visit(job.address);
        await (0, three_in_one_js_1.move)(o, 'Close');
        strict_1.default.ok((await o.text()).includes(hoursOnLines));
        mark('parts taken and closed');
    }, { worker: true, steps: three_in_one_setup_js_1.LINE_STEPS });
});
