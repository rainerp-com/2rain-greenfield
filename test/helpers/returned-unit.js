"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withReturnedUnits = exports.QUESTIONS = exports.KIND = exports.UNIT = void 0;
exports.newKind = newKind;
exports.readyToRent = readyToRent;
exports.rentOut = rentOut;
exports.answerLine = answerLine;
exports.refusedMove = refusedMove;
exports.openIn = openIn;
exports.unitIs = unitIs;
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const three_in_one_js_1 = require("./three-in-one.js");
exports.UNIT = 'Loader 1';
exports.KIND = 'Compact loaders';
/** The question, and whether the unit may go out without a good answer. */
exports.QUESTIONS = [
    ['Brakes hold', true],
    ['No oil leaks', true],
    ['Paint is clean', false],
];
const withReturnedUnits = (t, run) => (0, three_in_one_js_1.withThreeInOne)(t, run, { worker: true, initial: returned_unit_setup_js_1.returnedUnitInitial });
exports.withReturnedUnits = withReturnedUnits;
async function newKind(o) {
    await o.sidebar('Unit kinds');
    await o.press('New');
    await o.fill('Name', exports.KIND);
    for (const [index, [question, must]] of exports.QUESTIONS.entries()) {
        if (index)
            await o.press('Add line');
        const line = `Line ${String(index + 1)} `;
        await o.fill(line + 'question', question);
        await o.fill(line + 'must pass', must ? 'Yes' : 'No');
    }
    await o.press('Save draft');
}
/** The company, a kind with its questions, one unit of it in stock and the
 * person who approves rentals. */
async function readyToRent(shop, takes = []) {
    const { o } = shop;
    const company = await (0, three_in_one_js_1.setUpCompany)(shop, takes);
    await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
    await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
    await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
    await (0, three_in_one_js_1.buy)(o, {
        name: 'Lot 1',
        item: 'Compact loader',
        quantity: '1',
        cost: '5000',
    });
    await newKind(o);
    await (0, three_in_one_js_1.newFleetUnit)(o, exports.UNIT, 'Compact loader', false, { Kind: exports.KIND });
    const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Alex Approver',
        role: three_in_one_setup_js_1.APPROVER_ROLE.name,
        company,
    });
    await approver.home();
    return { company, approver };
}
/** A rental agreed, booked and handed over at once. */
async function rentOut(shop, approver, name) {
    const { o } = shop;
    const agreed = (0, three_in_one_js_1.twoDays)();
    const rental = { name, address: await (0, three_in_one_js_1.quoteRental)(o, name, agreed) };
    await (0, three_in_one_js_1.agreeRental)(o, approver, rental);
    await (0, three_in_one_js_1.bookSinceEarlier)(shop, exports.UNIT, rental.address, agreed[1]);
    await (0, three_in_one_js_1.handOver)(o, rental.address);
    return rental;
}
/** One Task on the chosen line of the record on screen. */
async function answerLine(o, line, answer) {
    await o.openRow(line, 'Select');
    await (0, three_in_one_js_1.task)(o, answer);
}
/** A refused move of the record on screen, and what the page said. */
async function refusedMove(o, label) {
    await o.press(label);
    await o.refused(() => o.press('Confirm ' + label));
    return o.text();
}
/** The page of the one record of `list` in that stage. */
async function openIn(o, list, name, stage) {
    await o.sidebar(list);
    await o.openRow(name, stage);
    return o.text();
}
async function unitIs(o, stage) {
    await o.sidebar('Fleet units');
    await o.openRow(exports.UNIT, stage);
}
