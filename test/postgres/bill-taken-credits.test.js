"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-489 (estimate 210 s)
/**
 * BILL-TAKEN-1, round 3, on PostgreSQL: what an issued credit note took back
 * of a bill line, as a quantity, no longer counts as billed. After 7 billed, 2
 * back and 2 credited the other 3 of 10 are billed without a void, and the 2
 * only when they are sent again. A credit without a quantity frees nothing; a
 * void one counts again. The generated walk is `bill-taken-credits-walk`.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
(0, node_test_1.default)('BILL-TAKEN-1: a credited quantity is billable again only when it is sent again', async (t) => {
    await (0, taken_credit_world_js_1.withCreditedBills)('bill-taken-credits', async (company) => {
        const { pool, scope, table, col, confirm, invoke, order, ship, partBack, press, pageNotes, editLine, refusal, billLines, shown, issue, net, credit, review, voided, billedSeven, take, } = company;
        await t.test('INVOICE-WORDS-1: corrected words stay on the line of their own slip, and never beside another quantity', async () => {
            const kept = (...words) => `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: ${words.map((w) => `“${w}”`).join(', ')}. Read the new words, and type yours again if they still fit.`;
            const sold = await order('Order W', [
                { quantity: '10', price: '10', total: '100', perSlip: '7' },
            ]);
            const slip = await ship(sold.id);
            await ship(sold.id);
            const { documentId } = await press(sold.id);
            const savedAsItWas = async (lineId) => {
                await editLine(lineId, { description: 'Seal kit' });
                const db = await pool.connect();
                try {
                    await db.query('SET session_replication_role = replica');
                    const { rowCount } = await db.query(`INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
               SELECT (jsonb_populate_record(d, jsonb_build_object(
                 'change_document_id',gen_random_uuid(),'invocation_id',gen_random_uuid(),'revision',d.revision+1,
                 'changes',(SELECT jsonb_agg(c || jsonb_build_object('oldState',c->'newState')) FROM jsonb_array_elements(d.changes) c)))).*
                 FROM platform.trust_business_change_documents d
                WHERE d.record_id=$1 AND d.invocation_outcome='SUCCEEDED' ORDER BY d.revision DESC LIMIT 1`, [lineId]);
                    strict_1.default.equal(rowCount, 1);
                }
                finally {
                    await db.query('RESET session_replication_role');
                    db.release();
                }
            };
            const type = async (amount, item) => {
                const line = (await billLines(documentId)).find((l) => l.amount === amount);
                await invoke(`${taken_billing_fixture_js_1.BILL}_lines_update`, {
                    recordId: line.id,
                    expectedRevision: line.revision,
                    patch: { [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_item`]: item },
                });
            };
            await type('70.00', 'Kits for the hall');
            await type('30.00', 'Kits for the yard');
            strict_1.default.match(await refusal(press(sold.id)), /Nothing new to bill on Order W\./u, 'corrected words made a taken line stale');
            const said = async () => Object.fromEntries((await shown(documentId)).map(([item, amount]) => [amount, item]));
            // The order line is saved as it was, with its history: each keeps its
            // own. (No page of this order edits a line once it is Open.)
            await savedAsItWas(sold.lines[0]);
            const again = await press(sold.id);
            strict_1.default.deepEqual([again.drafted, again.withdrawn], [2, 2]);
            strict_1.default.deepEqual(await said(), {
                '70.00': 'Kits for the hall',
                '30.00': 'Kits for the yard',
            });
            strict_1.default.ok(!again.notes.some((note) => /Words typed/u.test(note)));
            // Its words are a quantity and a slip, never the goods: other goods on
            // the order line, and what was typed about the old ones is quoted.
            await editLine(sold.lines[0], { description: 'Pump kit' });
            const goods = await press(sold.id);
            const quoted = goods.notes.find((text) => /Words typed/u.test(text));
            strict_1.default.ok(quoted === kept('Kits for the hall', 'Kits for the yard') ||
                quoted === kept('Kits for the yard', 'Kits for the hall'), `words typed about other goods stay unsaid: ${goods.notes.join()}`);
            await type('70.00', 'Kits for the hall');
            await type('30.00', 'Kits for the yard');
            // 2 of the 7 come back and the price goes up: 5 at 14.00 are 70.00.
            await partBack(sold.id, slip, '2');
            await editLine(sold.lines[0], { quote: '14', charge: '140' });
            const other = await press(sold.id);
            strict_1.default.deepEqual(await said(), {
                '70.00': '5 EA · Order W/1',
                '42.00': '3 EA · Order W/2',
            });
            const note = other.notes.find((text) => /Words typed/u.test(text));
            strict_1.default.ok(note === kept('Kits for the hall', 'Kits for the yard') ||
                note === kept('Kits for the yard', 'Kits for the hall'), other.notes.join());
        });
        await t.test('7 billed, 2 back, 2 credited: the other 3 are billed, the 2 only when sent again', async () => {
            const sold = await billedSeven('Order 1');
            await partBack(sold.id, sold.slip, '2');
            const before = await refusal(press(sold.id));
            strict_1.default.match(before, /^Seal kit on Order 1: 7 EA taken on Order 1\/1 is billed on CB-000001, but 2 of it came back\. Credit 2 of it by quantity, or void CB-000001\. Nothing new to bill/u);
            strict_1.default.match((await pageNotes(sold.id)).join(' '), /7 EA billed by button, but only 5 EA still out.*crediting the quantity that came back, or voided\./u);
            const back = await credit(sold.bill, sold.billLine, '10', '2');
            const { summary } = await review(back);
            strict_1.default.match(String(summary), /takes back 2 of 7 billed: that much no longer counts as billed\. Goods that came back can be billed again only when they are sent again\./u);
            await confirm(taken_credit_world_js_1.issueCredit, back);
            strict_1.default.deepEqual(await pageNotes(sold.id), []);
            strict_1.default.equal(await refusal(press(sold.id)), 'Nothing new to bill on Order 1.', 'the slip that was credited is billed again');
            await take(sold, '3');
            const rest = await press(sold.id);
            strict_1.default.deepEqual(await shown(rest.documentId), [['3 EA · Order 1/2', '15.00']], 'the other 3 are not billed on their own');
            await issue(rest.documentId, '15');
            strict_1.default.equal(await net(), 40);
            // The 2 come back into it only on a slip of their own.
            await take(sold, '2');
            const again = await press(sold.id);
            strict_1.default.deepEqual(await shown(again.documentId), [
                ['2 EA · Order 1/3', '10.00'],
            ]);
            strict_1.default.match(await refusal(voided(taken_credit_world_js_1.CREDIT, back)), /After this credit, more of the same order line was billed or drafted in its place\./u, 'a credit was voided although its goods were billed elsewhere');
            await issue(again.documentId, '10');
            strict_1.default.equal(await net(), 50, 'the customer has 10 and pays for 10');
            strict_1.default.match(await refusal(voided(taken_credit_world_js_1.CREDIT, back)), /After this credit, more of the same order line/u);
            strict_1.default.equal(await net(), 50, 'a refused void changed the books');
        });
        const settle = (number, amount, end) => `${number} took back ${amount} without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, ${end}.`;
        const byQuantity = 'credit the 2 by quantity';
        const numberOf = async (type, id) => (await pool.query(`SELECT ${col(`${type}_number`)} AS number FROM ${table(type)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], id])).rows[0].number;
        await t.test('a credit without a quantity frees nothing, and says how it is settled', async () => {
            const sold = await billedSeven('Order 2');
            await partBack(sold.id, sold.slip, '2');
            const amount = await credit(sold.bill, sold.billLine, '10');
            strict_1.default.match(String((await review(amount)).summary), /How many came back\? Leave it empty only for a price reduction\. This credit names no quantity\. The credited lines stay billed/u, 'the review does not ask how many came back');
            await confirm(taken_credit_world_js_1.issueCredit, amount);
            const [cn, cb] = [
                await numberOf(taken_credit_world_js_1.CREDIT, amount),
                await numberOf(taken_billing_fixture_js_1.BILL, sold.bill),
            ];
            const way = settle(cn, '10.00', byQuantity);
            const [page] = await pageNotes(sold.id);
            strict_1.default.ok(page.endsWith(`an issued one is corrected like this: ${way}`), `the page asks for more credit beside one without a quantity: ${page}`);
            const note = `Seal kit on Order 2: 7 EA taken on Order 2/1 is billed on ${cb}, but 2 of it came back. ${way}`;
            strict_1.default.equal(await refusal(press(sold.id)), `${note} Nothing new to bill on Order 2.`, 'the press asks for more credit beside one without a quantity');
            await take(sold, '3');
            strict_1.default.deepEqual(await pageNotes(sold.id), [`Line 1 · Sample: ${way}`], 'the page forgets the bill once more was taken');
            strict_1.default.equal(await refusal(press(sold.id)), `${note} 2 of Seal kit on ${cb} came back, so no more of this line is billed yet. ${way}`, 'a credit without a quantity freed goods to bill');
            // A person who may not read credit notes learns no number or amount.
            const allow = (on) => pool.query(`UPDATE platform.current_policy_permission_grants
                SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
              WHERE tenant_id=$1 AND permission_id=$2`, [scope[0], `${taken_billing_fixture_js_1.NS}permission.${taken_credit_world_js_1.CREDIT}_read`, on]);
            await allow(false);
            try {
                for (const said of [
                    (await pageNotes(sold.id)).join(' '),
                    await refusal(press(sold.id)),
                ]) {
                    strict_1.default.ok(said.includes('A credit note took back an amount without saying how many. If it was for these goods, void it and give it again with the quantity 2.'), said);
                    strict_1.default.ok(!said.includes(cn) && !said.includes('10.00'), `a credit note was told to a person who may not read it: ${said}`);
                }
            }
            finally {
                await allow(true);
            }
            // What the sentence says, done: void it, give it with the quantity.
            await voided(taken_credit_world_js_1.CREDIT, amount);
            const back = await credit(sold.bill, sold.billLine, '8', '2');
            strict_1.default.match(String((await review(back)).summary), /2 of 7 was billed at CAD 10\.00, and this credit gives back CAD 8\.00\./u);
            await confirm(taken_credit_world_js_1.issueCredit, back);
            strict_1.default.deepEqual(await shown((await press(sold.id)).documentId), [
                ['3 EA · Order 2/2', '15.00'],
            ]);
        });
        await t.test('the whole amount without a quantity, and a price reduction, are settled as the sentence says', async () => {
            const sold = await billedSeven('Order 5');
            await partBack(sold.id, sold.slip, '2');
            const all = await credit(sold.bill, sold.billLine, '35');
            await confirm(taken_credit_world_js_1.issueCredit, all);
            const way = settle(await numberOf(taken_credit_world_js_1.CREDIT, all), '35.00', 'do the same: nothing else of that line is left to credit');
            await take(sold, '3');
            for (const [where, said] of [
                ['page', (await pageNotes(sold.id)).join(' ')],
                ['press', await refusal(press(sold.id))],
            ])
                strict_1.default.ok(said.endsWith(way), `the ${where} asks for a credit of which nothing is left: ${said}`);
            strict_1.default.match(await refusal(credit(sold.bill, sold.billLine, '1', '2').then(review)), /Only CAD 0\.00 of an invoice line is left to credit/u);
            await voided(taken_credit_world_js_1.CREDIT, all);
            await confirm(taken_credit_world_js_1.issueCredit, await credit(sold.bill, sold.billLine, '10', '2'));
            strict_1.default.equal((await press(sold.id)).drafted, 1);
            // Only a price reduction: it stays, and the 2 are credited beside it.
            const cheaper = await billedSeven('Order 6');
            await partBack(cheaper.id, cheaper.slip, '2');
            const less = await credit(cheaper.bill, cheaper.billLine, '7');
            await confirm(taken_credit_world_js_1.issueCredit, less);
            await confirm(taken_credit_world_js_1.issueCredit, await credit(cheaper.bill, cheaper.billLine, '8', '2'));
            await take(cheaper, '3');
            strict_1.default.equal((await press(cheaper.id)).drafted, 1);
            strict_1.default.deepEqual(await pageNotes(cheaper.id), [
                `Line 1 · Sample: ${await numberOf(taken_credit_world_js_1.CREDIT, less)} took back 7.00 without saying how many, so everything billed there still counts as billed.`,
            ]);
        });
        await t.test('credits voided one after the other never leave more billed than was taken', async () => {
            const sold = await billedSeven('Order 7');
            await partBack(sold.id, sold.slip, '2');
            const first = await credit(sold.bill, sold.billLine, '10', '2');
            await confirm(taken_credit_world_js_1.issueCredit, first);
            await take(sold, '3');
            const { documentId: rest } = await press(sold.id);
            const second = await credit(sold.bill, sold.billLine, '10', '2');
            await confirm(taken_credit_world_js_1.issueCredit, second);
            await voided(taken_credit_world_js_1.CREDIT, first);
            const why = await refusal(voided(taken_credit_world_js_1.CREDIT, second));
            strict_1.default.match(why, /After this credit, more of the same order line was billed or drafted in its place\./u, '10 stay billed for 8 goods: the last credit was voided');
            // The way out it names, followed: issue the draft, void it, void.
            strict_1.default.match(why, /while it is still a draft, issue it and then void it/u);
            await issue(rest, '15');
            await voided(taken_billing_fixture_js_1.BILL, rest);
            await voided(taken_credit_world_js_1.CREDIT, second);
            strict_1.default.match(await refusal(press(sold.id)), /but 2 of it came back\. Credit 2 of it by quantity, or void CB-\d+\./u);
        });
        await t.test('a refused press takes off a draft whose own goods came back', async () => {
            // 7 billed 35.00, 2 back, credited as 2 for the whole 35.00; 3 more
            // are on a draft; then 1 of the 3 and 1 more of the 7 come back.
            const sold = await billedSeven('Order 10');
            await partBack(sold.id, sold.slip, '2');
            const all = await credit(sold.bill, sold.billLine, '35', '2');
            await confirm(taken_credit_world_js_1.issueCredit, all);
            const slip = await take(sold, '3');
            const draft = await press(sold.id);
            await partBack(sold.id, slip, '1');
            await partBack(sold.id, sold.slip, '1');
            // The old bill is not settled, so nothing is billed; but the draft
            // line can never be issued, and it held the credit's void back.
            const pressed = await press(sold.id);
            strict_1.default.equal(pressed.drafted, 0, 'more of the line is billed while its first bill is not settled');
            strict_1.default.deepEqual(await shown(draft.documentId), [], 'a draft line that can never be issued stays');
            await voided(taken_credit_world_js_1.CREDIT, all);
            await voided(taken_billing_fixture_js_1.BILL, sold.bill);
            const again = await press(sold.id);
            strict_1.default.deepEqual((await shown(again.documentId)).toSorted(), [
                ['2 EA · Order 10/2', '10.00'],
                ['4 EA · Order 10/1', '20.00'],
            ]);
        });
        await t.test('INVOICE-WORDS-1: words on a line taken off because its goods came back are quoted once, as gone', async () => {
            const gone = (words) => `Words typed on the draft went with the lines that were taken off it: “${words}”.`;
            const typed = (notes) => notes.filter((note) => /Words typed/u.test(note));
            const correct = async (documentId, item) => {
                const [line] = await billLines(documentId);
                await invoke(`${taken_billing_fixture_js_1.BILL}_lines_update`, {
                    recordId: line.id,
                    expectedRevision: line.revision,
                    patch: { [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_lines_item`]: item },
                });
            };
            // The press is refused for an older bill, and takes the line off.
            const sold = await billedSeven('Order 10b');
            await partBack(sold.id, sold.slip, '2');
            const all = await credit(sold.bill, sold.billLine, '35', '2');
            await confirm(taken_credit_world_js_1.issueCredit, all);
            const slip = await take(sold, '3');
            const draft = await press(sold.id);
            await correct(draft.documentId, 'Kits for the yard');
            await partBack(sold.id, slip, '1');
            await partBack(sold.id, sold.slip, '1');
            const refused = await press(sold.id);
            strict_1.default.equal(refused.drafted, 0, 'more of the line is billed though its first bill is not settled');
            strict_1.default.deepEqual(typed(refused.notes), [gone('Kits for the yard')]);
            await voided(taken_credit_world_js_1.CREDIT, all);
            await voided(taken_billing_fixture_js_1.BILL, sold.bill);
            const again = await press(sold.id);
            strict_1.default.deepEqual((await shown(again.documentId)).toSorted(), [
                ['2 EA · Order 10b/2', '10.00'],
                ['4 EA · Order 10b/1', '20.00'],
            ]);
            strict_1.default.deepEqual(typed(again.notes), [], 'they are quoted twice');
            // All of it comes back: nothing is drafted in its place.
            const other = await order('Order 10c', [
                { quantity: '7', price: '10', total: '70', perSlip: '7' },
            ]);
            const sent = await ship(other.id);
            const { documentId } = await press(other.id);
            await correct(documentId, 'Kits for the hall');
            await partBack(other.id, sent, '7');
            const back = await press(other.id);
            strict_1.default.deepEqual([back.drafted, back.withdrawn], [0, 1]);
            strict_1.default.deepEqual(typed(back.notes), [gone('Kits for the hall')]);
        });
        await t.test('a credit beside an older bill whose goods came back is voided', async () => {
            // Bill A for 7 and bill B for 3 stand before anything is credited.
            const sold = await billedSeven('Order 11');
            await take(sold, '3');
            const rest = await press(sold.id);
            await issue(rest.documentId, '15');
            await partBack(sold.id, sold.slip, '2');
            const back = await credit(sold.bill, sold.billLine, '10', '2');
            await confirm(taken_credit_world_js_1.issueCredit, back);
            await voided(taken_credit_world_js_1.CREDIT, back);
        });
        await t.test('goods credited but not back are named, and the last third takes the last cent', async () => {
            const kept = await billedSeven('Order 8');
            await confirm(taken_credit_world_js_1.issueCredit, await credit(kept.bill, kept.billLine, '10', '2'));
            strict_1.default.deepEqual(await pageNotes(kept.id), [
                'Line 1 · Sample: 2 EA was credited but has not come back: it is still out and billed nowhere, and no button bills it again.',
            ], 'goods that are out and billed nowhere are not named');
            await editLine(kept.lines[0], { requested: '12', charge: '60' });
            strict_1.default.match(await refusal(press(kept.id)), /; 5 EA of 12 EA is still to bill, at 5 each, once it is taken\./u, 'credited goods that are still out are said to be taken again');
            // 1.5 billed 5.00, credited in three halves.
            const sold = await order('Order 9', [
                { quantity: '1.5', price: '3.33', total: '5', perSlip: '1.5' },
            ]);
            await ship(sold.id);
            const { documentId } = await press(sold.id);
            const [line] = await billLines(documentId);
            await issue(documentId, '5');
            const third = () => credit(documentId, line.id, '1.67', '0.5');
            await confirm(taken_credit_world_js_1.issueCredit, await third());
            await confirm(taken_credit_world_js_1.issueCredit, await third());
            const last = async (amount) => String((await review(await credit(documentId, line.id, amount, '0.5')))
                .summary);
            strict_1.default.match(await last('1.65'), /0\.5 of 1\.5 is the last of it, with CAD 1\.66 left to credit, and this credit gives back CAD 1\.65\./u, 'a cent stays billed for nothing without a word');
            strict_1.default.doesNotMatch(await last('1.66'), /this credit gives back/u);
        });
        await t.test('a credit never frees more than the bill line was billed for', async () => {
            const sold = await billedSeven('Order 3');
            const over = await credit(sold.bill, sold.billLine, '1', '8');
            strict_1.default.match(await refusal(review(over)), /Only 7 of what an invoice line was billed for is left to credit, and this credit takes back 8/u);
            for (const nothing of ['0', '-1'])
                strict_1.default.match(await refusal(credit(sold.bill, sold.billLine, '1', nothing).then(review)), /takes back a quantity of zero or less/u);
            await partBack(sold.id, sold.slip, '3');
            await confirm(taken_credit_world_js_1.issueCredit, await credit(sold.bill, sold.billLine, '10', '2'));
            await take(sold, '3');
            strict_1.default.match(await refusal(press(sold.id)), /but 1 of it came back and is not credited\. Credit 1 more of it by quantity/u, 'crediting 2 freed all 3 that came back');
            strict_1.default.match(await refusal(credit(sold.bill, sold.billLine, '1', '6').then(review)), /Only 5 of what/u);
            await confirm(taken_credit_world_js_1.issueCredit, await credit(sold.bill, sold.billLine, '5', '1'));
            strict_1.default.equal((await press(sold.id)).drafted, 1);
        });
        await t.test('a voided credit counts again; the words of an edited line leave out what was credited', async () => {
            const sold = await billedSeven('Order 4');
            await partBack(sold.id, sold.slip, '2');
            const first = await credit(sold.bill, sold.billLine, '10', '2');
            await confirm(taken_credit_world_js_1.issueCredit, first);
            await editLine(sold.lines[0], { requested: '12', charge: '60' });
            strict_1.default.match(await refusal(press(sold.id)), /25\.00 stays billed on CB-\d+; 7 EA of 12 EA is still to bill, at 5 each, once it is taken\./u, 'the words of an edited line do not count what was credited');
            await voided(taken_credit_world_js_1.CREDIT, first);
            await take(sold, '3');
            strict_1.default.match(await refusal(press(sold.id)), /2 of it came back\. Credit 2 of it by quantity/u, 'a voided credit still frees what it took back');
            await confirm(taken_credit_world_js_1.issueCredit, await credit(sold.bill, sold.billLine, '10', '2'));
            strict_1.default.equal((await press(sold.id)).drafted, 1);
        });
        await t.test('PRICES-HOME-1: without a credit rule the customer’s page says that its own invoices are not counted', async () => {
            const customer = (name, limit) => company.master('party', {
                number: name,
                name,
                contact_summary: 'Terms',
                default_currency: `${taken_billing_fixture_js_1.NS}option.party_default_currency_cad`,
                ...limit,
            }, false);
            const buyer = await customer('Harbour', { credit_limit: '100' });
            const sold = await order('Owed', [{ quantity: '1', price: '90', total: '90', perSlip: '1' }], buyer);
            await ship(sold.id);
            const { documentId } = await press(sold.id);
            await issue(documentId, '90');
            // 90.00 is owed: neither 0.00 open nor 100.00 left may stand there.
            strict_1.default.deepEqual(await (0, credit_limit_world_js_1.customerCreditPage)(company.runtime, credit_limit_world_js_1.MANAGER, buyer), {
                limit: '100.00',
                open: null,
                agreed: null,
                available: null,
                status: 'Not worked out: your own invoices are not counted here',
            });
            // The page of a built-in order for the same customer says the same.
            const { recordId } = await company.world.create('sales_order', {
                customer_party_id: buyer,
                order_date: new Date().toISOString(),
                currency: 'CAD',
            });
            strict_1.default.deepEqual(await (0, credit_limit_world_js_1.customerCreditPage)(company.runtime, credit_limit_world_js_1.MANAGER, recordId, {
                query: 'commercial_order_get',
                company: agent_world_js_1.COMPANY,
            }), {
                limit: '100.00',
                open: null,
                agreed: null,
                available: null,
                status: 'Not worked out: your own invoices are not counted here',
            });
            // Who has no limit has none, whatever is counted.
            strict_1.default.deepEqual(await (0, credit_limit_world_js_1.customerCreditPage)(company.runtime, credit_limit_world_js_1.MANAGER, await customer('Mill', {})), {
                limit: null,
                open: null,
                agreed: null,
                available: null,
                status: 'No limit',
            });
        });
    });
});
