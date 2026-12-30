"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-442 (estimate 183 s)
/**
 * BILL-TAKEN-1 on PostgreSQL, through the operations a person's pages use: an
 * order for 10 at CAD 5 takes 7, then 3, is billed 35.00 and 15.00 for exactly
 * that, and never twice: not pressed again, not pressed twice at once, not
 * after goods came back and left again, not beside a bill of the whole line.
 * A draft of goods that came back cannot be issued. The design is the staff
 * Builder's own order with an invoice priced per unit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_billing_world_js_1 = require("../helpers/taken-billing-world.js");
const STOCK = (0, index_js_1.deriveLineStockIds)(`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`);
(0, node_test_1.default)('BILL-TAKEN-1: an order is billed for what its slips took, once', async (t) => {
    // The owner lets a bill name its order, by hand and optional; other order
    // types got the same button in the other ways there are.
    const { patches } = (0, taken_billing_fixture_js_1.recorded)([(0, taken_billing_fixture_js_1.takenOrderChange)()], {
        kind: 'addLink',
        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`,
        target: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
        label: 'Order',
    });
    const authored = (0, taken_billing_fixture_js_1.withOtherRoutes)(patches).authored;
    await (0, taken_billing_world_js_1.withTakenBilling)('bill-taken', authored, async (company) => {
        const { pool, world, scope, invoke, master, customer, work, table, col, link, revision, order, ship, putBack, press, pressPage, pageNotes, editLine, refusal, shown, issue, revenue, ten, } = company;
        const first = await order('Order 1', [ten]);
        let firstSlip = '';
        let firstBill = '';
        await t.test('7 of 10 taken is billed 35.00, once', async () => {
            strict_1.default.equal(await refusal(press(first.id)), 'Nothing new to bill on Order 1.', 'an order that took nothing was billed');
            firstSlip = await ship(first.id);
            const drafted = await press(first.id);
            strict_1.default.deepEqual([drafted.drafted, drafted.withdrawn, drafted.notes], [1, 0, []]);
            firstBill = drafted.documentId;
            strict_1.default.deepEqual(await shown(firstBill), [['7 EA · Order 1/1', '35.00']], 'the bill is not the quantity taken times the price');
            strict_1.default.equal(await refusal(press(first.id)), 'Nothing new to bill on Order 1.');
            await issue(firstBill, '35');
            strict_1.default.equal(await revenue(), '3500');
            strict_1.default.equal(await refusal(press(first.id)), 'Nothing new to bill on Order 1.');
        });
        await t.test('the other 3 are billed 15.00 on their own', async () => {
            await ship(first.id);
            const { documentId } = await press(first.id);
            strict_1.default.notEqual(documentId, firstBill, 'the second shipment joined the first bill');
            strict_1.default.deepEqual(await shown(documentId), [
                ['3 EA · Order 1/2', '15.00'],
            ]);
            await issue(documentId, '15');
            strict_1.default.equal(await revenue(), '5000');
        });
        await t.test('goods that came back and left again wait for the first bill to be voided', async () => {
            await putBack(firstSlip);
            const standing = 'Seal kit on Order 1: 7 EA taken on Order 1/1 is billed on CB-000001, but 7 of it came back. Void CB-000001.';
            for (const time of ['first', 'second'])
                strict_1.default.equal(await refusal(press(first.id)), `${standing} Nothing new to bill on Order 1.`, `the ${time} press does not name the bill of returned goods`);
            strict_1.default.deepEqual(await pageNotes(first.id), [
                'Line 1 · Sample: 10 EA billed by button, but only 3 EA still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one must be voided.',
            ], 'the page hides that returned goods are still billed');
            await ship(first.id);
            strict_1.default.equal(await refusal(press(first.id)), `${standing} 7 of Seal kit on CB-000001 came back, so no more of this line is billed yet. Void that bill.`);
            await invoke(`${taken_billing_fixture_js_1.BILL}_action_void`, {
                recordId: firstBill,
                expectedRevision: await revision(taken_billing_fixture_js_1.BILL, firstBill),
                arguments: {},
            });
            const { documentId } = await press(first.id);
            strict_1.default.deepEqual(await shown(documentId), [
                ['7 EA · Order 1/3', '35.00'],
            ]);
            await issue(documentId, '35');
            strict_1.default.equal(await revenue(), '5000', 'never 85.00 for 10 at 5');
        });
        await t.test('a draft of goods that came back is not issued; the next press removes it', async () => {
            const two = await order('Order 2', [
                { ...ten, perSlip: '4', quantity: '4', total: '20' },
                { quantity: '2', price: '1.5', total: '3', perSlip: '2' },
            ]);
            const slip = await ship(two.id);
            const { documentId, drafted } = await press(two.id);
            strict_1.default.equal(drafted, 2);
            await putBack(slip);
            strict_1.default.equal(await refusal(issue(documentId, '23')), 'openItem.supplyOverTaken');
            strict_1.default.equal(await revenue(), '5000', 'the books changed');
            const again = await press(two.id);
            strict_1.default.deepEqual([again.drafted, again.withdrawn, await shown(documentId)], [0, 2, []]);
            strict_1.default.match(again.notes.join(' '), /Seal kit taken on Order 2\/1 came back and was taken off its draft bill\./u);
        });
        await t.test('two presses at once draft one bill line; new slips join the open draft', async () => {
            const three = await order('Order 3', [ten]);
            await ship(three.id);
            const pressed = await Promise.allSettled([
                press(three.id),
                press(three.id),
            ]);
            const drafted = pressed.flatMap((p) => p.status === 'fulfilled' ? [p.value] : []);
            strict_1.default.equal(drafted.length, 1, 'both presses drafted a bill');
            await ship(three.id);
            const joined = await press(three.id);
            strict_1.default.equal(joined.documentId, drafted[0].documentId);
            strict_1.default.deepEqual(await shown(joined.documentId), [
                ['3 EA · Order 3/2', '15.00'],
                ['7 EA · Order 3/1', '35.00'],
            ], 'the draft is not what both slips took');
        });
        await t.test('a typed total that is not quantity times price is said, and the price is billed', async () => {
            const four = await order('Order 4', [
                { quantity: '6', price: '1.23', total: '33.06', perSlip: '2.5' },
            ]);
            await ship(four.id);
            const { documentId, notes } = await press(four.id);
            // 2.5 at 1.23 is 3.075: half to even, 3.08.
            strict_1.default.deepEqual(await shown(documentId), [['2.5 EA · Order 4/1', '3.08']], 'the price per unit was not billed');
            strict_1.default.deepEqual(notes, [
                "Seal kit on Order 4: 6 at 1.23 is 7.38, not the line's Charge of 33.06; the price per unit is what is billed.",
            ]);
        });
        await t.test('a line an earlier design billed whole is never billed again by slip', async () => {
            const five = await order('Order 5', [ten]);
            // The row "Bill lines" wrote before this order had the new
            // button: whole line, no quantity (0159).
            await pool.query(`INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,
                 line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id,consume_once,issued_at)
               SELECT tenant_id,environment_id,legal_entity_id,item_id,gen_random_uuid(),1,counterparty_id,currency,supplier,
                 'earlier',$2::jsonb,invocation_id,true,now()
                 FROM platform.open_item_supplied_lines WHERE item_id=$1 LIMIT 1`, [
                firstBill,
                JSON.stringify([
                    {
                        entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`,
                        recordId: five.lines[0],
                        revision: 1,
                    },
                ]),
            ]);
            await ship(five.id);
            strict_1.default.equal(await refusal(press(five.id)), 'Seal kit on Order 5 is already billed in full on CB-000001.', 'the earlier bill was not named');
        });
        await t.test('a typed total that differs is read before Confirm and after it', async () => {
            const eight = await order('Order 8', [{ ...ten, total: '45' }]);
            await ship(eight.id);
            const { review, result } = await pressPage(eight.id);
            strict_1.default.match(review, /data-task-cautions>.*Line 1 · Sample: 10 at 5 is 50\.00, not the line&#39;s Charge of 45\.00; the price per unit is what is billed\..*value="confirm"/su, 'both amounts were not said before Confirm');
            const done = await result();
            strict_1.default.match(done, /: done, with notes</u);
            strict_1.default.match(done, /Seal kit on Order 8: 10 at 5 is 50\.00, not the line&#39;s Charge of 45\.00/u, 'both amounts were not said after the press');
        });
        await t.test('a part taken is billed at the price of that part, never the whole line', async () => {
            const parts = await order('Order 15', [{ ...ten, perSlip: '4' }]);
            await ship(parts.id);
            const { documentId } = await press(parts.id);
            strict_1.default.deepEqual(await shown(documentId), [['4 EA · Order 15/1', '20.00']], '4 of 10 at 5.00 is not billed 20.00');
            await issue(documentId, '20');
            await editLine(parts.lines[0], { batch_size: '6' });
            await ship(parts.id);
            const rest = await press(parts.id);
            strict_1.default.deepEqual(await shown(rest.documentId), [['6 EA · Order 15/2', '30.00']], 'the other 6 are not billed 30.00');
        });
        await t.test('a line that never takes stock is named on every press', async () => {
            const nine = await order('Order 9', [
                ten,
                {
                    quantity: '1',
                    price: '120',
                    total: '120',
                    perSlip: '1',
                    item: work,
                    name: 'Installation',
                },
            ]);
            const said = 'Installation on Order 9, 120.00, does not come from stock and is not billed by this button.';
            await ship(nine.id);
            const { review, result } = await pressPage(nine.id);
            strict_1.default.match(review, /Line 2 · Service, 120\.00, does not come from stock/u, 'the line was not named before Confirm');
            strict_1.default.ok((await result()).includes(said), 'the first press left out the line in silence');
            strict_1.default.equal(await refusal(press(nine.id)), `${said} Nothing new to bill on Order 9.`, 'a later press left out the line in silence');
        });
        await t.test('after an edited line the words say what is billed and what is still to bill', async () => {
            const ten2 = await order('Order 10', [ten]);
            await ship(ten2.id);
            const { documentId } = await press(ten2.id);
            await issue(documentId, '35');
            await editLine(ten2.lines[0], { requested: '12', charge: '60' });
            const text = await refusal(press(ten2.id));
            strict_1.default.match(text, /^Seal kit on Order 10 changed after it was billed\. 35\.00 stays billed on CB-\d+; 5 EA of 12 EA is still to bill, at 5 each, once it is taken\. Nothing new to bill on Order 10\.$/u, 'the words after an edit are not what is billed and still to bill');
            await ship(ten2.id);
            const more = await press(ten2.id);
            strict_1.default.deepEqual(await shown(more.documentId), [
                ['5 EA · Order 10/2', '25.00'],
            ]);
            const rest = /^Seal kit on Order 10 changed after it was billed\. 35\.00 stays billed on CB-\d+; 25\.00 is on the draft customer bill of CAD 25\.00 \(it has no number yet\); nothing more of it is to bill\.$/u;
            strict_1.default.equal(more.notes.length, 1, more.notes.join(' | '));
            strict_1.default.match(more.notes[0], rest, 'the draft of this press is not counted');
            // A person who presses again must not type those 5 by hand.
            for (const time of ['third', 'fourth']) {
                const again = await refusal(press(ten2.id));
                strict_1.default.match(again.replace(' Nothing new to bill on Order 10.', ''), rest, `the ${time} press says goods on a draft are still to bill`);
            }
            await issue(more.documentId, '25');
            strict_1.default.match(await refusal(press(ten2.id)), /60\.00 stays billed on CB-\d+ and CB-\d+; nothing more of it is to bill\./u);
        });
        await t.test('a refused press counts the lines that wait on their draft', async () => {
            const sold = await order('Order 17', [{ ...ten, perSlip: '4' }]);
            await ship(sold.id);
            const four = (await press(sold.id)).documentId;
            strict_1.default.deepEqual(await shown(four), [['4 EA · Order 17/1', '20.00']], 'the bill is not the quantity taken times the price');
            await issue(four, '20');
            await ship(sold.id);
            await press(sold.id);
            await editLine(sold.lines[0], { requested: '14', quote: '-1' });
            const text = await refusal(press(sold.id));
            strict_1.default.match(text, /stays on its open invoice as it was/u);
            strict_1.default.match(text, /20\.00 stays billed on CB-\d+; 20\.00 is on the draft customer bill of CAD 20\.00 \(it has no number yet\); 6 EA of 14 EA is still to bill/u, 'a line that waits on its draft is said to be still to bill');
        });
        // Bill lines on an invoice, the assistant, and a stored button that
        // names no line total: 10 at 5.00 where 45.00 was agreed.
        for (const [kind, route, line] of [
            [taken_billing_fixture_js_1.LISTED, 'added to an existing order type', { total: '45' }],
            [taken_billing_fixture_js_1.ASSISTED, 'drafted by the assistant', { percent: '10' }],
            [taken_billing_fixture_js_1.EARLIER, 'published without a line total', { total: '45' }],
        ])
            await t.test(`a discount is said before and after a press of a button ${route}`, async () => {
                const agreed = await order(`Agreed ${kind}`, [{ quantity: '10', price: '5', perSlip: '7', ...line }], customer, kind);
                await ship(agreed.id, kind);
                const both = '10 at 5 is 50.00, not the line&#39;s Charge of 45.00; the price per unit is what is billed.';
                const { review, result } = await pressPage(agreed.id, kind);
                const before = review.slice(0, review.indexOf('value="confirm"'));
                strict_1.default.ok(before.includes(both), 'both amounts were not said before Confirm');
                const done = await result();
                strict_1.default.ok(done.includes(both), 'both amounts were not said after the press');
                strict_1.default.match(done, /: done, with notes</u);
                const unnamed = '“Bill taken” was set up without a line total to compare with. It bills the quantity taken times Quote; Agreed total and Charge on the same line are not billed. Check each line before you issue.';
                const page = await pageNotes(agreed.id, kind);
                strict_1.default.deepEqual([before, done].map((html) => html.includes(unnamed)), kind === taken_billing_fixture_js_1.EARLIER ? [true, true] : [false, false], 'a button without a line total does not say so');
                strict_1.default.equal(page.includes(unnamed), kind === taken_billing_fixture_js_1.EARLIER);
                await ship(agreed.id, kind);
                const rest = await press(agreed.id, kind);
                strict_1.default.ok(rest.notes.some((n) => n.includes('Charge of 45.00')), 'the second part was billed in silence');
                strict_1.default.deepEqual(await shown(rest.documentId), [
                    [`3 EA · Agreed ${kind}/2`, '15.00'],
                    [`7 EA · Agreed ${kind}/1`, '35.00'],
                ], 'the bill is not the quantity taken times the price');
            });
        await t.test('a total that is always in one currency is compared in it, and said not to be in another', async () => {
            for (const [currency, said] of [
                [
                    'CAD',
                    "10 at 5 is 50.00, not the line's Agreed total of 45.00; the price per unit is what is billed.",
                ],
                [
                    'USD',
                    "the line's Agreed total of 45.00 is in CAD and this record is in USD, so it was not compared; the price per unit is what is billed.",
                ],
            ]) {
                const name = `Fixed ${currency}`;
                const agreed = await order(name, [
                    {
                        quantity: '10',
                        price: '5',
                        total: '50',
                        perSlip: '10',
                        agreed: '45',
                    },
                ], customer, taken_billing_fixture_js_1.EARLIER, currency);
                await ship(agreed.id, taken_billing_fixture_js_1.EARLIER);
                const { review, result } = await pressPage(agreed.id, taken_billing_fixture_js_1.EARLIER);
                const shownText = said.replace(/'/gu, '&#39;');
                strict_1.default.ok(review
                    .slice(0, review.indexOf('value="confirm"'))
                    .includes(`Line 1 · Sample: ${shownText}`), `the ${currency} order's agreed total was not told before Confirm`);
                strict_1.default.ok((await result()).includes(`Seal kit on ${name}: ${shownText}`), `the ${currency} order's agreed total was not told by the press`);
            }
        });
        await t.test('a refused line keeps its draft and its claim; corrected, it is billed once', async () => {
            const two = await order('Order 11', [
                { quantity: '2', price: '1.5', total: '3', perSlip: '2' },
                { quantity: '4', price: '5', total: '20', perSlip: '4' },
            ]);
            await ship(two.id);
            const { documentId } = await press(two.id);
            const before = await shown(documentId);
            await editLine(two.lines[0], { quote: '-1', charge: '-2' });
            await editLine(two.lines[1], { quote: '6', charge: '24' });
            const text = await refusal(press(two.id));
            strict_1.default.match(text, /has a negative amount/u);
            strict_1.default.match(text, /2 lines of Order 11 stay on their open/u);
            strict_1.default.deepEqual(await shown(documentId), before, 'a refused press took a line off its draft');
            await editLine(two.lines[0], { quote: '1.5', charge: '3' });
            const again = await press(two.id);
            strict_1.default.deepEqual([again.drafted, again.withdrawn], [2, 2]);
            strict_1.default.deepEqual(await shown(again.documentId), [
                ['2 EA · Order 11/1', '3.00'],
                ['4 EA · Order 11/1', '24.00'],
            ]);
        });
        await t.test('a draft of a changed slip line is drafted again, as issue would refuse it', async () => {
            const twelve = await order('Order 12', [ten]);
            const slip = await ship(twelve.id);
            await press(twelve.id);
            const line = `${STOCK.slipEntityId.split(':entity.')[1]}_lines`;
            await pool.query(`UPDATE ${table(line)} SET revision=revision+1 WHERE tenant_id=$1 AND ${link(`${line}_parent`)}=$2`, [scope[0], slip]);
            const again = await press(twelve.id).catch((error) => ({
                drafted: error.message,
                withdrawn: 0,
            }));
            strict_1.default.deepEqual([again.drafted, again.withdrawn], [1, 1], 'only the first source of the draft line was compared');
        });
        await t.test('without the right to read slips the press refuses, slips or none', async () => {
            const read = `${STOCK.slipEntityId.replace(':entity.', ':permission.')}_read`;
            const allow = (on) => pool.query(`UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`, [scope[0], read, on]);
            const none = await order('Order 6', [ten]);
            const some = await order('Order 7', [ten]);
            await ship(some.id);
            await allow(false);
            try {
                for (const id of [none.id, some.id])
                    strict_1.default.equal(await refusal(press(id)), 'Billing what was taken needs permission to read its stock slips. Ask whoever manages roles.', 'a person without the slip right was answered');
            }
            finally {
                await allow(true);
            }
            strict_1.default.equal((await press(some.id)).drafted, 1);
        });
        await t.test('a person who may not read bills is not told a bill number', async () => {
            const sold = await order('Order 13', [ten]);
            const slip = await ship(sold.id);
            const { documentId } = await press(sold.id);
            await issue(documentId, '35');
            await putBack(slip);
            const allow = (on) => pool.query(`UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`, [scope[0], `${taken_billing_fixture_js_1.NS}permission.${taken_billing_fixture_js_1.BILL}_read`, on]);
            await allow(false);
            try {
                strict_1.default.equal(await refusal(press(sold.id)), 'Goods billed from this record came back, and their bill still charges for them. Ask someone who may read the lines of this record. Nothing new to bill on Order 13.', 'a bill was named to a person who may not read bills');
            }
            finally {
                await allow(true);
            }
            strict_1.default.match(await refusal(press(sold.id)), /Void CB-\d+/u);
        });
        await t.test('what was taken is told only to a person who may read slip lines', async () => {
            const mixed = await order('Order 14', [
                {
                    quantity: '1',
                    price: '120',
                    total: '120',
                    perSlip: '1',
                    item: work,
                    name: 'Installation',
                },
            ]);
            const read = `${STOCK.slipEntityId.replace(':entity.', ':permission.')}_lines_read`;
            const allow = async (on) => strict_1.default.ok((await pool.query(`UPDATE platform.current_policy_permission_grants
                        SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                      WHERE tenant_id=$1 AND permission_id=$2`, [scope[0], read, on])).rowCount);
            await allow(false);
            try {
                strict_1.default.equal(await refusal(press(mixed.id)), 'A line of this record does not come from stock and is not billed by this button. Ask someone who may read the lines of this record. Nothing new to bill on Order 14.', 'a quantity was told to a person who may not read slip lines');
            }
            finally {
                await allow(true);
            }
        });
        await t.test('a bill typed by hand is named before Confirm and by the press', async () => {
            const buyer = await master('party', { number: 'C-02', name: 'Account B', contact_summary: 'Terms' }, false);
            const sold = await order('Order 16', [ten], buyer);
            await ship(sold.id);
            const typedBill = async (amount, named) => {
                const { recordId } = await world.create(taken_billing_fixture_js_1.BILL, { currency: 'CAD' }, { customer: buyer, ...(named && { order: named }) });
                await world.create(`${taken_billing_fixture_js_1.BILL}_lines`, { line_number: '1', item: 'Seal kits', amount }, { parent: recordId });
                return recordId;
            };
            const issued = await typedBill('35', sold.id);
            await issue(issued, '35');
            const number = (await pool.query(`SELECT ${col(`${taken_billing_fixture_js_1.BILL}_number`)} AS number FROM ${table(taken_billing_fixture_js_1.BILL)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], issued])).rows[0].number;
            await typedBill('12.5');
            // It names another order: not about this one.
            await typedBill('99', first.id);
            const said = (record) => [
                `Check ${number} (35.00 typed by hand) for ${record} before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.`,
                'Check a draft bill (12.50 typed by hand) of the same customer before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.',
            ];
            const { review } = await pressPage(sold.id);
            strict_1.default.ok(!review.includes('99.00'), 'a bill of another order was named');
            for (const sentence of said('this record'))
                strict_1.default.ok(review.includes(sentence), 'the typed bills were not named before Confirm');
            // The amounts add up bill lines: another right than the bill's.
            const allow = (on) => pool.query(`UPDATE platform.current_policy_permission_grants
                    SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
                  WHERE tenant_id=$1 AND permission_id=$2`, [scope[0], `${taken_billing_fixture_js_1.NS}permission.${taken_billing_fixture_js_1.BILL}_lines_read`, on]);
            strict_1.default.ok((await allow(false)).rowCount);
            try {
                const hidden = await pressPage(sold.id);
                const pressed = await press(sold.id);
                for (const [where, text] of [
                    ['before Confirm', hidden.review],
                    ['by the press', pressed.notes.join(' ')],
                ]) {
                    strict_1.default.ok(!text.includes('35.00 typed') && !text.includes('12.50'), `an amount of bill lines was told ${where}`);
                    strict_1.default.ok(text.includes(`Check ${number} (lines typed by hand) for `), `the typed bill was not named ${where}`);
                }
                strict_1.default.deepEqual(await shown(pressed.documentId), [['7 EA · Order 16/1', '35.00']], 'the bill is not the quantity taken times the price');
                await issue(pressed.documentId, '35');
            }
            finally {
                await allow(true);
            }
            await ship(sold.id);
            const done = await (await pressPage(sold.id)).result();
            for (const sentence of said('Order 16'))
                strict_1.default.ok(done.includes(sentence), 'the typed bills were not named by the press');
            strict_1.default.ok(!done.includes('99.00'), 'the press named a bill of another order');
            // Nothing left to bill: nothing to warn about.
            strict_1.default.equal(await refusal(press(sold.id)), 'Nothing new to bill on Order 16.');
        });
        const size = await pool.query('SELECT round((pg_database_size(current_database())+(SELECT sum(size) FROM pg_ls_waldir()))/1048576.0)::text AS mb');
        t.diagnostic(`database and log: ${size.rows[0].mb} MB`);
    });
});
