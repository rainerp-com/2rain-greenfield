"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-458 (estimate 290 s)
/**
 * STEPS-2 (c): the invoice a list issues posts to the books with its tax. The
 * list dates the invoice it makes, the person reads the tax and the accounts
 * before the yes, and the posting balances. A closed period and an account
 * changed since the review stop the whole list; and lists beside Issue by hand
 * neither wait for ever nor lose a number.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
(0, node_test_1.default)('a list issues into the books, or does nothing', async (t) => {
    const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const before = (0, step_posting_fixture_js_1.postingBefore)([tax, posting]);
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('step-posting-books', (0, step_posting_fixture_js_1.postingRelease)(before, [(0, step_posting_fixture_js_1.dateInvoice)(before)]));
    await s.stock('100');
    await s.books();
    const { review, confirm, newOrder, left } = s;
    const parts = {
        kind: `${agent_world_js_1.NS}:option.custom_work_order_lines_kind_parts`,
    };
    const finish = (id) => review('work_order', 'finish', id);
    /** What the books hold: each account's balance, in cents. */
    const books = async () => {
        const { rows } = await s.admin.query(`SELECT a.account_code AS code,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,account_id)
        GROUP BY 1 ORDER BY 1`);
        return Object.fromEntries(rows.map(({ code, amount }) => [code, amount]));
    };
    const unbalanced = () => s.count(`SELECT count(*) AS n FROM (SELECT entry_id FROM platform.ledger_lines GROUP BY entry_id
         HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END)<>0) odd`);
    const nothing = (onHand) => ({
        stage: 'open',
        slips: [],
        invoices: [],
        onHand,
    });
    const why = (prepared) => JSON.stringify(prepared.review.actionLines?.map((line) => [
        line.outcome,
        String(line.refusal?.stack),
    ]));
    await t.test('B1: the person reads the tax and the accounts; exactly that is posted, balanced and dated today', async () => {
        const { id } = await newOrder('B1', [['2', '100']], parts);
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const lines = prepared.review.actionLines;
        strict_1.default.ok(lines.some((line) => line.madeBy && line.sets?.today), 'the date of the invoice is not shown');
        const { summary, rows } = lines.at(-1).figures;
        strict_1.default.match(summary, /CAD 105\.00/u);
        strict_1.default.match(JSON.stringify(rows), /4000/u, JSON.stringify(rows));
        const done = await confirm('work_order', 'finish', prepared);
        strict_1.default.equal(done.outcome, 'done', done.why);
        strict_1.default.deepEqual(await left('B1', id), {
            stage: 'done',
            slips: ['taken'],
            invoices: [['FN-000001', '105', 'open']],
            onHand: 98,
        });
        strict_1.default.deepEqual(await books(), {
            '1100': '10500',
            '2100': '-500',
            '4000': '-10000',
        });
        strict_1.default.equal(await unbalanced(), 0);
    });
    await t.test('B2: another account between the review and the press: nothing is posted, and the person reads the new one', async () => {
        const { id } = await newOrder('B2', [['1', '50']], parts);
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const held = await books();
        await s.admin.query(`UPDATE platform.ledger_accounts SET active=false WHERE account_code='4000'`);
        await s.addAccount('4100', 'revenue');
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.deepEqual(await left('B2', id), nothing(98), 'posted to an account nobody read');
        strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale', refused.why);
        strict_1.default.deepEqual(await books(), held);
        const again = await finish(id);
        strict_1.default.match(JSON.stringify(again.review.actionLines.at(-1).figures.rows), /4100/u);
        const done = await confirm('work_order', 'finish', again);
        strict_1.default.equal(done.outcome, 'done', done.why);
        strict_1.default.deepEqual((await left('B2', id)).invoices, [
            ['FN-000002', '52.5', 'open'],
        ]);
    });
    await t.test('B3: the period is closed between the review and the press: nothing is taken, no number is used, and the review says why', async () => {
        const { id } = await newOrder('B3', [['1', '10']], parts);
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const held = await books();
        const close = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(s.admin, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [s.company, through]);
        await close('2099-12-31');
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.notEqual(refused.outcome, 'done');
        strict_1.default.deepEqual(await left('B3', id), nothing(97), 'the parts are gone although the period is closed');
        strict_1.default.deepEqual(await books(), held);
        const told = await finish(id);
        strict_1.default.equal(told.grant, undefined, 'a yes nobody can carry out');
        strict_1.default.match((await s.page(id)).text, /Nothing was done\. The books are closed through 2099-12-31, and the invoice is dated in the closed period\..*ask your bookkeeper to open the period; then press “Finish” again\./u);
        // Done as the sentence says: the period is open, and Finish is pressed.
        await close(null);
        const done = await confirm('work_order', 'finish', await finish(id));
        strict_1.default.equal(done.outcome, 'done', done.why);
        strict_1.default.deepEqual((await left('B3', id)).invoices, [['FN-000003', '10.5', 'open']], 'a refused list left a gap in the numbers');
    });
    await t.test('B7: no active account, and no account for the tax: each refusal says which, and once it is set up the job is Done', async () => {
        const { id } = await newOrder('B7', [['1', '10']], parts);
        const set = (sql) => s.admin.query(sql);
        const active = (value) => set(`UPDATE platform.ledger_accounts SET active=${String(value)} WHERE account_code='2100'`);
        await active(false);
        strict_1.default.match((await s.page(id)).text, /Nothing was done\. This posting needs an active account\. Ask your bookkeeper/u);
        await active(true);
        const { rows } = await s.admin.query(`DELETE FROM platform.ledger_account_bindings WHERE qualifier='ca.gst' RETURNING *`);
        const bound = rows[0];
        strict_1.default.match((await s.page(id)).text, /Nothing was done\. No account is set up for the tax ca\.gst\. Ask your bookkeeper to choose the account of that tax for this company; then press “Finish” again\./u);
        const names = Object.keys(bound);
        await s.admin.query(`INSERT INTO platform.ledger_account_bindings(${names.join(',')}) VALUES (${names.map((_, at) => `$${String(at + 1)}`).join(',')})`, Object.values(bound));
        const held = await s.count('SELECT count(*) AS n FROM platform.ledger_entries');
        // The very request twice at once, and once more: it is posted once.
        const prepared = await finish(id);
        const key = (0, node_crypto_1.randomUUID)();
        const press = () => confirm('work_order', 'finish', prepared, key);
        await Promise.all([press(), press()]);
        const last = await press();
        strict_1.default.equal(last.outcome, 'done', last.why);
        strict_1.default.equal(await s.count('SELECT count(*) AS n FROM platform.ledger_entries'), held + 1, 'the same request posted twice');
        strict_1.default.deepEqual((await left('B7', id)).invoices, [
            ['FN-000004', '10.5', 'open'],
        ]);
    });
    await t.test('B4: six lists, open reviews and three invoices issued by hand at once: each is done or told to try again, numbers run on without a gap, and every entry balances', async () => {
        const orders = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => newOrder(`B4-${String(n)}`, [['1', String(n)]], parts)));
        const byHand = [];
        for (const n of [7, 8, 9]) {
            const { id } = await newOrder(`B4-${String(n)}`, [['1', String(n)]], parts);
            byHand.push(await s.draftByHand(`B4-${String(n)}`, id));
        }
        const prepared = [];
        for (const { id } of orders)
            prepared.push(await finish(id));
        const began = Date.now();
        const [answers, issued] = await Promise.all([
            Promise.all(prepared.map((one) => confirm('work_order', 'finish', one, (0, node_crypto_1.randomUUID)()))),
            Promise.all(byHand.map((issue) => issue())),
            ...orders.map(({ id }) => finish(id).catch(() => null)),
        ]);
        const took = Date.now() - began;
        t.diagnostic(`six lists with six reviews beside them: ${String(took)} ms, ${JSON.stringify([answers.map(({ outcome }) => outcome), issued])}`);
        strict_1.default.ok(took < 60_000, `waited ${String(took)} ms`);
        for (const [at, answer] of answers.entries())
            if (answer.outcome !== 'done')
                strict_1.default.deepEqual({
                    ...(await left(`B4-${String(at + 1)}`, orders[at].id)),
                    onHand: 0,
                }, nothing(0));
        const numbers = [];
        for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9])
            for (const [number, , state] of await s.invoices(`B4-${String(n)}`))
                if (state === 'open')
                    numbers.push(number);
        strict_1.default.deepEqual(numbers.sort(), numbers.map((_, at) => `FN-${String(at + 5).padStart(6, '0')}`));
        strict_1.default.equal(numbers.length, [...answers.map(({ outcome }) => outcome), ...issued].filter((outcome) => outcome === 'done').length);
        strict_1.default.ok(numbers.length > 0);
        strict_1.default.equal(await unbalanced(), 0);
    });
    await t.test('B5: on the page: every step in order with the figures before the yes; the finished record says which button undoes which step', async () => {
        const { id } = await newOrder('B5', [['1', '20']], parts);
        const shown = await s.page(id);
        const text = visible_text_js_1.pageText;
        const dir = process.env.STEP_PAGES;
        const keep = (name, html) => dir ? (0, node_fs_1.writeFileSync)(`${dir}/${name}.html`, html) : undefined;
        keep('review', shown.html);
        const said = text(shown.html);
        const at = [
            /set Closed on on this work order to \d{4}-\d\d-\d\d \(today\), before everything else/u,
            /take the parts of that slip from stock/u,
            /set Document date on the invoice it makes to \d{4}-\d\d-\d\d \(today\)\./u,
            /also issue the Invoice \(Issue\): .*?CAD 21\.00/u,
        ].map((words) => words.exec(said)?.index ?? -1);
        strict_1.default.ok(!at.includes(-1), `${JSON.stringify(at)} ${said}`);
        strict_1.default.deepEqual(at, at.toSorted((a, b) => a - b));
        strict_1.default.match(said, /Issue: what is posted/u);
        strict_1.default.doesNotMatch(said, /Nothing leaves stock|The draft is not issued/u, 'the page denies what a later step does');
        strict_1.default.equal(said.split('Invoice: Lines').length, 2, 'the lines twice');
        await shown.confirm();
        strict_1.default.equal((await left('B5', id)).stage, 'done');
        const { html } = await shown.record();
        keep('record', html);
        strict_1.default.match(text(html), /No button undoes all of it at once\..*Void the Invoice FN-\d{6}, on its own page, or credit it\..*Put the parts back that are still out/u);
    });
    await t.test('B6: by clicking: a person opens the job, presses Finish, reads the figures and confirms once', async () => {
        const { id } = await newOrder('B6', [['1', '30']], parts);
        const { entry, queryGateway, operationGateway, operationMediation } = s.world.runtime;
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(entry, {
            queryGateway,
            operationGateway,
            operationMediation,
        });
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        const { port } = server.address();
        const { o, close } = await (0, happened_world_js_1.clicksOn)(`http://127.0.0.1:${String(port)}`);
        try {
            await o.home();
            await o.sidebar('Work order');
            await o.open('B6');
            await o.press('Finish');
            strict_1.default.match(await o.text(), /Total CAD 31\.50/u);
            strict_1.default.deepEqual((await left('B6', id)).slips, []);
            await o.press('Confirm Finish');
            strict_1.default.match(await o.text(), /Finish complete\./u);
            const done = await left('B6', id);
            strict_1.default.deepEqual([done.stage, done.slips, done.invoices.map((row) => row.slice(1))], ['done', ['taken'], [['31.5', 'open']]]);
            o.assertClean('while the job is finished');
        }
        catch (error) {
            error.message += `\n${await o.text().catch(() => '')}`;
            throw error;
        }
        finally {
            await close();
            server.closeAllConnections();
            server.close();
        }
    });
    await t.test('B8: a list with one journal entry takes the turn of the number series before it touches the stock, as Issue by hand takes it before the books', async () => {
        const { id } = await newOrder('B8', [['1', '10']], parts);
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, why(prepared));
        const issuing = await s.admin.connect();
        try {
            await issuing.query('BEGIN');
            await issuing.query(`SELECT pg_advisory_xact_lock(hashtextextended('northstar.openitem:number:' || tenant_id || ':' || environment_id || ':' || legal_entity_id || ':' || sequence_id,0))
             FROM platform.open_item_number_counters`);
            const list = confirm('work_order', 'finish', prepared);
            let waits = 0;
            for (let at = 0; at < 400 && !waits; at += 1) {
                await new Promise((next) => setTimeout(next, 10));
                waits = await s.count('SELECT count(*) AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0');
            }
            strict_1.default.equal(waits, 1, 'the list never waited');
            const free = await s.admin.query(`SELECT 1 FROM ${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1 FOR UPDATE SKIP LOCKED`, [s.item]);
            strict_1.default.equal(free.rowCount, 1, 'the list has the stock and waits');
            await issuing.query('COMMIT');
            const done = await list;
            strict_1.default.equal(done.outcome, 'done', done.why);
        }
        finally {
            issuing.release();
        }
    });
});
