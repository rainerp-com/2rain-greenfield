"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-510 (estimate 260 s)
/**
 * RETURN-PART-1: putting back part of a slip, in a company whose stock is in
 * the books: what is refused, retried, raced, held and released, and what the
 * job, the receipt under the parts and the stock check see afterwards.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const quantityRefusal = (sentence) => (error) => {
    strict_1.default.equal(error.code, 'INVENTORY_DOCUMENT_RETURN_QUANTITY', String(error));
    strict_1.default.ok(String(error).endsWith(sentence), String(error));
    return true;
};
(0, node_test_1.default)('a part return is judged on what is out now, waits alone and leaves the rest counted', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const { pool, scope, cost: job } = w;
    await t.test('what cannot come back is refused in words', async () => {
        const slip = await p.slipOf('7', [['7', '5']]);
        const other = await p.slipOf('1', [['1', '5']]);
        const { line } = slip;
        await strict_1.default.rejects(p.reviewBack(slip, [{ line, quantity: '0' }]), quantityRefusal('Enter a quantity above zero for each line to put back.'));
        await strict_1.default.rejects(p.reviewBack(slip, [{ line: other.line, quantity: '1' }]), quantityRefusal('A line to put back is not a line of this slip.'), 'a line of another slip was accepted');
        await strict_1.default.rejects(p.reviewBack(slip, [
            { line, quantity: '1' },
            { line, quantity: '1' },
        ]), quantityRefusal('Each line can be put back once on one slip.'));
        await p.putBack(slip, '3');
        await strict_1.default.rejects(p.reviewBack(slip, [{ line, quantity: '5' }]), quantityRefusal('Only 4 is still out, not 5.'));
        await p.putBack(slip);
        strict_1.default.deepEqual((await p.returns(slip)).map((r) => [r.quantity, r.minor]), [
            ['3', '1500'],
            ['4', '2000'],
        ], 'nothing typed is everything still out');
        await strict_1.default.rejects(p.reviewBack(slip, []), quantityRefusal('Everything taken with this slip is already back.'));
    });
    await t.test('a retry answers with its own return, also after a later one', async () => {
        const slip = await p.slipOf('7', [['7', '5']]);
        const key = (0, node_crypto_1.randomUUID)();
        const all = await p.reviewBack(slip, []);
        const first = await p.reviewBack(slip, [
            { line: slip.line, quantity: '2' },
        ]);
        const posted = await p.confirm(first, key);
        await strict_1.default.rejects(p.confirm(all), { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' }, 'a review of 7 put back 5');
        await p.putBack(slip, '4');
        for (const again of [key, (0, node_crypto_1.randomUUID)()])
            strict_1.default.deepEqual((await p.confirm(first, again)).trust, posted.trust, 'the retry was judged on what is left');
        strict_1.default.deepEqual((await p.returns(slip)).map((r) => r.quantity), ['2', '4']);
    });
    await t.test('two people putting back 4 of 7 at once: one posts, one reviews again', async () => {
        const slip = await p.slipOf('7', [['7', '5']]);
        const lines = [{ line: slip.line, quantity: '4' }];
        const reviews = [
            await p.reviewBack(slip, lines),
            await p.reviewBack(slip, lines),
        ];
        const race = await Promise.allSettled(reviews.map((r) => p.confirm(r)));
        strict_1.default.deepEqual(race.map((r) => r.status).sort(), [
            'fulfilled',
            'rejected',
        ]);
        strict_1.default.deepEqual((await p.returns(slip)).map((r) => [r.quantity, r.minor]), [['4', '2000']]);
    });
    await t.test('the receipt under parts still out stays; all back frees it', async () => {
        const item = await p.newItem();
        const { receipt } = await p.receive(item, [['7', '5']]);
        const slip = await p.take(item, '7');
        const returnable = () => p.scoped((db) => db.query(`SELECT north_star_internal.stock_require_receipt_returnable($1,$2,$3,m.transaction_id)
                     FROM platform.inventory_movement_facts m WHERE m.source_record_id=$4`, [scope.t, scope.e, agent_world_js_1.COMPANY, receipt]));
        await p.putBack(slip, '2');
        await strict_1.default.rejects(returnable(), /stockAccounting\.receiptInUse/u, 'the receipt under 5 parts still out could be reversed');
        await p.putBack(slip);
        await returnable();
    });
    await t.test('a held part releases its own cents; the other parts do not wait', async () => {
        const slip = await p.slipOf('7', [['7', '5']]);
        const costAccount = (active) => p.scoped((db) => p.account(db, p.accounts.cost, '5000', 'cost_of_sales', active));
        await costAccount(false);
        let held;
        let release;
        try {
            held = await p.putBack(slip, '2');
            strict_1.default.deepEqual(await p.journal(held.id), []);
            strict_1.default.equal((await p.agrees('with a part held')).held_minor, '1000');
            const { tx } = (await p.returns(slip))[0];
            release = () => p.scoped((db) => db.query('SELECT north_star_internal.stock_release_hold($1,$2,clock_timestamp())', [agent_world_js_1.COMPANY, tx]));
            await strict_1.default.rejects(release(), /ledger\.accountInactive/u);
        }
        finally {
            // The next cases post too, whatever this one found.
            await costAccount(true);
        }
        const free = await p.putBack(slip, '1');
        strict_1.default.equal((await p.journal(free.id))[0].amount, '500');
        await release();
        strict_1.default.deepEqual((await p.journal(held.id)).map((l) => [
            l.reason,
            l.account,
            l.side,
            l.amount,
            l.named,
        ]), [
            ['stock.release', 'cost', 'C', '1000', job],
            ['stock.release', 'asset', 'D', '1000', null],
        ], 'the release posted another amount than the held part');
        strict_1.default.equal((await p.agrees('after the release')).held_minor, '0');
    });
    await t.test('a closed ledger holds the part', async () => {
        const slip = await p.slipOf('2', [['2', '5']]);
        const closed = (value) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, `UPDATE platform.ledger_companies SET closed_through=${value} WHERE company_id=$1`, [agent_world_js_1.COMPANY]);
        await closed('current_date+1');
        try {
            await p.putBack(slip, '1');
        }
        finally {
            await closed('NULL');
        }
        strict_1.default.equal((await p.returns(slip))[0].outcome, 'held');
    });
    await t.test('part comes back from an archived job, at the same cents and on that job', async () => {
        // JOB-MARK-1: 4 of 10 parts at 40.00, 160.00 of 400.00. The mark is
        // copied from the entry the goods went out with, as a whole return's
        // always was, so an archive in between does not decide.
        const own = await w.createHeader();
        const item = await p.newItem();
        await p.receive(item, [['10', '40']]);
        const drafted = await w.draft('10', undefined, false, item, own);
        await w.post(await w.review(drafted.id));
        const slip = { id: drafted.id, line: drafted.line, item };
        const archive = (id, value) => pool.query(`UPDATE ${w.table(w.f.block.header.entity)} SET archived_at=${value} WHERE record_id=$1`, [id]);
        const cost = async () => (await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS net
                     FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s USING (tenant_id,environment_id,company_id)
                    WHERE s.set_id=l.dimension_set_id AND s.members->0->>'recordId'=$1`, [own])).rows[0].net;
        strict_1.default.equal(await cost(), '40000');
        await archive(own, 'clock_timestamp()');
        const back = await p.putBack(slip, '4').then(() => 'admitted', (error) => String(error));
        strict_1.default.equal(back, 'admitted', `part of the goods cannot come back from an archived job: ${back}`);
        strict_1.default.equal(await cost(), '24000', 'the job does not hold 400.00 less 160.00');
        await p.putBack(slip, '6');
        strict_1.default.equal(await cost(), '0');
        strict_1.default.equal((await p.returns(slip)).length, 2);
        // A job chosen by a person is refused as before.
        const fresh = await w.createHeader();
        const next = await p.newItem();
        await p.receive(next, [['1', '5']]);
        const taken = await w.draft('1', undefined, false, next, fresh);
        const reviewed = await w.review(taken.id);
        await archive(fresh, 'clock_timestamp()');
        await strict_1.default.rejects(w.post(reviewed), 
        // The slip of an archived job is not even read; the ledger's own
        // question is proved by `job-chosen-is-still-asked`.
        { message: 'Unavailable' }, 'new goods were booked on an archived job');
    });
    await t.test('the job keeps the cost of what is still out', async () => {
        const own = await w.createHeader();
        const item = await p.newItem();
        await p.receive(item, [
            ['1', '3.34'],
            ['2', '3.33'],
        ]);
        const drafted = await w.draft('3', undefined, false, item, own);
        await w.post(await w.review(drafted.id));
        const slip = { id: drafted.id, line: drafted.line, item };
        const cost = async () => {
            const pl = (await w.world.read(w.f.name, own))
                .costObjectProfitAndLoss;
            strict_1.default.ok(pl?.status === 'available');
            return [pl.totals?.[0]?.cost, pl.partsNotIncluded];
        };
        const seen = [await cost()];
        for (let i = 0; i < 3; i += 1) {
            await p.putBack(slip, '1');
            seen.push(await cost());
        }
        strict_1.default.deepEqual(seen, [
            ['10.00', 0],
            ['6.67', 0],
            ['3.33', 0],
            ['0.00', 0],
        ]);
    });
    await t.test('the stock check names a part whose cents are not its share', async () => {
        const slip = await p.slipOf('7', [['7', '5']]);
        await p.putBack(slip, '2');
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope.t, scope.e]);
            await db.query("SET LOCAL session_replication_role='replica'");
            // The cent is wrong in the fact, the decision and the journal alike.
            await db.query(`WITH m AS (SELECT * FROM platform.inventory_movement_facts WHERE effect='return' AND source_line_id=$1),
                   k AS (UPDATE platform.inventory_cost_components k SET minor_delta=1001 FROM m WHERE k.movement_id=m.movement_id),
                   l AS (UPDATE platform.ledger_lines l SET amount=1001 FROM platform.stock_accounting_outcomes o,m
                     WHERE o.transaction_id=m.transaction_id AND l.entry_id=o.entry_id)
                 UPDATE platform.stock_accounting_outcomes o SET known_minor=1001 FROM m WHERE o.transaction_id=m.transaction_id`, [slip.line]);
            const { rows } = await db.query('SELECT first_movement FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
            strict_1.default.ok(rows[0]?.first_movement, 'a wrong cent went unnoticed');
        }
        finally {
            await db.query('ROLLBACK');
            db.release();
        }
    });
}, true, 'enrol'));
