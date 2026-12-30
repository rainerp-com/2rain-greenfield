"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-436 (estimate 300 s)
/**
 * GREEN-TAG-1, clicked: a rented unit comes back. The same confirmation puts
 * it out of booking and opens one check with the questions of its kind. The
 * check does not let it go while a question that must pass is unanswered or
 * failed. Usable with a note, it is booked and handed over again with a
 * warning, and what failed waits on one repair. Checked again, it is ready.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const returned_unit_js_1 = require("../helpers/returned-unit.js");
const CAUTION = /Loader 1 is marked: Usable with a note\. You can still confirm\./u;
(0, node_test_1.default)('a returned unit is checked, goes out again with a warning, and is checked again', async (t) => {
    await (0, returned_unit_js_1.withReturnedUnits)(t, async (shop) => {
        const { o, mark } = shop;
        const { approver } = await (0, returned_unit_js_1.readyToRent)(shop);
        mark('company, kind, unit and approver');
        const rental = await (0, returned_unit_js_1.rentOut)(shop, approver, 'Rental 1');
        mark('out');
        // 1. One confirmation: back in stock, out of booking, one check.
        await o.visit(rental.address);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Return Fleet unit'), /The same confirmation also opens one Unit checks record, with its lines\. If it cannot be opened, nothing is recorded\./u);
        strict_1.default.ok(!(await o.offers('Return Fleet unit')), 'it can be returned twice');
        // The next hire begins with the first minute after the return.
        const opens = (0, three_in_one_js_1.wall)(1);
        await (0, returned_unit_js_1.unitIs)(o, 'In repair');
        mark('back');
        // 2. The questions of its kind, answered one press each.
        await (0, returned_unit_js_1.openIn)(o, 'Unit checks', 'Rental 1', 'Being checked');
        strict_1.default.deepEqual((await o.table('Answers')).rows.map((row) => row.slice(0, 4)), [
            ['1', 'Brakes hold', 'Yes', 'Open'],
            ['2', 'No oil leaks', 'Yes', 'Open'],
            ['3', 'Paint is clean', 'No', 'Open'],
        ]);
        const check = o.address();
        await (0, returned_unit_js_1.answerLine)(o, 'Brakes hold', 'Pass');
        await (0, returned_unit_js_1.answerLine)(o, 'No oil leaks', 'Fail');
        strict_1.default.match(await (0, returned_unit_js_1.refusedMove)(o, 'Ready'), /Ready is not possible now\. line 2 \(No oil leaks\) is Fail\. Stage must be Pass or Not applicable\. Nothing was changed\./u);
        await o.visit(check);
        await (0, returned_unit_js_1.answerLine)(o, 'No oil leaks', 'Pass after fail');
        await (0, returned_unit_js_1.answerLine)(o, 'Paint is clean', 'Fail');
        mark('answered');
        // 3. Usable with a warning: bookable, and one repair for what failed.
        await o.visit(check);
        await (0, three_in_one_js_1.move)(o, 'Usable with a note');
        await (0, returned_unit_js_1.unitIs)(o, 'Usable with a note');
        await (0, returned_unit_js_1.openIn)(o, 'Jobs', 'Rental 1', 'Open');
        strict_1.default.deepEqual((await o.table('Findings')).rows.map((row) => row.slice(0, 3)), [['1', 'Paint is clean', 'Open']]);
        const second = {
            name: 'Rental 2',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 2', (0, three_in_one_js_1.twoDays)()),
        };
        await (0, three_in_one_js_1.agreeRental)(o, approver, second);
        while ((0, three_in_one_js_1.wall)(0) < opens)
            await new Promise((r) => setTimeout(r, 500));
        await (0, three_in_one_js_1.bookingClockBack)(shop, 0.05, async () => {
            strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Hold Fleet unit', {
                Start: opens,
                End: (0, three_in_one_js_1.wall)(2 * 24 * 60),
                'Which Fleet units': returned_unit_js_1.UNIT,
            }), CAUTION);
            await (0, three_in_one_js_1.task)(o, 'Confirm Fleet unit');
        });
        await o.visit(second.address);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Hand over Fleet unit'), CAUTION);
        mark('out again with a warning');
        // The noted unit comes back the same way, and is ready.
        await o.visit(second.address);
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        await (0, returned_unit_js_1.unitIs)(o, 'In repair');
        await (0, returned_unit_js_1.openIn)(o, 'Unit checks', 'Rental 2', 'Being checked');
        await (0, returned_unit_js_1.answerLine)(o, 'Brakes hold', 'Pass');
        await (0, returned_unit_js_1.answerLine)(o, 'No oil leaks', 'Not applicable');
        await (0, three_in_one_js_1.move)(o, 'Ready');
        await (0, returned_unit_js_1.unitIs)(o, 'Available');
        mark('ready');
    });
});
