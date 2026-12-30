"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-759 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: one paper of a supplier comes into stock and into
 * the books once: also after its bill was made void, after it was done by hand,
 * and when two people book the same one at the same moment. And a person who sees
 * only their own records is refused like anybody, and told of no other's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const book = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.R.paper}_action_book_it`);
(0, node_test_1.default)('BILL-FIRST-1: the same paper twice', async (t) => {
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-same-paper', (0, bill_first_design_js_1.onePaper)((0, bill_first_design_js_1.bookIt)((0, bill_first_design_js_1.billFirstDesign)())), async (w) => {
        await w.books.enable(w.operation.receive);
        const item = await w.item('REED');
        const paper = async (number, of = w.supplierId) => {
            const record = await w.paper(item, { number, of });
            await w.move(bill_first_design_js_1.R.paper, record, 'check');
            return record;
        };
        const press = async (record) => {
            await w.say(await w.look(record, book), book);
        };
        const byHand = (record) => w.move(bill_first_design_js_1.R.paper, record, 'go_by_hand');
        /** Refused, whichever way it is dealt with, and nothing was written. */
        const refused = async (record, words) => {
            const before = await w.journal();
            const arrivals = await w.all(bill_first_design_js_1.R.arrival);
            const looked = await w.look(record, book);
            strict_1.default.equal(looked.grant, undefined, 'a yes was offered');
            strict_1.default.match(JSON.stringify(looked.review, (_key, value) => value instanceof Error ? value.message : value), words);
            await strict_1.default.rejects(byHand(record), words);
            strict_1.default.deepEqual(await w.journal(), before);
            strict_1.default.deepEqual(await w.all(bill_first_design_js_1.R.arrival), arrivals);
        };
        await t.test('after its bill was made void', async () => {
            const [bills, arrivals] = [await w.all(bill_first_design_js_1.R.bill), await w.all(bill_first_design_js_1.R.arrival)];
            const first = await paper('INV-7');
            await press(first);
            await refused(await paper('INV-7'), /Another Reed papers? record/u);
            const newOf = async (type, before) => {
                const found = (await w.all(type)).filter((one) => !before.includes(one));
                strict_1.default.equal(found.length, 1);
                return found[0];
            };
            const bill = await newOf(bill_first_design_js_1.R.bill, bills);
            const arrival = await newOf(bill_first_design_js_1.R.arrival, arrivals);
            await w.voidIt(bill_first_design_js_1.R.bill, bill);
            await w.move(bill_first_design_js_1.R.paper, first, 'take_back');
            // The goods still stand: a second paper would bring them in again.
            await refused(await paper(' inv-7 '), /is Bill void already/u);
            // The arrival that stands makes the next bill.
            const again = await w.make(bill_first_design_js_1.R.arrival, arrival, bill_first_design_js_1.R.bill);
            await w.edit(bill_first_design_js_1.R.bill, again, { document_date: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1)) });
            await w.confirm(again, w.operation.issue);
            const cents = (legs) => legs
                .flatMap((one) => [...one.matchAll(/(\w+) (-?\d+)/gu)])
                .reduce((sum, [, account, amount]) => {
                sum[account] = (sum[account] ?? 0) + Number(amount);
                return sum;
            }, {});
            strict_1.default.deepEqual(cents((await w.journal()).map((one) => one.slice(12))), { inventory_asset: 12000, accrued_liability: 0, payable: -12000 }, 'the goods and the bill stand once');
            await w.agree('billed again');
        });
        await t.test('after it was done by hand', async () => {
            await byHand(await paper('INV-8'));
            await refused(await paper('INV-8'), /is By hand already/u);
        });
        await t.test('another supplier may use the number', async () => {
            await press(await paper('INV-8', await w.supplier('OTHER')));
            await w.agree('another supplier');
        });
        await t.test('two papers of one number at the same moment', async () => {
            const papers = [await paper('INV-9'), await paper('INV-9')];
            const before = (await w.journal()).length;
            const looked = [];
            for (const one of papers)
                looked.push(await w.look(one, book));
            const ends = await Promise.allSettled(looked.map((one) => w.say(one, book)));
            strict_1.default.deepEqual(ends.map(({ status }) => status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            strict_1.default.equal((await w.journal()).length, before + 2);
        });
        await t.test('two done by hand at the same moment', async () => {
            const papers = [await paper('INV-10'), await paper('INV-10')];
            const blocker = await w.pool.connect();
            const waits = async () => (await w.pool.query(`SELECT FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`)).rowCount;
            try {
                await blocker.query('BEGIN');
                // The first is through its check and stops before it is done.
                await blocker.query('LOCK TABLE platform.trust_business_change_documents IN SHARE MODE');
                const first = byHand(papers[0]);
                while (!(await waits()))
                    await (0, promises_1.setTimeout)(25);
                const second = byHand(papers[1]).then(() => 'taken', () => 'refused');
                await Promise.race([second, (0, promises_1.setTimeout)(5_000)]);
                await blocker.query('COMMIT');
                await first;
                strict_1.default.equal(await second, 'refused', 'both were taken');
            }
            finally {
                await blocker.query('ROLLBACK');
                blocker.release();
            }
        });
    });
});
(0, node_test_1.default)('BILL-FIRST-1: who sees only their own records is told of no other one', async () => {
    // Ben's role sees the jobs that name him; one number is dealt with once.
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('bill-first-own-records', (0, role_reads_fixture_js_1.roleReadsRelease)(role_reads_fixture_js_1.ownJobs, {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        field: { label: 'Number', type: 'text' },
    }, {
        kind: 'guardMove',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        action: 'Finish',
        requires: {
            kind: 'noOther',
            same: [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_number`)],
            states: ['Done'],
        },
    }));
    const job = (name, number, worker) => w.made(role_reads_fixture_js_1.JOB, { name, value: '1', number }, worker === undefined ? {} : { technician: worker });
    const done = async (name, number, worker) => {
        const id = await job(name, number, worker);
        const finished = await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', id);
        strict_1.default.equal(finished.outcome, 'succeeded');
        return id;
    };
    /** All that a refused press tells, as text; the job stays as it was. */
    const refused = async (who, id) => {
        const before = await w.get(w.ana, role_reads_fixture_js_1.JOB, id);
        let told = '';
        await strict_1.default.rejects(w.act(who, role_reads_fixture_js_1.JOB, 'action_finish', id), (error) => {
            told = JSON.stringify([error.message, error.details, error]);
            return true;
        });
        strict_1.default.deepEqual(await w.get(w.ana, role_reads_fixture_js_1.JOB, id), before);
        return told;
    };
    const mine = await done('Own letter', 'F-1', w.ben.worker);
    strict_1.default.match(await refused(w.ben, await job('Second', 'F-1', w.ben.worker)), /Another Jobs? record with this Number is Done already \(Own letter\)\./u);
    strict_1.default.ok(mine);
    for (const [number, worker] of [
        ['F-2', w.ana.worker],
        ['F-3', undefined],
    ]) {
        const other = await done('First letter', number, worker);
        const later = await job('Later', number, w.ben.worker);
        const told = await refused(w.ben, later);
        strict_1.default.match(told, /Another one is Done already\./u);
        strict_1.default.ok(!told.includes('First letter') && !told.includes(other), `a record of somebody else was named: ${told}`);
        // Who sees every job is told which one it is.
        strict_1.default.match(await refused(w.ana, later), /already \(First letter\)\./u);
    }
});
