"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-244 (estimate 80 s)
/**
 * FREIGHT-COST-1: two people at once, and what a late cost refuses. Every race
 * holds one act open on its own connection, proves the other waits for it, and
 * then counts the cents once.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
(0, node_test_1.default)('a late cost beside another person, and what it refuses', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const c = await (0, stock_cost_world_js_1.stockCosts)(w, p);
    /** `first` stays open until `second` is seen waiting for it. */
    const beside = async (first, second) => {
        let waiting;
        await p.scoped(async (db) => {
            await first(db);
            waiting = Promise.allSettled([second()]);
            const { rows } = await db.query('SELECT pg_backend_pid() AS pid');
            for (let tries = 0;; tries += 1) {
                const blocked = await w.pool.query('SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [rows[0].pid]);
                if (blocked.rowCount)
                    break;
                strict_1.default.ok(tries < 400, 'the second person did not wait');
                await new Promise((done) => setTimeout(done, 25));
            }
        });
        return (await waiting)[0];
    };
    const refused = (result, reason) => {
        strict_1.default.equal(result.status, 'rejected', 'both acts went through');
        strict_1.default.match(String(result.reason), reason);
    };
    const stocked = async (quantity = '10') => {
        const item = await p.newItem();
        await p.receive(item, [[quantity, '8']]);
        return { item, line: (await c.received(item))[0] };
    };
    const all = (receipts, amount = '12') => ({ amount, split: 'value', receipts });
    await t.test('two people add the same bill: it goes in once', async () => {
        const { line } = await stocked();
        const bill = await c.bill(1200);
        const args = all(line);
        const { digest } = await c.plan(bill, args);
        const before = await c.balances();
        refused(await beside((db) => c.write(db, bill, args, digest), () => p.scoped((db) => c.write(db, bill, args, digest))), /stockCost\.moreThanLeft: 0/u);
        strict_1.default.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock + 1200,
            freight: before.freight - 1200,
        });
        await p.agrees('after two people added one bill');
    });
    await t.test('a take beside the cost carries its part', async () => {
        const { item, line } = await stocked();
        const bill = await c.bill(1200);
        const args = all(line);
        const { digest } = await c.plan(bill, args);
        const slip = await w.draft('4', undefined, false, item);
        const before = await c.balances();
        // The cost of the take changed while its person was confirming: they
        // are shown it again, and the second confirmation takes the new cost.
        refused(await beside((db) => c.write(db, bill, args, digest), async () => w.post(await w.review(slip.id))), /INVENTORY_DOCUMENT_REVIEW_CHANGED|review/iu);
        strict_1.default.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
        // 4 of 10 at 92.00 is 36.80.
        strict_1.default.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock + 1200 - 3680,
            sales: before.sales + 3680,
            freight: before.freight - 1200,
        });
        await p.agrees('after a take beside a cost');
    });
    await t.test('goods that left after the review are not counted as still here', async () => {
        const { item, line } = await stocked();
        const bill = await c.bill(1200);
        const { digest } = await c.plan(bill, all(line));
        await p.take(item, '4');
        const before = await c.balances();
        await strict_1.default.rejects(p.scoped((db) => c.write(db, bill, all(line), digest)), /stockCost\.reviewChanged/u);
        strict_1.default.deepEqual(await c.balances(), before);
    });
    await t.test('a void beside the cost: whoever is second waits', async () => {
        const { line } = await stocked();
        const args = all(line);
        const [first, second] = [await c.bill(1200), await c.bill(1200)];
        const { digest } = await c.plan(first, args);
        refused(await beside((db) => c.write(db, first, args, digest), () => c.voidBill(first)), /stockCost\.sourceInUse/u);
        const later = await c.plan(second, args);
        refused(await beside((db) => c.voidBill(second, db), () => p.scoped((db) => c.write(db, second, args, later.digest))), /stockCost\.nothingCharged/u);
        await p.agrees('after voids beside costs');
    });
    await t.test('two people undo one cost: it comes out once', async () => {
        const { line } = await stocked();
        const bill = await c.bill(1200);
        const before = await c.balances();
        const { id } = await c.add(bill, all(line));
        const undoIn = async (db) => {
            const { rows } = await db.query("SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4)->>'digest' AS digest", [agent_world_js_1.COMPANY, stock_cost_world_js_1.BILL_TYPE, bill, id]);
            await db.query('SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)', [
                c.released,
                'test:operation.undo',
                agent_world_js_1.COMPANY,
                stock_cost_world_js_1.BILL_TYPE,
                bill,
                id,
                rows[0].digest,
                (0, node_crypto_1.randomUUID)(),
            ]);
        };
        refused(await beside(undoIn, () => p.scoped(undoIn)), /stockCost\.alreadyUndone/u);
        strict_1.default.deepEqual(await c.balances(), before);
    });
    await t.test('an arrival with a cost in it is not taken back first', async () => {
        const item = await p.newItem();
        const receipts = (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item }, '');
        const arrival = await p.receive(item, [['10', '8']]);
        const [line] = await c.received(item);
        const bill = await c.bill(1200);
        const { id } = await c.add(bill, all(line));
        const back = async () => receipts.submit(await receipts.reversal(arrival, [{ orderLine: 0, movement: line, quantity: '-10' }], agent_world_js_1.COMPANY));
        const before = await c.balances();
        const answer = await back().then((r) => JSON.stringify(r), (e) => String(e));
        strict_1.default.match(answer, /A later cost was added to these goods, .* undo it on its bill first, then take the arrival back\./u);
        strict_1.default.deepEqual(await c.balances(), before);
        await c.undo(bill, id);
        strict_1.default.equal((await back()).outcome, 'succeeded');
        await p.agrees('after the arrival went back');
    });
    await t.test('no account to charge, and a charge that is not an expense, are refused; tax is not', async () => {
        const { item, line } = await stocked();
        const bill = await c.bill(1200);
        const taxed = async (total, run) => {
            await w.pool.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
                   invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
                 VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'input','charge','CAD',CURRENT_DATE,'documentDate',2,12,$6,12+$6::numeric)`, [w.scope.t, w.scope.e, agent_world_js_1.COMPANY, stock_cost_world_js_1.BILL_TYPE, bill, total]);
            await run();
        };
        // TAX-IN-COST-1: the charge is what the bill's own line cost, no more.
        await taxed(0.6, async () => {
            await c.plan(bill, all(line));
            await strict_1.default.rejects(c.plan(bill, { ...all(line), amount: '12.60' }), /stockCost\.moreThanLeft: 1200/u);
        });
        await strict_1.default.rejects(c.plan((0, node_crypto_1.randomUUID)(), all(line)), /stockCost\.nothingCharged/u);
        // Goods gone, and no cost of sales account chosen: nothing is guessed.
        const other = await c.bill(1200);
        await p.take(item, '1');
        await strict_1.default.rejects(p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            await db.query('DELETE FROM platform.stock_cost_of_sales_accounts');
            await c.plan(other, all(line), db);
        }), /stockCost\.noCostOfSales/u);
    });
    await t.test('a cost nobody may read is not offered or shown', async () => {
        const { item, line } = await stocked();
        const bill = await c.bill(1200);
        await c.add(bill, all(line, '1'));
        const as = (who, run) => p.scoped(async (db) => {
            if (who)
                await db.query("SELECT set_config('north_star.principal_id',$1,true)", [who]);
            return run(db);
        });
        const stranger = (0, node_crypto_1.randomUUID)();
        const shown = (who) => as(who, async (db) => {
            const { rows } = await db.query(`SELECT (SELECT count(*)::int FROM north_star_internal.stock_cost_receipts($1,$2) WHERE item_id=$3) AS offered,
                    north_star_internal.inventory_value_costs($1,$2)->'additions' AS added`, [agent_world_js_1.COMPANY, c.released, item]);
            return [
                rows[0].offered,
                (rows[0].added ?? []).filter((one) => one.item === item)
                    .length,
            ];
        });
        strict_1.default.deepEqual([await shown(null), await shown(stranger)], [
            [1, 1],
            [0, 0],
        ]);
        await strict_1.default.rejects(as(stranger, (db) => c.plan(bill, all(line, '1'), db)), /stockCost\.receiptUnavailable/u);
        // One action of the item whose costs this person may not read (0225)
        // withholds the item: the page then hears of no added cost either.
        await p.take(item, '1');
        await strict_1.default.rejects(p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            for (const table of [
                'inventory_document_grants',
                'inventory_movement_facts',
            ])
                await db.query(`UPDATE platform.${table} SET operation_id='test:operation.hidden' WHERE transaction_id IN (
                     SELECT transaction_id FROM platform.inventory_movement_facts WHERE item_id=$1 AND effect='issue')`, [item]);
            const { rows } = await db.query(`SELECT jsonb_array_length(v->'withheld') AS withheld,v->'additions' AS added
                   FROM north_star_internal.inventory_value_costs($1,$2) v`, [agent_world_js_1.COMPANY, c.released]);
            strict_1.default.deepEqual([
                rows[0].withheld,
                (rows[0].added ?? []).filter((one) => one.item === item)
                    .length,
            ], [1, 0], 'a withheld item told of its added cost');
            throw new Error('rolled back on purpose');
        }), /rolled back on purpose/u);
    });
    await t.test('the check of the books names a wrong cent', async () => {
        const { line } = await stocked();
        await c.add(await c.bill(1200), all(line));
        await p.agrees('before a cent is changed');
        await strict_1.default.rejects(p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            await db.query('UPDATE platform.stock_cost_shares SET stocked_minor=stocked_minor-1 WHERE movement_id=$1', [line]);
            const { rows } = await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
            strict_1.default.deepEqual(rows.map((r) => [r.difference, r.first_movement]), [['-1', line]]);
            throw new Error('rolled back on purpose');
        }), /rolled back on purpose/u);
    });
    await t.test('nothing is posted before an added cost', async () => {
        const item = await p.newItem();
        const receipts = (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item }, p.supplier);
        const hour = 3_600_000;
        await receipts.receive([{ quantity: '10', unitCost: '8' }], agent_world_js_1.COMPANY, new Date(Date.now() - hour).toISOString());
        const [line] = await c.received(item);
        await c.add(await c.bill(1200), all(line));
        const before = await c.balances();
        const early = await receipts
            .receive([{ quantity: '1', unitCost: '8' }], agent_world_js_1.COMPANY, new Date(Date.now() - 2 * hour).toISOString())
            .then((r) => JSON.stringify(r.result), (e) => String(e));
        strict_1.default.match(early, /REFUSED|refused|ORDER/u);
        strict_1.default.deepEqual(await c.balances(), before);
        await p.agrees('after an earlier arrival was tried');
        await p.receive(item, [['1', '8']]);
        await p.agrees('after a later arrival');
    });
    await t.test('goods costed in another currency are refused', async () => {
        const item = await p.newItem();
        await p.receive(item, [['10', '8']]);
        const [line] = await c.received(item);
        const bill = await c.bill(1200);
        await strict_1.default.rejects(p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            await db.query("UPDATE platform.inventory_cost_components SET currency='USD' WHERE movement_id=$1", [line]);
            await c.plan(bill, all(line), db);
            throw new Error('it was planned');
        }), /stockCost\.otherCurrency: USD/u);
    });
    await t.test('what cannot be spread or stated is refused', async () => {
        const [one, two] = [await stocked(), await stocked()];
        const bill = await c.bill(1200);
        const both = [one.line, two.line].join(',');
        /** The plan after one fact is changed in a transaction never kept. */
        const changed = (sql, values, split) => p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            strict_1.default.equal((await db.query(sql, [...values])).rowCount, 1);
            await c.plan(bill, { amount: '12', split, receipts: both }, db);
            throw new Error('it was planned');
        });
        await strict_1.default.rejects(changed("UPDATE platform.inventory_movement_facts SET base_unit_id='KG' WHERE movement_id=$1", [one.line], 'quantity'), /stockCost\.unitsDiffer/u, 'kilograms were added to pieces');
        // Another movement of the item that never reached the books.
        await p.take(one.item, '1');
        await strict_1.default.rejects(changed(`DELETE FROM platform.stock_accounting_outcomes WHERE transaction_id=(
                 SELECT transaction_id FROM platform.inventory_movement_facts WHERE item_id=$1 AND effect='issue')`, [one.item], 'value'), /stockCost\.notBooked/u, 'a movement outside the books was counted');
        const free = await p.newItem();
        await p.receive(free, [['10', '0']]);
        const [line] = await c.received(free);
        await strict_1.default.rejects(c.plan(bill, all(line)), /stockCost\.noValue/u);
        strict_1.default.equal((await c.plan(bill, {
            amount: '12',
            split: 'quantity',
            receipts: line,
        })).stocked, '1200');
    });
    await t.test('a book of ten thousand movements answers', async () => {
        const { line } = await stocked('100000');
        const bill = await c.bill(1200);
        await strict_1.default.rejects(p.scoped(async (db) => {
            await db.query("SET LOCAL session_replication_role='replica'");
            for (const [table, extra] of [
                [
                    'inventory_movement_facts',
                    `'{"effect":"issue","quantity_delta":"-1"}'::jsonb||jsonb_build_object('effective_at',s.effective_at+g*interval '1 second',
                    'recorded_at',s.recorded_at+g*interval '1 second',`,
                ],
                [
                    'inventory_cost_components',
                    "'{}'::jsonb||jsonb_build_object(",
                ],
                [
                    'stock_accounting_outcomes',
                    `'{"disposition":"zeroValue","entry_id":null,"known_minor":0}'::jsonb||jsonb_build_object(`,
                ],
            ]) {
                const key = table === 'stock_accounting_outcomes'
                    ? 'transaction_id'
                    : 'movement_id';
                const { rows } = await db.query(`SELECT string_agg(quote_ident(attname),',') AS list FROM pg_attribute
                    WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`, ['platform.' + table]);
                const list = rows[0].list;
                await db.query(`INSERT INTO platform.${table}(${list}) SELECT ${list.replace(/[^,]+/gu, 'n.$&')} FROM platform.${table} s CROSS JOIN generate_series(1,10000) g
                     CROSS JOIN LATERAL jsonb_populate_record(s,${extra}'${key}',md5('${key}'||g)::uuid)
                       ||CASE WHEN '${table}'='inventory_movement_facts' THEN jsonb_build_object('transaction_id',md5('transaction_id'||g)::uuid)
                         ELSE '{}' END) n
                    WHERE s.${key}=${key === 'movement_id' ? '$1' : '(SELECT transaction_id FROM platform.inventory_movement_facts WHERE movement_id=$1)'}`, [line]);
            }
            // Autovacuum may count these tables while the rows are not yet
            // committed; a live book's statistics know its rows.
            await db.query('ANALYZE platform.inventory_movement_facts,platform.inventory_cost_components,platform.stock_accounting_outcomes');
            const started = performance.now();
            const plan = await c.plan(bill, all(line), db);
            const took = performance.now() - started;
            // 90,000 of 100,000 are left: 10.80 of 12.00.
            strict_1.default.equal(plan.stocked, '1080');
            t.diagnostic(`a plan over 10,000 takes: ${took.toFixed(0)} ms`);
            strict_1.default.ok(took < 10_000, `${took.toFixed(0)} ms`);
            // An undo looks at each day of the same book.
            const from = performance.now();
            await db.query("SELECT north_star_internal.stock_cost_lowest($1,item_id,'2000-01-01') FROM platform.inventory_movement_facts WHERE movement_id=$2", [agent_world_js_1.COMPANY, line]);
            const days = performance.now() - from;
            t.diagnostic(`every day of it, for an undo: ${days.toFixed(0)} ms`);
            strict_1.default.ok(days < 10_000, `${days.toFixed(0)} ms`);
            throw new Error('rolled back on purpose');
        }), /rolled back on purpose/u);
    });
}, true, 'enrol'));
