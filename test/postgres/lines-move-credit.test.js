"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-755 (estimate 200 s)
/**
 * LINES-MOVE-1 on PostgreSQL, with a credit limit and bills: the record that
 * the lines go into is asked as if they were added there. The customer may owe
 * 1,000.00 and has agreed to 950.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_limit_design_js_1 = require("../helpers/credit-limit-design.js");
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const lines_move_change_js_1 = require("../helpers/lines-move-change.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
(0, node_test_1.default)('both records are asked, the limit and the bills too', (t) => (0, credit_limit_world_js_1.withCreditLimit)('lines-move-credit', async (w) => {
    const { move } = (0, lines_mover_js_1.linesMover)(w.runtime, `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_move_${taken_billing_fixture_js_1.ORDER.replace('custom_', '')}_lines_generate`, (id) => w.revision(taken_billing_fixture_js_1.ORDER, id));
    const agreed = async (customer) => (await w.customerPage(customer)).agreed;
    const lines = async (id) => (await w.world.list(`${taken_billing_fixture_js_1.NS}query.${taken_billing_fixture_js_1.ORDER}_lines_list`, {
        parentScope: {
            recordId: id,
            relationId: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_lines_parent`,
        },
    })).length;
    await t.test('101.25 out of a draft into an agreed order: 1,051.25 is refused', async () => {
        const customer = await w.buyer('1000');
        const big = await w.draft('L-1', customer, ['950']);
        strict_1.default.equal(await w.move(big.id), 'accepted');
        const small = await w.draft('L-2', customer, ['101.25', '10']);
        strict_1.default.match(await move(small.id, { lines: [small.lines[0]], into: big.id }), /CAD 51\.25 is over/u, 'a line went past the credit limit into an agreed order');
        strict_1.default.equal(await agreed(customer), '950.00');
        strict_1.default.equal(await lines(small.id), 2);
        // 10.00 fits.
        strict_1.default.equal(await move(small.id, { lines: [small.lines[1]], into: big.id }), 'Moved: 1 line to L-1.');
        strict_1.default.equal(await agreed(customer), '960.00');
    });
    await t.test('between two agreed orders nothing rises: still 950.00', async () => {
        const customer = await w.buyer('950');
        const one = await w.draft('M-1', customer, ['500', '350']);
        const two = await w.draft('M-2', customer, ['100']);
        for (const { id } of [one, two])
            strict_1.default.equal(await w.move(id), 'accepted');
        strict_1.default.equal(await move(one.id, { lines: [one.lines[1]], into: two.id }), 'Moved: 1 line to M-2.');
        strict_1.default.equal(await agreed(customer), '950.00');
        strict_1.default.equal(await move(two.id, { lines: [], into: 'back' }), 'Moved: 1 line to M-1.');
        strict_1.default.equal(await agreed(customer), '950.00');
    });
    await t.test('another customer: no', async () => {
        const [a, b] = [await w.buyer('5000'), await w.buyer('5000')];
        const from = await w.draft('N-1', a, ['10', '20']);
        const other = await w.draft('N-3', b, ['10']);
        strict_1.default.match(await move(from.id, { lines: [from.lines[0]], into: other.id }), /not open for these lines/u, 'a line went to an order of another customer');
    });
    await t.test('another currency: no', async () => {
        const customer = await w.buyer(null);
        const cad = await w.draft('U-1', customer, ['10', '20']);
        const usd = await w.draft('U-2', customer, ['10'], 'USD');
        strict_1.default.match(await move(cad.id, { lines: [cad.lines[0]], into: usd.id }), /not open for these lines/u, 'a line went to an order in another currency');
    });
    await t.test('800.00 of work, 300.00 of it to a second draft bill: no', async () => {
        const customer = await w.buyer(null);
        const sold = await w.draft('I-1', customer, ['500', '300']);
        strict_1.default.equal(await w.move(sold.id), 'accepted');
        await w.ship(sold.id);
        const { documentId } = await w.press(sold.id);
        const second = await w.world.create(taken_billing_fixture_js_1.BILL, { name: 'I-2', currency: 'CAD', document_date: w.today }, { customer });
        const bills = (0, lines_mover_js_1.linesMover)(w.runtime, `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.BILL}_move_${taken_billing_fixture_js_1.BILL.replace('custom_', '')}_lines_generate`, (id) => w.revision(taken_billing_fixture_js_1.BILL, id));
        const [, smaller] = await w.billLines(documentId);
        strict_1.default.match(await bills.move(documentId, {
            lines: [smaller.id],
            into: second.recordId,
        }), /it is on a bill or a draft of one\. Nothing was moved\./u, 'a drafted line went to a second bill, to be billed twice');
        await w.issue(documentId, '800');
    });
    await t.test('on a draft of a bill, billed, or into a billed order: no', async () => {
        const customer = await w.buyer(null);
        const sold = await w.draft('B-1', customer, ['60', '40']);
        strict_1.default.equal(await w.move(sold.id), 'accepted');
        const free = await w.draft('B-2', customer, ['5']);
        strict_1.default.equal(await w.move(free.id), 'accepted');
        await w.ship(sold.id);
        const { documentId } = await w.press(sold.id);
        const choice = { lines: [sold.lines[0]], into: free.id };
        strict_1.default.match(await move(sold.id, choice), /it is on a bill or a draft of one\. Nothing was moved\./u, 'a line on a draft of a bill was moved');
        await w.issue(documentId, '100');
        strict_1.default.match(await move(sold.id, choice), /it is on a bill or a draft of one\. Nothing was moved\./u);
        strict_1.default.equal(await lines(free.id), 1);
    });
}, [
    ...credit_limit_design_js_1.letThroughParts,
    (0, credit_limit_design_js_1.creditRule)(),
    {
        kind: 'extendLifecycle',
        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
        states: [],
        transitions: [],
        editableIn: ['Open'],
    },
    (authored) => (0, lines_move_change_js_1.moveChange)(authored, `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`, `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_lines_parent`),
    (authored) => (0, lines_move_change_js_1.moveChange)(authored, `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`, `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.BILL}_lines_parent`),
]));
