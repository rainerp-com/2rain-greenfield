"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-392 (estimate 130 s)
/**
 * COUNT-BOOKS-1: a counted difference in a company that keeps its stock in the
 * books, on real PostgreSQL through the released operations. The expected
 * cents are this file's own arithmetic, never the code under test.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const booked = (sentence) => new RegExp('^' +
    sentence.replaceAll('.', '\\.') +
    ' Counted \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}, booked on the day you post it\\.$', 'u');
(0, node_test_1.default)('a counted difference is booked against Stock differences, to the cent', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const c = await (0, count_books_world_js_1.countBooks)(w, p);
    const seal = await p.newItem();
    await p.receive(seal, [['7', '2.67']]);
    const first = await c.reviewed([{ item: seal, physical: '6' }]);
    await t.test('closed: the database refuses, with and without an account', async () => {
        try {
            await (0, count_books_world_js_1.openStockDifferences)(w.pool, false);
            await c.refused(first, /is not open here yet\. Nothing was changed/u);
            await strict_1.default.rejects(c.confirm(first, null), /is not open here yet/u);
            await c.account();
            await c.refused(first, /is not open here yet/u);
            // Every writer meets it, not only the page's.
            await strict_1.default.rejects(p.scoped((db) => db.query("SELECT north_star_internal.stock_check_fresh($1,'count',$2)", [agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)()])), /stockDifference\.notOpen/u);
        }
        finally {
            await c.account(false);
            await (0, count_books_world_js_1.openStockDifferences)(w.pool);
        }
        await c.agree('while it was closed', 1869, 0);
    });
    await t.test('without the account nothing posts, in words', async () => {
        await c.refused(first, /has no account for stock differences yet/u);
        await c.agree('after the refusal', 1869, 0);
        // Two accounts are as unclear as none.
        const second = (0, node_crypto_1.randomUUID)();
        await c.account();
        await c.account(true, second, '5201');
        await c.refused(first, /more than one active account/u);
        await c.account(false, second, '5201');
    });
    await t.test('no yes to figures nobody read', async () => {
        await strict_1.default.rejects(c.confirm(first, null), /Nobody has read yet what this would book/u);
        await c.agree('after a yes to nothing', 1869, 0);
    });
    await t.test('7 at 2.67, counted 6: 2.67 out, 16.02 left', async () => {
        const shown = await c.post(first);
        strict_1.default.match(shown.summary, booked('CAD 2.67 goes from Inventory to 5200 5200.'));
        strict_1.default.deepEqual(shown.rows, [['1', 'Part 1', '-1 EA', 'CAD -2.67']]);
        strict_1.default.deepEqual(await c.entry(first.recordId), [
            'stock.difference D stock_differences 267',
            'stock.difference C inventory_asset 267',
        ]);
        await c.agree('after the count', 1602, 267);
        strict_1.default.deepEqual(await c.value(seal), ['6', 'CAD 16.02', '0']);
        await strict_1.default.rejects(c.confirm(first, shown), /already posted/u);
        await c.agree('after a second press', 1602, 267);
    });
    await t.test('reversed: the exact mirror, once', async () => {
        const back = await c.reversal(first.recordId);
        await c.post(back);
        strict_1.default.deepEqual(await c.entry(back.recordId), [
            'stock.differenceMirror C stock_differences 267',
            'stock.differenceMirror D inventory_asset 267',
        ]);
        await c.agree('after the reversal', 1869, 0);
        strict_1.default.deepEqual(await c.value(seal), ['7', 'CAD 18.69', '0']);
        await strict_1.default.rejects(c.reversal(first.recordId).then((again) => c.confirm(again, null)));
        await c.agree('after a second reversal', 1869, 0);
    });
    await t.test('found: in at the average the shelf has', async () => {
        const count = await c.reviewed([{ item: seal, physical: '9' }]);
        const shown = await c.post(count);
        strict_1.default.match(shown.summary, booked('CAD 5.34 goes from 5200 5200 to Inventory.'));
        strict_1.default.deepEqual(await c.entry(count.recordId), [
            'stock.difference D inventory_asset 534',
            'stock.difference C stock_differences 534',
        ]);
        await c.agree('after finding two', 2403, -534);
        // Corrected: there are 8. The correction is a difference of its own.
        const correction = await c.reviewed([{ item: seal, physical: '8' }], {
            kind: 'correction',
            supersedes: count.recordId,
        });
        await c.post(correction);
        await c.agree('after the correction', 2136, -267);
        strict_1.default.deepEqual(await c.value(seal), ['8', 'CAD 21.36', '0']);
    });
    await t.test('thirds lose no cent, the last unit takes the rest', async () => {
        const before = await c.balances();
        const item = await p.newItem();
        await p.receive(item, [
            ['1', '3.33'],
            ['2', '3.335'],
        ]);
        // 10.00 on three: 3.33 leaves 6.67; then 3.34 leaves 3.33.
        for (const [left, cents] of [
            ['2', 667],
            ['1', 333],
            ['0', 0],
        ]) {
            await c.post(await c.reviewed([{ item, physical: left }]));
            strict_1.default.equal((await c.balances()).stock - before.stock, cents, left + ' left');
            await p.agrees('with ' + left + ' left');
        }
        strict_1.default.deepEqual(await c.value(item), ['0', '0.00', '0']);
    });
    await t.test('missing and found on one count, nothing in sum', async () => {
        const [a, b] = [await p.newItem(), await p.newItem()];
        await p.receive(a, [['4', '2.67']]);
        await p.receive(b, [['4', '2.67']]);
        const before = await c.balances();
        const count = await c.reviewed([
            { item: a, physical: '3' },
            { item: b, physical: '5' },
            { item: seal, physical: '8' },
        ]);
        const shown = await c.post(count);
        strict_1.default.equal(shown.rows.length, 2, 'the unchanged line is not booked');
        strict_1.default.equal((await c.entry(count.recordId)).length, 4);
        strict_1.default.deepEqual(await c.balances(), before);
        await p.agrees('after a count that adds up to nothing');
        // Stock taken afterwards leaves at the unchanged average.
        await p.take(a, '3');
        await p.take(b, '5');
        strict_1.default.equal((await c.balances()).stock, before.stock - 8 * 267);
        await p.agrees('after both are used');
        // Nothing different at all: posted, and no entry.
        const equal = await c.reviewed([{ item: seal, physical: '8' }]);
        strict_1.default.equal((await c.post(equal)).summary, 'Nothing is different, so no entry is booked.');
        strict_1.default.deepEqual(await c.entry(equal.recordId), []);
        await p.agrees('after an equal count');
    });
    await t.test('found with no known cost: held until one is given', async () => {
        const before = await c.balances();
        const item = await p.newItem();
        const count = await c.reviewed([{ item, physical: '2' }]);
        const shown = await c.preview(count);
        strict_1.default.ok(shown?.kind === 'refused' && shown.asks?.length === 1);
        strict_1.default.match(shown.message, /^Line 1, Part \d+, was found and has no known cost\. This waits until somebody gives it a cost/u);
        await strict_1.default.rejects(c.guess(count), /no known cost/u);
        strict_1.default.deepEqual(await c.balances(), before);
        const { id } = shown.asks[0];
        for (const typed of ['', 'cheap', '-1', '1.2345678'])
            strict_1.default.equal((await c.preview(count, { [id]: typed }))?.kind, 'refused', typed);
        await c.post(count, { [id]: '3.25' });
        strict_1.default.deepEqual(await c.entry(count.recordId), [
            'stock.difference D inventory_asset 650',
            'stock.difference C stock_differences 650',
        ]);
        strict_1.default.deepEqual(await c.value(item), ['2', 'CAD 6.50', '0']);
        await p.agrees('after a stated cost');
        strict_1.default.match((await c.booked(count)).join(' '), /booked on \d{4}-\d{2}-\d{2} as journal entry \d+.*Part \d+: \+2, CAD 6\.50\. The cost of CAD 3\.25 each was stated by/su);
        // Zero is a cost when it is said.
        const free = await p.newItem();
        const gift = await c.reviewed([{ item: free, physical: '1' }]);
        const asked = await c.preview(gift);
        strict_1.default.ok(asked?.kind === 'refused');
        await c.post(gift, { [asked.asks[0].id]: '0' });
        strict_1.default.deepEqual(await c.entry(gift.recordId), []);
        strict_1.default.deepEqual(await c.value(free), ['1', 'CAD 0.00', '0']);
        await p.agrees('after a cost of zero');
        // What was found and used since is not taken back.
        await p.take(item, '1');
        const after = await c.balances();
        await strict_1.default.rejects(c.reversal(count.recordId).then((back) => c.confirm(back, null)));
        strict_1.default.deepEqual(await c.balances(), after);
    });
    await t.test('costs only for a person who may read them', async () => {
        const item = await p.newItem();
        const found = await c.reviewed([{ item, physical: '1' }]);
        const asked = await c.preview(found);
        strict_1.default.ok(asked?.kind === 'refused');
        const line = asked.asks[0].id;
        const short = await c.reviewed([{ item: seal, physical: '7' }]);
        await c.without('goods_receipt_line_read', async () => {
            const waits = await c.preview(found, { [line]: '5' });
            strict_1.default.ok(waits?.kind === 'refused' && !waits.asks);
            strict_1.default.match(waits.message, /Only a person who may see what items cost/u);
            // Nor by leaving the page out.
            await strict_1.default.rejects(c.confirm(found, {
                kind: 'preview',
                summary: '',
                columns: [],
                rows: [],
                carries: {
                    stockDifference: {
                        foundCosts: { [line]: { unitCost: '5', currency: 'CAD' } },
                    },
                },
            }), /only a person who may see what items cost/u);
            const shown = c.said(await c.preview(short));
            strict_1.default.match(shown.summary, /The amounts are not shown to you\./u);
            const { carries, ...page } = shown;
            strict_1.default.doesNotMatch(JSON.stringify(page), /2[.]?67|CAD/u);
            // Bound like everybody's yes, by a text no amount is in.
            const { digest } = carries.stockDifference;
            strict_1.default.match(digest, /^[0-9a-f]{64}$/u);
            strict_1.default.deepEqual(Object.keys(carries.stockDifference), [
                'digest',
            ]);
            await strict_1.default.rejects(c.confirm(short, null), /Nobody has read yet/u);
            strict_1.default.equal(shown.rows[0].length, 3);
            strict_1.default.equal((await c.confirm(short, shown)).outcome, 'succeeded');
            const said = (await c.booked(short)).join(' ');
            strict_1.default.doesNotMatch(said, /entry \d|2[.]?67|CAD/u);
        });
        await p.agrees('after a post without the amounts');
    });
    await t.test('scrap where the design reviews every stock document', async () => {
        const item = await p.newItem();
        await p.receive(item, [['3', '2.5']]);
        const { recordId } = await c.adjustment([{ item, quantity: '-1' }]);
        const post = `${w.ns}operation.inventory_transaction_post`;
        const reviewed = await w.review(recordId, post);
        strict_1.default.match(reviewed.review.summary, /^CAD 2\.50 goes from Inventory to 5200 5200\. Booked on /u);
        const result = await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, post);
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.deepEqual(await c.value(item), ['2', 'CAD 5.00', '0']);
        await p.agrees('after a reviewed scrap');
        // Found without a cost: this review cannot ask, and says what can.
        const found = await c.adjustment([
            { item: await p.newItem(), quantity: '1' },
        ]);
        const stuck = await w.review(found.recordId, post);
        strict_1.default.match(stuck.review.summary, /has no place to type one\. Enter the product on a stock count instead/u);
        await strict_1.default.rejects(w.post(stuck, (0, node_crypto_1.randomUUID)(), stuck.grant, post));
        await p.agrees('after a find this review cannot value');
    });
    await t.test('a product keeps the one currency it has', async () => {
        const item = await p.newItem();
        await p.receive(item, [['1', '4']]);
        await p.take(item, '1');
        const found = await c.reviewed([{ item, physical: '1' }]);
        const asked = await c.preview(found);
        strict_1.default.ok(asked?.kind === 'refused' && asked.asks?.length === 1);
        const { id, label } = asked.asks[0];
        strict_1.default.match(label, /what one costs in CAD$/u);
        const other = await c.preview(found, { [id]: 'USD 3.25' });
        strict_1.default.ok(other?.kind === 'refused');
        strict_1.default.match(other.message, /^This product is kept in CAD, so what one costs has to be stated in CAD\./u);
        await c.post(found, { [id]: '3.25' });
        strict_1.default.deepEqual(await c.value(item), ['1', 'CAD 3.25', '0']);
        await p.agrees('after a cost in its own currency');
    });
    await t.test('a changed line of a difference is found', async () => {
        const db = await w.pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SET LOCAL session_replication_role='replica'");
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [w.scope.t, w.scope.e]);
            // Inventory still adds up and the entry still balances.
            const { rows } = await db.query(`UPDATE platform.ledger_lines l SET account_id=$2,role_id='northstar.ledger:role.cost_of_sales'
                 FROM platform.stock_accounting_outcomes o JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                WHERE l.entry_id=o.entry_id AND l.account_id=$1 AND m.source_record_id=$3 RETURNING m.movement_id AS movement`, [c.differences, p.accounts.cost, first.recordId]);
            strict_1.default.equal(rows.length, 1);
            const found = await db.query('SELECT first_movement AS first FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
            strict_1.default.equal(found.rows[0].first, rows[0].movement, 'a difference on another account goes unseen');
        }
        finally {
            await db.query('ROLLBACK');
            db.release();
        }
        await p.agrees('after the look');
    });
    await t.test('figures that changed since they were read', async () => {
        const item = await p.newItem();
        await p.receive(item, [['4', '1']]);
        const count = await c.reviewed([{ item, physical: '3' }]);
        const shown = c.said(await c.preview(count));
        await strict_1.default.rejects(c.confirm(count, {
            ...shown,
            carries: { stockDifference: { digest: 'a'.repeat(64) } },
        }), /changed since you read it/u);
        strict_1.default.equal((await c.confirm(count, shown)).outcome, 'succeeded');
    });
    await t.test('an account only a posting of stock writes to', async () => {
        const cash = (0, node_crypto_1.randomUUID)();
        await p.scoped((db) => p.account(db, cash, '1000', 'cash'));
        await strict_1.default.rejects(p.scoped((db) => db.query(`SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,'manual',
                   jsonb_build_object('civil',north_star_internal.ledger_business_day($1,now())::text),'CAD',$2::jsonb,$3::jsonb,NULL)`, [
            agent_world_js_1.COMPANY,
            JSON.stringify([
                { accountId: c.differences, side: 'D', amount: 100 },
                { accountId: cash, side: 'C', amount: 100 },
            ]),
            JSON.stringify({
                operationReceiptId: (0, node_crypto_1.randomUUID)(),
                entryOrdinal: 1,
            }),
        ])), /ledger\.originClaimRequired/u);
    });
}, true, 'enrol'));
