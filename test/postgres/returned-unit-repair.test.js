"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-218 (estimate 416 s)
/**
 * GREEN-TAG-1, clicked: a returned unit that is not usable. The outcome opens
 * one repair with what failed and the unit stays blocked. A technician finds
 * the part, takes it from stock at cost and clocks time; the repair does not
 * finish while the part is not taken, the clock runs or a re-check is open.
 * Finished, the unit is bookable and its cost stands on the repair.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const returned_unit_js_1 = require("../helpers/returned-unit.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const FINISH = 'Return unit to service';
(0, node_test_1.default)('a unit that is not usable is repaired, and the repair lets it go when its own work is settled', async (t) => {
    await (0, returned_unit_js_1.withReturnedUnits)(t, async (shop) => {
        const { o, mark } = shop;
        const { company, approver } = await (0, returned_unit_js_1.readyToRent)(shop, ['job']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 2',
            item: 'Seal kit',
            quantity: '10',
            cost: '2.5',
        });
        await (0, three_in_one_js_1.newParty)(o, 'T-01', 'Terry Tech');
        await o.sidebar('Customers and suppliers');
        await o.open('Terry Tech');
        const contact = o.record();
        await o.taskWindow('Add role', { Role: 'Worker' });
        const technician = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Terry Tech',
            role: three_in_one_setup_js_1.TECHNICIAN_ROLE.name,
            company,
            contact,
            computer: '127.0.0.4',
        });
        mark('company, unit, part and people');
        const rental = await (0, returned_unit_js_1.rentOut)(shop, approver, 'Rental 1');
        await o.visit(rental.address);
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        await (0, returned_unit_js_1.openIn)(o, 'Unit checks', 'Rental 1', 'Being checked');
        await (0, returned_unit_js_1.answerLine)(o, 'Brakes hold', 'Fail');
        await o.press('Not usable');
        strict_1.default.match(await o.text(), /The same confirmation also opens one Jobs record, with its lines\./u);
        await o.press('Confirm Not usable');
        await (0, returned_unit_js_1.unitIs)(o, 'In repair');
        mark('not usable');
        await (0, returned_unit_js_1.openIn)(o, 'Jobs', 'Rental 1', 'Unit in repair');
        const job = o.address();
        await o.press('Edit');
        await o.press('Add line');
        await o.fill('Line 1 description', 'New seals');
        await o.fill('Line 1 quantity', '2');
        await o.fill('Line 1 charge', '0');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.press('Save draft');
        await o.visit(job);
        strict_1.default.match(await (0, returned_unit_js_1.refusedMove)(o, FINISH), /line 1 \(PART-AX19\) has 2 not taken from stock\./u);
        await (0, three_in_one_js_1.takeParts)(o, technician, job, { quantity: '2', value: 'CAD -5.00' });
        mark('part planned and taken');
        await technician.visit(job);
        await (0, three_in_one_js_1.task)(technician, 'Clock in as Terry Tech');
        await o.visit(job);
        strict_1.default.match(await (0, returned_unit_js_1.refusedMove)(o, FINISH), /Someone is still clocked in on Rental 1\./u);
        await (0, three_in_one_js_1.task)(technician, 'Clock out as Terry Tech', {
            Note: 'Seals fitted.',
        });
        await o.visit(job);
        strict_1.default.match(await (0, returned_unit_js_1.refusedMove)(o, FINISH), /line 1 \(Brakes hold\) is Open\. Stage must be Pass\./u);
        await (0, returned_unit_js_1.unitIs)(o, 'In repair');
        await o.visit(job);
        await (0, returned_unit_js_1.answerLine)(o, 'Brakes hold', 'Pass');
        await (0, three_in_one_js_1.move)(o, FINISH);
        await (0, returned_unit_js_1.unitIs)(o, 'Available');
        mark('finished');
        // The cost stands on the repair; finished work takes no more lines.
        await o.visit(job);
        strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Posted to this record')?.rows, [['CAD', '0.00', '5.00', '0.00', '5.00']]);
        strict_1.default.ok(!(await o.offers('Edit')), 'a finished repair can be edited');
    });
});
