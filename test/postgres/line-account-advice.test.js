"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-443 (estimate 184 s)
/**
 * QUANTITY-1, review round 1: a line that changed its item after it was billed.
 * What the page says of credits stands once, under the item whose bill they are
 * on, and each way it names is followed to its end: what the customer is
 * charged in the end is what they have, and nothing is left to be said.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const docgen_open_drafts_js_1 = require("../../packages/postgres-provider/src/docgen-open-drafts.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BEFORE = 'Line 1 · the item it named before';
const NOW = 'Line 1 · Filter';
const times = (text, part) => text.split(part).length - 1;
(0, node_test_1.default)('QUANTITY-1: every way the page names ends at what is due', async (t) => {
    await (0, taken_credit_world_js_1.withCreditedBills)('line-account-advice', async (company) => {
        const { runtime, positions, pool, scope, table, link, master, stockUp, order, partBack, billedSeven, credit, confirm, voided, take, press, issue, billLines, shown, net, ten, } = company;
        const filter = await master('item', {
            sku: 'FILTER-1',
            name: 'Filter',
            base_unit: 'EA',
        });
        /** As a lifecycle that leaves its lines open lets a person do. */
        const names = (lineId, item) => pool.query(`UPDATE ${table(`${taken_billing_fixture_js_1.ORDER}_lines`)} SET revision=revision+1, ${link(`${taken_billing_fixture_js_1.ORDER}_lines_product`)}=$3 WHERE tenant_id=$1 AND record_id=$2`, [scope[0], lineId, item]);
        const words = async (id) => {
            const [page] = await runtime.entry.run(MANAGER, (view) => positions(view, agent_world_js_1.COMPANY, {
                entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
                recordId: id,
            }));
            return (0, line_position_js_1.linePositionWords)(page);
        };
        /** What the page says of money, without the note about where stock is. */
        const notes = async (id) => (await words(id)).notes.filter((n) => !n.startsWith('Stock is out'));
        const give = async (bill, line, amount, quantity) => {
            const id = await credit(bill, line, amount, quantity);
            await confirm(taken_credit_world_js_1.issueCredit, id);
            return id;
        };
        const { item } = await runtime.entry.run(MANAGER, async (view) => (0, docgen_open_drafts_js_1.creditTypesOf)(view.projections.operation.payload).find((type) => type.item.entityId === `${taken_billing_fixture_js_1.NS}entity.${taken_credit_world_js_1.CREDIT}`));
        const numberOf = async (id) => (await pool.query(`SELECT ${(0, storage_js_1.physicalNameFor)('column', item.numberFieldId)} AS number FROM ${table(taken_credit_world_js_1.CREDIT)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], id])).rows[0].number;
        const billNumber = async (id) => (await pool.query(`SELECT ${company.col(`${taken_billing_fixture_js_1.BILL}_number`)} AS number FROM ${table(taken_billing_fixture_js_1.BILL)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], id])).rows[0].number;
        /** A bill typed by hand, issued: 5.00 for each piece. */
        const byHand = async (quantity) => {
            const amount = String(quantity * 5);
            const { recordId } = await company.world.create(taken_billing_fixture_js_1.BILL, { currency: 'CAD' }, { customer: company.customer });
            await company.world.create(`${taken_billing_fixture_js_1.BILL}_lines`, { line_number: '1', item: 'Pumps', amount }, { parent: recordId });
            await issue(recordId, amount);
        };
        /** Runs one case and tells what it added to the revenue. */
        const charged = async (run) => {
            const before = await net();
            await run();
            return Math.round((await net()) * 100 - before * 100) / 100;
        };
        /** 7 pumps billed, 10.00 given back with no quantity, then a filter is
         * named, and 2 pumps come back. */
        const seven = async (name) => {
            const sold = await billedSeven(name);
            const money = await give(sold.bill, sold.billLine, '10');
            await names(sold.lines[0], filter);
            await partBack(sold.id, sold.slip, '2');
            return { ...sold, money, number: await numberOf(money) };
        };
        for (const goods of [true, false])
            await t.test(`no filter was ever billed; the 10.00 was ${goods ? 'for the pumps' : 'a price reduction'}`, async () => {
                strict_1.default.equal(await charged(async () => {
                    const sold = await seven(`Seven ${String(goods)}`);
                    const said = await notes(sold.id);
                    strict_1.default.equal(times(said.join('\n'), sold.number), 1, `one credit is advised twice: ${said.join('\n')}`);
                    strict_1.default.doesNotMatch(said.join('\n'), /by hand/u, 'the way out is a credit, and the page says to bill by hand');
                    strict_1.default.deepEqual(said, [
                        `${BEFORE}: 7 billed by button, but only 5 still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one is corrected like this: ${sold.number} took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.`,
                    ]);
                    if (goods) {
                        await voided(taken_credit_world_js_1.CREDIT, sold.money);
                        // Only the void of the bill itself leaves anything to bill.
                        strict_1.default.deepEqual(await notes(sold.id), [
                            `${BEFORE}: 7 billed by button, but only 5 still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one is corrected by crediting the quantity that came back, or voided. If you void ${await billNumber(sold.bill)} itself, bill the 5 of it still out by hand. The button bills only the item the line names now.`,
                        ]);
                    }
                    await give(sold.bill, sold.billLine, '10', '2');
                    strict_1.default.deepEqual(await notes(sold.id), goods
                        ? []
                        : [
                            `${BEFORE}: ${sold.number} took back 10.00 without saying how many, so everything billed there still counts as billed.`,
                        ]);
                }), goods ? 25 : 15);
            });
        await t.test('the bill itself is voided: the 5 still out are billed by hand, once', async () => {
            strict_1.default.equal(await charged(async () => {
                const sold = await billedSeven('Bill voided');
                await names(sold.lines[0], filter);
                await partBack(sold.id, sold.slip, '2');
                const number = await billNumber(sold.bill);
                const way = /If you void (\S+) itself, bill the (\d+) of it/u.exec((await notes(sold.id)).join('\n'));
                strict_1.default.deepEqual(way?.slice(1), [number, '5']);
                await voided(taken_billing_fixture_js_1.BILL, sold.bill);
                await byHand(Number(way[2]));
                strict_1.default.deepEqual(await notes(sold.id), []);
            }), 25);
        });
        await t.test('5 filters were billed too: each bill has its own way', async () => {
            strict_1.default.equal(await charged(async () => {
                const sold = await billedSeven('Both items');
                const money = await give(sold.bill, sold.billLine, '10');
                const number = await numberOf(money);
                await names(sold.lines[0], filter);
                await stockUp(filter, '5');
                const slip = await take(sold, '5');
                const { documentId } = await press(sold.id);
                const [line] = await billLines(documentId);
                await issue(documentId, '25');
                await partBack(sold.id, sold.slip, '2');
                await partBack(sold.id, slip, '3');
                const said = await notes(sold.id);
                strict_1.default.equal(said.length, 2, said.join('\n'));
                strict_1.default.ok(said[0].startsWith(`${BEFORE}: 7 billed`), said[0]);
                strict_1.default.match(said[0], new RegExp(`${number} .*credit the 2 by`));
                strict_1.default.ok(said[1].startsWith(`${NOW}: 5 EA billed by button, but only 2 EA still out`), said[1]);
                strict_1.default.ok(!said[1].includes(number) && !said[1].includes('the 2'), `a credit of another bill is named beside the filters: ${said[1]}`);
                await voided(taken_credit_world_js_1.CREDIT, money);
                await give(sold.bill, sold.billLine, '10', '2');
                strict_1.default.equal((await notes(sold.id)).length, 1);
                await give(documentId, line.id, '15', '3');
                strict_1.default.deepEqual(await notes(sold.id), []);
            }), 
            // 5 pumps and 2 filters.
            35);
        });
        await t.test('3 more pumps are out on no bill: they do not hide the 2 that came back', async () => {
            strict_1.default.equal(await charged(async () => {
                const sold = await billedSeven('Three more');
                await take(sold, '3');
                await names(sold.lines[0], filter);
                await partBack(sold.id, sold.slip, '2');
                const [said, ...rest] = await notes(sold.id);
                strict_1.default.deepEqual(rest, []);
                strict_1.default.ok(said.startsWith(`${BEFORE}: 7 billed by button, but only 5 of them still out, because goods came back.`), `goods on no bill are counted as billed ones: ${said}`);
                await give(sold.bill, sold.billLine, '10', '2');
                strict_1.default.deepEqual(await notes(sold.id), []);
            }), 25);
        });
        await t.test('credited and kept, and an amount that only stands, are said of the item before', async () => {
            const sold = await billedSeven('Kept');
            await give(sold.bill, sold.billLine, '10', '2');
            const money = await give(sold.bill, sold.billLine, '4');
            await names(sold.lines[0], filter);
            strict_1.default.deepEqual(await notes(sold.id), [
                `${BEFORE}: ${await numberOf(money)} took back 4.00 without saying how many, so everything billed there still counts as billed.`,
                `${BEFORE}: 2 was credited but has not come back: it is still out and billed nowhere, and no button bills it again.`,
            ]);
        });
        await t.test('a draft is pressed again: the pumps still out are to bill by hand', async () => {
            const sold = await order('Draft', [ten]);
            const slip = await company.ship(sold.id);
            const { documentId } = await press(sold.id);
            await names(sold.lines[0], filter);
            await partBack(sold.id, slip, '2');
            strict_1.default.match((await notes(sold.id)).join(), /takes all of it off the draft: bill the 5 still out by hand then\./u);
            const pressed = await press(sold.id);
            strict_1.default.deepEqual(await shown(documentId), []);
            strict_1.default.match(pressed.notes.join(), /5 EA .*was not billed/u);
        });
        await t.test('the same item: 2 of 7 billed came back and 3 more went out', async () => {
            strict_1.default.equal(await charged(async () => {
                const sold = await billedSeven('Same item');
                await take(sold, '3');
                await partBack(sold.id, sold.slip, '2');
                const said = await notes(sold.id);
                strict_1.default.equal(said.length, 1, said.join('\n'));
                strict_1.default.match(said[0], /^Line 1 · Sample: 7 EA billed by button, but only 5 EA of them still out, .*No more of this line is billed by button until then\.$/u);
                strict_1.default.equal((await words(sold.id)).rows[0].cells.at(-1), '3');
                await strict_1.default.rejects(press(sold.id), /came back/u);
                await give(sold.bill, sold.billLine, '10', '2');
                strict_1.default.deepEqual(await notes(sold.id), []);
                const { documentId } = await press(sold.id);
                await issue(documentId, '15');
            }), 
            // 8 of them.
            40);
        });
    });
});
