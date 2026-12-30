"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-214 (estimate 420 s)
/**
 * A company that keeps its stock in the books. One confirmation of a list takes
 * the parts at their cost AND issues the invoice: two journal entries in one
 * transaction (LEDGER-ENTRIES-1). Both or neither; each as its own button
 * writes it; and beside whoever posts, closes or adds freight at that moment
 * without stopping them. And opening its review never stops Issue by hand
 * (STEPS-2, S2): both take the number series before the books.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const stock_serializer_js_1 = require("../../packages/postgres-provider/src/stock-serializer.js");
const builder_stock_books_js_1 = require("../helpers/builder-stock-books.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const inventory_valuation_fixture_js_1 = require("../helpers/inventory-valuation-fixture.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
(0, node_test_1.default)('a list with a costed slip and an invoice, beside Issue by hand', async (t) => {
    const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const { before, steps } = (0, step_posting_fixture_js_1.withFollowUp)((0, step_posting_fixture_js_1.postingBefore)([tax, posting], { costed: true, ways: true }));
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('step-posting-locks', (0, step_posting_fixture_js_1.postingRelease)(before, [(0, step_posting_fixture_js_1.dateInvoice)(before), ...(0, step_posting_fixture_js_1.settleSteps)(before), ...steps], builder_stock_books_js_1.withReceiptBooks));
    await s.books();
    await s.costedStock();
    const { admin, company, confirm, left, newOrder, review } = s;
    const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${s.table(`${agent_world_js_1.NS}:entity.party`)} LIMIT 1`)).rows[0].id;
    // Enough for every list and slip below, at the same average cost.
    await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item: s.item,
        location: s.van,
        customer: supplier,
        scope: s.company,
        invoke: s.world.invoke,
        create: (local, values, relations) => s.world.create(local, values, relations),
    }, { costs: ['10', '10'] });
    // Another item, which nobody takes here: it is only named on a job.
    const named = await s.master('item', {
        [`${agent_world_js_1.NS}:field.item_sku`]: 'NAMED-1',
        [`${agent_world_js_1.NS}:field.item_name`]: 'Named only',
    });
    // And one that nobody has put on a job.
    const shelf = await s.master('item', {
        [`${agent_world_js_1.NS}:field.item_sku`]: 'SHELF-1',
        [`${agent_world_js_1.NS}:field.item_name`]: 'On the shelf',
    });
    const parts = { kind: `${agent_world_js_1.NS}:option.custom_work_order_lines_kind_parts` };
    const order = async (label, amount = '20') => (await newOrder(label, [['1', amount]], parts)).id;
    /** A job that names the other item as its spare: on none of its lines. */
    const naming = async (label) => {
        const id = await order(label);
        await admin.query(`UPDATE ${s.table(`${agent_world_js_1.NS}:entity.custom_work_order`)} SET ${s.relation(`${agent_world_js_1.NS}:relation.custom_work_order_spare`)}=$2 WHERE record_id=$1`, [id, named]);
        return id;
    };
    /** One more line of a job, not billed yet. */
    const more = (label, id) => s.create('work_order_lines', {
        line_number: '2',
        part: `${label} 2`,
        qty: '1',
        amount: '5',
        done_on: '2026-01-05',
        ...parts,
    }, { parent: id, item: s.item });
    const finish = (id) => review('work_order', 'finish', id);
    /** The list that also makes a record: it names the client and each item. */
    const writeOff = (id) => review('work_order', 'write_off', id);
    const why = (prepared) => JSON.stringify(prepared.review.actionLines?.map((line) => [
        line.outcome,
        String(line.refusal?.stack),
    ]));
    /** Every entry in the order of its number: what made it, and its lines. */
    const journal = async () => (await admin.query(`SELECT x.entry_number::int AS n, x.reason_code AS reason,
                array_agg(a.account_code || ' ' || l.side || ' ' || l.amount ORDER BY a.account_code, l.side) AS lines
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY x.entry_number, x.reason_code ORDER BY x.entry_number`)).rows;
    /** The numbers run on, every entry balances, and each balance is the sum of
     * its lines. */
    const sound = async (what) => {
        const all = await journal();
        strict_1.default.deepEqual(all.map(({ n }) => n), all.map((_, at) => at + 1), `${what}: a journal number is missing`);
        strict_1.default.equal(await s.count(`SELECT count(*) AS n FROM (SELECT entry_id FROM platform.ledger_lines GROUP BY entry_id
           HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END)<>0) odd`), 0, what);
        strict_1.default.equal(await s.count(`SELECT abs(sum(debit_total)-(SELECT sum(amount) FROM platform.ledger_lines WHERE side='D'))
              + abs(sum(credit_total)-(SELECT sum(amount) FROM platform.ledger_lines WHERE side='C')) AS n FROM platform.ledger_balances`), 0, `${what}: the balances are not the sum of the lines`);
        return all;
    };
    /** Somebody else at the database, in the company's own environment. */
    const other = async () => {
        const client = await admin.connect();
        await client.query('BEGIN');
        await client.query(`SELECT set_config('north_star.tenant_id',tenant_id::text,true), set_config('north_star.environment_id',environment_id::text,true)
         FROM platform.active_release_pointers WHERE tenant_id=$1`, [s.tenant]);
        return client;
    };
    /** Until a connection waits for a lock this one holds. */
    const waitsFor = async (holder) => {
        const { rows } = await holder.query('SELECT pg_backend_pid() AS pid');
        for (let at = 0; at < 400; at += 1) {
            if (await s.count('SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [rows[0].pid]))
                return;
            await new Promise((next) => setTimeout(next, 25));
        }
        strict_1.default.fail('the list never waited');
    };
    const entries = () => s.count('SELECT count(*) AS n FROM platform.ledger_entries');
    /** Until so many connections wait for a lock of another one. */
    const waiting = async (wanted) => {
        for (let at = 0; at < 200; at += 1) {
            const blocked = await s.count(`SELECT count(*) AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0`);
            if (blocked >= wanted)
                return;
            await new Promise((next) => setTimeout(next, 50));
        }
        strict_1.default.fail(`never ${String(wanted)} connections waiting`);
    };
    await t.test('L1: the cost of the parts and the invoice are two journal entries: one confirmation of Finish writes both, and by their own buttons they are the same', async () => {
        const { id } = await newOrder('L1', [['1', '20']], parts);
        const [held, had] = [await entries(), await s.onHand()];
        const shown = await s.page(id);
        strict_1.default.doesNotMatch(shown.text, /Nothing was done|one entry at a time/u);
        strict_1.default.deepEqual([await entries(), await s.onHand(), await left('L1', id)], [held, had, { stage: 'open', slips: [], invoices: [], onHand: had }], 'the stock engine kept what the list gave back');
        await shown.confirm();
        strict_1.default.equal(await entries(), held + 2);
        strict_1.default.deepEqual(await left('L1', id), {
            stage: 'done',
            slips: ['taken'],
            invoices: [['FN-000001', '21', 'open']],
            onHand: had - 1,
        });
        const { id: byHand } = await newOrder('L1h', [['1', '20']], parts);
        strict_1.default.equal(await (await s.draftByHand('L1h', byHand))(), 'done');
        await s.takeByHand(byHand);
        strict_1.default.equal(await entries(), held + 4);
        strict_1.default.deepEqual(await left('L1h', byHand), {
            stage: 'open',
            slips: ['taken'],
            invoices: [['FN-000002', '21', 'open']],
            onHand: had - 2,
        });
    });
    await t.test('L2: somebody opens the review of such a list while another person issues an invoice of the same customer: the invoice is issued, and the review answers', async () => {
        const { id: other } = await newOrder('L2b', [['1', '20']], parts);
        const issueByHand = await s.draftByHand('L2b', other);
        const { id } = await newOrder('L2a', [['1', '30']], parts);
        const gate = await s.admin.connect();
        try {
            await gate.query('BEGIN');
            await gate.query('SELECT 1 FROM platform.open_item_number_counters FOR UPDATE');
            const byHand = issueByHand();
            await waiting(1);
            const opened = review('work_order', 'finish', id);
            await waiting(2);
            await gate.query('COMMIT');
            const [issued, prepared] = await Promise.all([byHand, opened]);
            const answer = prepared.review.actionLines.at(-1);
            strict_1.default.deepEqual([issued, answer.outcome], ['done', 'run'], 'the review and Issue by hand stopped each other');
            strict_1.default.ok(prepared.grant);
        }
        finally {
            gate.release();
        }
    });
    await t.test('E1: the person reads both postings and confirms once: two entries, one after the other, each exactly as its own button writes it', async () => {
        const byHand = await order('E1h');
        strict_1.default.equal(await (await s.draftByHand('E1h', byHand))(), 'done');
        await s.takeByHand(byHand);
        const single = (await journal()).slice(-2);
        const had = await s.onHand();
        const id = await order('E1');
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        strict_1.default.deepEqual((await journal()).slice(-2), single, 'a review posted');
        const done = await confirm('work_order', 'finish', prepared);
        strict_1.default.equal(done.outcome, 'done', done.why);
        const all = await sound('E1');
        const both = all.slice(-2);
        strict_1.default.deepEqual(both.map(({ reason }) => reason), ['stock.shipment', 'openItem.issue']);
        for (const { reason, lines } of both)
            strict_1.default.deepEqual(lines, single.find((one) => one.reason === reason).lines, reason);
        strict_1.default.deepEqual(await left('E1', id), {
            stage: 'done',
            slips: ['taken'],
            invoices: [['FN-000005', '21', 'open']],
            onHand: had - 1,
        });
    });
    await t.test('E2: the same press twice at once, and once more: each entry is written once', async () => {
        const id = await order('E2');
        const held = (await journal()).length;
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const key = (0, node_crypto_1.randomUUID)();
        const press = () => confirm('work_order', 'finish', prepared, key);
        await Promise.all([press(), press()]);
        const last = await press();
        strict_1.default.equal(last.outcome, 'done', last.why);
        strict_1.default.equal((await sound('E2')).length, held + 2);
    });
    const releaseId = async (client) => (await client.query('SELECT release_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1', [s.tenant])).rows[0].id;
    const books = (mode) => (client) => client.query(`SELECT 1 FROM platform.ledger_companies WHERE company_id=$1 FOR ${mode}`, [company]);
    /** Who posts one entry holds these rows of his own, and then waits for the
     * books: the list must want them before it holds the books. */
    const singles = [
        {
            who: 'freight added to the same item (stock_cost_lock)',
            holds: (client) => client.query(`SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1 FOR NO KEY UPDATE`, [s.item]),
            wants: async (client) => client.query('SELECT north_star_internal.stock_cost_lock($1,$2,$3)', [
                await releaseId(client),
                company,
                [s.item],
            ]),
        },
        {
            who: 'a slip by hand of another part, which has the stock period',
            holds: (client) => client.query(`SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.inventory_period_lock`)} WHERE legal_entity_id=$1 FOR NO KEY UPDATE`, [company]),
            wants: books('SHARE'),
        },
        {
            who: 'Issue by hand, which has the number series',
            holds: async (client) => {
                const { rows } = await client.query(`SELECT 'northstar.openitem:number:' || tenant_id || ':' || environment_id || ':' || legal_entity_id || ':' || sequence_id AS key
             FROM platform.open_item_number_counters WHERE legal_entity_id=$1`, [company]);
                strict_1.default.equal(rows.length, 1);
                await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [rows[0].key]);
            },
            wants: books('SHARE'),
        },
        {
            who: 'a slip by hand of an item that the job only names',
            holds: (client) => client.query(`SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1 FOR NO KEY UPDATE`, [named]),
            wants: books('SHARE'),
        },
        {
            who: 'a list of another job that also changes the client',
            holds: (client) => client.query(`SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.custom_client`)} WHERE record_id=$1 FOR UPDATE`, [s.client]),
            wants: books('SHARE'),
        },
        {
            who: 'Close, which wants the books alone',
            holds: books('UPDATE'),
            wants: books('UPDATE'),
        },
    ];
    for (const [at, { who, holds, wants }] of singles.entries())
        await t.test(`E3.${String(at + 1)}: beside ${who}: he goes on, then the list posts both`, async () => {
            const id = await naming(`E3-${String(at)}`);
            const held = (await journal()).length;
            const prepared = await writeOff(id);
            strict_1.default.ok(prepared.grant, why(prepared));
            const single = await other();
            try {
                await holds(single);
                const list = confirm('work_order', 'write_off', prepared);
                await waitsFor(single);
                await wants(single);
                await single.query('COMMIT');
                const done = await list;
                strict_1.default.equal(done.outcome, 'done', done.why);
            }
            finally {
                await single.query('ROLLBACK');
                single.release();
            }
            strict_1.default.equal((await sound(who)).length, held + 2);
        });
    await t.test('E3.p: once the list has its plan it waits for nobody: whatever row of the application another person can still take, the list does not want it', async () => {
        const id = await naming('E3p');
        // It bills onto a draft that is open already, with a line on it.
        await s.billByHand('E3p', id);
        await more('E3p', id);
        const prepared = await writeOff(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        // The books row is the last lock of the plan: held here, the list has
        // all the others and waits for this one.
        const [last, rest] = [await other(), await other()];
        try {
            await books('SHARE')(last);
            const list = confirm('work_order', 'write_off', prepared);
            await waitsFor(last);
            const { rows } = await rest.query(`SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE c.relkind='r' AND n.nspname='north_star_module' ORDER BY 1`);
            // Whoever writes these has the stock key of the item and place first.
            const behindTheKey = [
                'posted_stock_balance',
                'reservation_balance',
            ].map((local) => s.table(`${agent_world_js_1.NS}:entity.${local}`).replaceAll('"', ''));
            let taken = 0;
            for (const { name } of rows)
                if (!behindTheKey.includes(name))
                    taken +=
                        (await rest.query(`SELECT 1 FROM ${name} FOR UPDATE SKIP LOCKED`))
                            .rowCount ?? 0;
            strict_1.default.ok(taken > 50, `only ${String(taken)} rows to take`);
            await last.query('COMMIT');
            const waited = waitsFor(rest).then(async () => (await admin.query('SELECT query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0')).rows
                .map(({ query }) => query)
                .join(' | '), () => '');
            const done = await Promise.race([
                list,
                waited.then((blocked) => ({
                    outcome: blocked ? `it waits: ${blocked}` : 'never',
                    why: '',
                })),
            ]);
            strict_1.default.equal(done.outcome, 'done', done.why);
        }
        finally {
            await last.query('ROLLBACK');
            await rest.query('ROLLBACK');
            last.release();
            rest.release();
        }
    });
    await t.test('E3.s: a line gets another item after the stock was locked, and somebody has that stock: the review says try again and does not wait', async () => {
        const id = await naming('E3s');
        const [writer, taker] = [await other(), await other()];
        try {
            const { rows } = await writer.query("SELECT current_setting('north_star.tenant_id') AS tenant, current_setting('north_star.environment_id') AS environment");
            await (0, stock_serializer_js_1.acquireStockIdentityLocks)(taker, [
                {
                    tenantId: rows[0].tenant,
                    environmentId: rows[0].environment,
                    legalEntityId: company,
                    itemId: shelf,
                    locationId: s.van,
                },
            ]);
            const held = await journal();
            // Not committed: the list locks the stock of the old item, and then
            // waits for this line.
            const lines = `${agent_world_js_1.NS}:entity.custom_work_order_lines`;
            await writer.query(`UPDATE ${s.table(lines)} SET ${s.relation(`${agent_world_js_1.NS}:relation.custom_work_order_lines_item`)}=$2
            WHERE ${s.relation(`${agent_world_js_1.NS}:relation.custom_work_order_lines_parent`)}=$1
              AND ${s.relation(`${agent_world_js_1.NS}:relation.custom_work_order_lines_item`)}=$3`, [id, shelf, s.item]);
            // A review compares no draft with what a person read, so nothing but
            // this question stands between it and that stock.
            const list = writeOff(id).then((prepared) => ({
                outcome: prepared.grant
                    ? 'a yes'
                    : prepared.review.actionLines.map((line) => line.outcome).join(),
                why: why(prepared),
            }));
            await waitsFor(writer);
            await writer.query('COMMIT');
            const done = await Promise.race([
                list,
                waitsFor(taker).then(() => ({ outcome: 'it waits for that stock', why: '' }), () => ({ outcome: 'never', why: '' })),
            ]);
            strict_1.default.match(done.outcome, /^tryAgain/u, done.why);
            strict_1.default.deepEqual(await journal(), held);
            strict_1.default.equal((await left('E3s', id)).stage, 'open');
        }
        finally {
            await writer.query('ROLLBACK');
            await taker.query('ROLLBACK');
            writer.release();
            taker.release();
        }
    });
    await t.test('E3.w: the books are not free for four seconds: try again, and nothing is written', async () => {
        const id = await order('E3w');
        const prepared = await finish(id);
        const held = await journal();
        const closing = await other();
        try {
            await books('UPDATE')(closing);
            const done = await confirm('work_order', 'finish', prepared);
            strict_1.default.equal(done.outcome, 'MODULE_LINKED_STEP_REFUSED:tryAgain', done.why);
        }
        finally {
            await closing.query('ROLLBACK');
            closing.release();
        }
        strict_1.default.deepEqual(await journal(), held);
        strict_1.default.equal((await left('E3w', id)).stage, 'open');
    });
    await t.test('E3.c: the plan itself: it holds the item and the stock period of the company, nothing where only one entry is written, and it covers a slip only with each of its items', async () => {
        const planner = await other();
        const free = async (sql, args) => (await admin.query(`${sql} FOR UPDATE SKIP LOCKED`, [...args]))
            .rowCount;
        const period = `SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.inventory_period_lock`)} WHERE legal_entity_id=$1`;
        const items = `SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1`;
        const plan = async (slips, taken, invoices = 1) => planner.query("SELECT platform.ledger_plan_entries($1,$2,$3,$4,$5,'{}')", [await releaseId(planner), company, slips, taken, invoices]);
        try {
            await planner.query('SAVEPOINT plan');
            await plan(1, [s.item]);
            strict_1.default.equal(await free(items, [s.item]), 0, 'the item is free');
            strict_1.default.equal(await free(period, [company]), 0, 'the period is free');
            strict_1.default.equal(await free(items, [named]), 1);
            const shared = async (sql, args) => (await admin.query(`${sql} FOR SHARE SKIP LOCKED`, [...args]))
                .rowCount;
            strict_1.default.deepEqual([await shared(items, [s.item]), await shared(period, [company])], [0, 0], 'two plans could share a row, and then wait for each other');
            await planner.query('ROLLBACK TO SAVEPOINT plan');
            await plan(1, [s.item], 0);
            strict_1.default.equal(await free(period, [company]), 1, 'one entry has a plan');
            // The stored slip of E1 against a plan with and without its item.
            const { rows } = await planner.query("SELECT record_id::text AS id FROM platform.ledger_entries WHERE reason_code='stock.shipment' ORDER BY entry_number LIMIT 1");
            const planned = async (taken, reasonCode) => {
                await plan(1, taken);
                const answer = await planner.query("SELECT north_star_internal.ledger_entry_planned($1,'posting','[]',$2,NULL) AS planned", [
                    company,
                    JSON.stringify({
                        reasonCode,
                        sourceTypeId: 'northstar.stock:transaction',
                        recordId: rows[0].id,
                    }),
                ]);
                await planner.query('ROLLBACK TO SAVEPOINT plan');
                return answer.rows[0].planned;
            };
            strict_1.default.equal(await planned([s.item], 'stock.shipment'), true);
            strict_1.default.equal(await planned([named], 'stock.shipment'), false, 'an item outside the plan');
            for (const other of ['stock.receipt', 'stock.shipmentMirror'])
                strict_1.default.equal(await planned([s.item], other), false, other);
        }
        finally {
            await planner.query('ROLLBACK');
            planner.release();
        }
    });
    await t.test('E4: lists, reviews, Issue by hand and slips by hand at once: each is done or told to try again, and nothing is half done', async () => {
        const held = (await journal()).length;
        const labels = ['a', 'b', 'c'].map((one) => `E4${one}`);
        const lists = [];
        for (const label of labels) {
            const id = await order(label);
            lists.push({ label, id, prepared: await finish(id) });
        }
        const issues = [];
        for (const n of [1, 2])
            issues.push(await s.draftByHand(`E4i${String(n)}`, await order(`E4i${String(n)}`)));
        const slips = [];
        for (const n of [1, 2])
            slips.push(await order(`E4s${String(n)}`));
        const watched = await order('E4r');
        const [done, issued] = await Promise.all([
            Promise.all(lists.map(({ prepared }) => confirm('work_order', 'finish', prepared, (0, node_crypto_1.randomUUID)()))),
            Promise.all(issues.map((issue) => issue())),
            Promise.all([finish(watched), finish(watched)]),
        ]);
        const taken = await Promise.all(slips.map((id) => s.takeByHand(id).then(() => 'done', (error) => String(error.code))));
        t.diagnostic(JSON.stringify([done.map((one) => one.outcome), issued, taken]));
        for (const [at, { outcome }] of done.entries()) {
            const { label, id } = lists[at];
            const after = await left(label, id);
            if (outcome === 'done')
                strict_1.default.deepEqual([after.stage, after.slips, after.invoices.length], ['done', ['taken'], 1]);
            else {
                strict_1.default.equal(outcome, 'MODULE_LINKED_STEP_REFUSED:tryAgain');
                strict_1.default.deepEqual([after.stage, after.slips, after.invoices], ['open', [], []]);
            }
        }
        const posted = 2 * done.filter(({ outcome }) => outcome === 'done').length +
            [...issued, ...taken].filter((outcome) => outcome === 'done').length;
        strict_1.default.ok(posted >= 2);
        strict_1.default.equal((await sound('E4')).length, held + posted);
    });
    await t.test('E5: the invoice cannot be posted (an inactive account, a closed period): the slip’s entry is gone too, and no number of the journal or the invoices is used', async () => {
        const id = await order('E5');
        const held = await journal();
        const had = await s.onHand();
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const active = (value) => admin.query(`UPDATE platform.ledger_accounts SET active=${String(value)} WHERE account_code='4000'`);
        const close = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [company, through]);
        const refused = async (what) => {
            const answer = await confirm('work_order', 'finish', prepared);
            strict_1.default.notEqual(answer.outcome, 'done', what);
            strict_1.default.deepEqual(await journal(), held, what);
            strict_1.default.deepEqual(await left('E5', id), {
                stage: 'open',
                slips: [],
                invoices: [],
                onHand: had,
            });
        };
        await active(false);
        await refused('inactive');
        await active(true);
        await close('2099-12-31');
        await refused('closed');
        await close(null);
        const done = await confirm('work_order', 'finish', await finish(id));
        strict_1.default.equal(done.outcome, 'done', done.why);
        const all = await sound('E5');
        strict_1.default.equal(all.length, held.length + 2);
        const numbers = await s.count('SELECT max(value)-count(*) AS n FROM platform.open_item_issued_numbers');
        strict_1.default.equal(numbers, 0, 'a refused list left a gap in the invoices');
    });
    await t.test('E6: afterwards each of the two is undone on its own: the invoice voided, and later the parts put back', async () => {
        const id = await order('E6');
        const had = await s.onHand();
        const done = await confirm('work_order', 'finish', await finish(id));
        strict_1.default.equal(done.outcome, 'done', done.why);
        const held = await journal();
        const [slip, invoice] = held.slice(-2);
        const opposite = (lines) => lines
            .map((line) => line.replace(/ ([DC]) /u, (_, side) => side === 'D' ? ' C ' : ' D '))
            .sort();
        await s.press('invoice', 'action_void', await s.invoiceOf('E6'), {
            arguments: {},
        });
        const voided = await sound('E6 void');
        strict_1.default.equal(voided.length, held.length + 1);
        strict_1.default.deepEqual([...voided.at(-1).lines].sort(), opposite(invoice.lines));
        strict_1.default.equal(await s.onHand(), had - 1, 'the void moved parts');
        await s.putBack(id);
        const back = await sound('E6 back');
        strict_1.default.equal(back.length, held.length + 2);
        strict_1.default.deepEqual([...back.at(-1).lines].sort(), opposite(slip.lines));
        strict_1.default.equal(await s.onHand(), had);
    });
    const deadlocks = await s.count('SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()');
    const ended = () => s.count('SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()');
    /** Holds the books of the company until it is told to let go. */
    const atTheBooks = async () => {
        const gate = await admin.connect();
        await gate.query('BEGIN');
        await gate.query('SELECT 1 FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE', [company]);
        return async () => {
            await gate.query('ROLLBACK');
            gate.release();
        };
    };
    /** A receipt with a cost, ordered and typed; the press that posts it. */
    const receipt = async () => {
        let post;
        const stop = new Error('typed');
        await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
            item: s.item,
            location: s.van,
            customer: supplier,
            scope: company,
            create: (local, values, relations) => s.world.create(local, values, relations),
            invoke: (local, input) => {
                if (local !== 'goods_receipt_post')
                    return s.world.invoke(local, input);
                post = () => s.world.invoke(local, input);
                throw stop;
            },
        }, { costs: ['10'] }).catch((error) => {
            if (error !== stop)
                throw error;
        });
        return post;
    };
    const others = [
        {
            who: 'Issue by hand of another job',
            writes: 1,
            ready: async () => {
                const issue = await s.draftByHand('B-issue', await order('B-issue'));
                return async () => strict_1.default.equal(await issue(), 'done');
            },
        },
        {
            who: 'Void of an invoice',
            writes: 1,
            ready: async () => {
                const id = await order('B-void');
                strict_1.default.equal(await (await s.draftByHand('B-void', id))(), 'done');
                const invoice = await s.invoiceOf('B-void');
                return () => s.press('invoice', 'action_void', invoice, { arguments: {} });
            },
        },
        {
            who: 'a slip by hand of the same item',
            writes: 1,
            ready: async () => {
                const id = await order('B-slip');
                return () => s.takeByHand(id);
            },
        },
        {
            who: 'a goods receipt of the same item, with its cost',
            writes: 1,
            ready: receipt,
        },
    ];
    for (const [at, { who, writes, ready }] of others.entries())
        await t.test(`B${String(at + 1)}: beside ${who}: both are done, and the database ended nobody`, async () => {
            const press = await ready();
            const id = await order(`B${String(at)}`);
            const prepared = await finish(id);
            strict_1.default.ok(prepared.grant);
            const [stopped, held] = [await ended(), await entries()];
            const letGo = await atTheBooks();
            let finallyLetGo = letGo;
            try {
                const single = press();
                await waiting(1);
                const list = confirm('work_order', 'finish', prepared);
                await waiting(2);
                await letGo();
                finallyLetGo = () => Promise.resolve();
                await single;
                let done = await list;
                // The other took or brought the same item: its cost is another one
                // now, and the person reads it before he says yes again.
                if (done.outcome === 'MODULE_LINKED_STEP_REFUSED:stale')
                    done = await confirm('work_order', 'finish', await finish(id));
                strict_1.default.equal(done.outcome, 'done', done.why);
            }
            finally {
                await finallyLetGo();
            }
            strict_1.default.equal(await ended(), stopped);
            strict_1.default.equal(await entries(), held + writes + 2);
        });
    /** Issue on the page of an invoice: its review, or the answer to the yes. */
    const issuePage = async (recordId, more = {}) => {
        const { entry, queryGateway, operationGateway, operationMediation } = s.world.runtime;
        const query = new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.custom_invoice_detail`,
            recordId,
            [`${agent_world_js_1.NS}:parameter.custom_invoice_get_legal_entity_scope`]: company,
        });
        const { html } = await entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?${query.toString()}`, {
            recordId,
            operationId: step_posting_fixture_js_1.ISSUE,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            ...more,
        }, { queryGateway, operationGateway, operationMediation }));
        return html;
    };
    for (const first of ['the list', 'the person at the invoice'])
        await t.test(`B5: Issue by hand of the very draft that the list bills onto, and ${first} comes first: he is done, the other one reads that it changed and does nothing, and the database ends nobody`, async () => {
            const label = first === 'the list' ? 'B5a' : 'B5b';
            const id = await order(label);
            const invoice = await s.billByHand(label, id);
            await more(label, id);
            const prepared = await finish(id);
            strict_1.default.ok(prepared.grant);
            const grant = await issuePage(invoice);
            const field = (name) => new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(grant)[1];
            const yes = {
                confirmationGrant: field('confirmationGrant'),
                idempotencyKey: field('idempotencyKey'),
            };
            const [stopped, held] = [await ended(), await entries()];
            const letGo = await atTheBooks();
            const press = {
                'the list': () => confirm('work_order', 'finish', prepared),
                'the person at the invoice': () => issuePage(invoice, yes),
            };
            const early = press[first]();
            await waiting(1);
            const late = first === 'the list'
                ? press['the person at the invoice']()
                : press['the list']();
            await waiting(2);
            await letGo();
            const answers = await Promise.all([early, late]);
            const list = answers.find((one) => typeof one !== 'string');
            const page = answers.find((one) => typeof one === 'string');
            strict_1.default.equal(await ended(), stopped, 'they stopped each other');
            const after = await left(label, id);
            if (first === 'the list') {
                strict_1.default.equal(list.outcome, 'done', list.why);
                strict_1.default.match((0, step_posting_world_js_1.textOf)(page), /Issue: not done This changed while you confirmed it, so nothing was done here\..*try again\./u);
                strict_1.default.equal(await entries(), held + 2);
                strict_1.default.deepEqual([after.stage, after.invoices.length], ['done', 1]);
            }
            else {
                strict_1.default.equal(list.outcome, 'MODULE_LINKED_STEP_REFUSED:stale', list.why);
                strict_1.default.equal(await entries(), held + 1);
                strict_1.default.deepEqual([after.stage, after.slips], ['open', []]);
                const again = await confirm('work_order', 'finish', await finish(id));
                strict_1.default.equal(again.outcome, 'done', again.why);
            }
        });
    await t.test('E7: the entry of the slip is held (no active account for the cost): the invoice is the one entry, and the held one waits, as by hand', async () => {
        const id = await order('E7');
        const set = (value) => admin.query(`UPDATE platform.ledger_accounts SET active=${String(value)} WHERE account_code='5000'`);
        const held = (await journal()).length;
        await set(false);
        try {
            const prepared = await finish(id);
            strict_1.default.ok(prepared.grant, why(prepared));
            const done = await confirm('work_order', 'finish', prepared);
            strict_1.default.equal(done.outcome, 'done', done.why);
            const all = await sound('E7');
            strict_1.default.equal(all.length, held + 1);
            strict_1.default.equal(all.at(-1).reason, 'openItem.issue');
            strict_1.default.equal(await s.count("SELECT count(*) AS n FROM platform.stock_accounting_outcomes WHERE disposition='held' AND hold_reason='missingMap'"), 1);
        }
        finally {
            await set(true);
        }
    });
    await t.test('the database ended nobody in L1 to E6', async () => {
        strict_1.default.equal(deadlocks, 0);
    });
});
