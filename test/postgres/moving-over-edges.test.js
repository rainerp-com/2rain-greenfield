"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-878 (estimate 200 s)
/**
 * BOOKS-IN-1, part 2: what a list of balances meets in ordinary old books. One
 * account on several rows, accounts that only payments write, stock before anybody
 * chose how to keep it, more than 200 accounts, a machine, a list of 620 rows,
 * rights, two people at once, and a bank statement. Everything is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const moving_over_world_js_1 = require("../helpers/moving-over-world.js");
const HEAD = ['Account', 'What it is', 'Debit', 'Credit'];
const POST = 'northstar.ledger:permission.journal_post';
const READ = 'northstar.ledger:permission.journal_read';
(0, node_test_1.default)('balances of ordinary old books', { timeout: 900_000 }, async (t) => (0, moving_over_world_js_1.withMovingOver)('moving-over-edges', async (w) => {
    await w.books();
    for (const [code, kind, label] of [
        ['1010', 'cash', 'Bank'],
        ['1400', 'inventory_asset', 'Goods'],
        ['1500', 'fixed_asset', 'Machines'],
        ['2050', 'accrued_liability', 'Wages owed'],
        ['2100', 'other_current_liability', 'Prepaid by guests'],
        ['2300', 'customer_deposits', 'Deposits'],
        ['3000', 'owner_equity', 'Owner'],
        ['6000', 'expense', 'Rent'],
    ])
        await w.put(code, kind, label);
    await w.put('6100', 'expense', 'Old rent', false);
    const opposite = async () => (await w.openings()).length;
    const machines = [
        HEAD,
        ['1010', '', '5,000.00', ''],
        ['1500', 'Press', '6,000.00', ''],
        ['1400', '', '1,000.00', ''],
        ['1500', 'Lathe', '2,000.00', ''],
        ['2300', '', '', '2,000.00'],
        ['2310', '', '', '500.00'],
        ['3000', '', '', '11,500.00'],
    ];
    const answers = (html) => (0, moving_over_world_js_1.chooses)(html, { '2300': '2100', '2310': '2100', '1400': '1400' });
    let first = '';
    await t.test('an account on several rows, and accounts nobody here can take', async () => {
        const asked = await w.brought(moving_over_world_js_1.JOURNAL, machines);
        strict_1.default.match(asked.text, /Account: 1 stands on several rows/u, asked.text);
        strict_1.default.match(asked.text, /1500 3, 5 The rows are different/u);
        strict_1.default.match(asked.text, /2300 Deposits: only payments, credits or stock write this account/u);
        strict_1.default.match(asked.text, /No account here has the number 2310/u);
        strict_1.default.match(asked.text, /1400 Goods is stock\. Will you keep stock in the books\? Then choose its accounts and count first; afterwards it is no longer possible/u);
        // Without an answer the whole list stays out.
        const none = await w.says(moving_over_world_js_1.JOURNAL, asked);
        strict_1.default.match(none.text, /Nothing to save/u, none.text);
        strict_1.default.equal(await opposite(), 0);
        const page = await w.says(moving_over_world_js_1.JOURNAL, asked, {
            ...answers(asked.html),
            joined: 'one',
        });
        strict_1.default.match(page.text, /New 1 record with 7 lines/u, page.text);
        strict_1.default.match(page.text, /1500/u);
        first = page.jobId;
        const done = await w.begun(moving_over_world_js_1.JOURNAL, page);
        strict_1.default.match(done.text, /Saved: 1\./u, done.text);
        strict_1.default.deepEqual(await w.net(), {
            '1010': 500000,
            '1400': 100000,
            '1500': 800000,
            '2100': -250000,
            '3000': -1150000,
        });
        const [{ record }] = (await w.asOwner("SELECT record_id AS record FROM platform.ledger_entries WHERE company_id=$1 AND reason_code='opening.balances'", [agent_world_js_1.COMPANY]));
        strict_1.default.match((await w.record(moving_over_world_js_1.JOURNAL, record)).text, /line 2 Press; line 4 Lathe/u, 'the machines are not told apart');
    });
    await t.test('a machine of old books is no new cost', async () => {
        const [line] = await w.asOwner(`SELECT l.entry_id AS entry, l.line_number AS n FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE a.account_code='1500' AND l.company_id=$1 ORDER BY 2 LIMIT 1`, [agent_world_js_1.COMPANY]);
        const [{ stands }] = (await w.asOwner('SELECT north_star_internal.fixed_asset_entry_stands($1,$2) AS stands', [agent_world_js_1.COMPANY, line.entry]));
        strict_1.default.equal(stands, false);
    });
    await t.test('taken back, a row written twice counts once', async () => {
        // A statement was matched to its line on the bank: it stays until then.
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, `WITH x AS (SELECT l.* FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE l.company_id=$1 AND a.account_code='1010'),
            r AS (INSERT INTO platform.bank_reconciliations SELECT tenant_id,environment_id,company_id,gen_random_uuid(),account_id,'CAD','2026-01-01','2026-01-31',0,500000,repeat('a',64),'completed',1,now()
              FROM x RETURNING *)
            INSERT INTO platform.bank_reconciliation_matches(tenant_id,environment_id,company_id,reconciliation_id,statement_line,entry_id,entry_line,invocation_id)
              SELECT x.tenant_id,x.environment_id,x.company_id,r.reconciliation_id,1,x.entry_id,x.line_number,gen_random_uuid() FROM x,r`, [agent_world_js_1.COMPANY]);
        const held = await w.back(moving_over_world_js_1.JOURNAL, first);
        strict_1.default.match(held.text, /A bank statement was matched with these balances: account 1010, through 2026-01-31, which is finished\. Undo that match first\./u, held.text);
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.bank_reconciliation_matches SET live=false,unmatch_invocation_id=gen_random_uuid() WHERE company_id=$1', [agent_world_js_1.COMPANY]);
        await w.back(moving_over_world_js_1.JOURNAL, first);
        strict_1.default.deepEqual(await w.net(), {});
        const twice = [
            HEAD,
            ['1010', '', '700.00', ''],
            ['3000', '', '', '700.00'],
            ['3000', '', '', '700.00'],
        ];
        const asked = await w.brought(moving_over_world_js_1.JOURNAL, twice);
        strict_1.default.match(asked.text, /3000 3, 4 The rows are the same/u);
        const page = await w.says(moving_over_world_js_1.JOURNAL, asked, { joined: 'twice' });
        strict_1.default.match(page.text, /New 1 record with 2 lines/u, page.text);
        strict_1.default.match(page.text, /Debit 700\.00 CAD Credit 700\.00 CAD/u);
    });
    await t.test('one that is switched off, and stock on the way', async () => {
        const page = await w.brought(moving_over_world_js_1.JOURNAL, [
            HEAD,
            ['6100', '', '700.00', ''],
            ['2050', '', '', '100.00'],
            ['3000', '', '', '600.00'],
        ]);
        strict_1.default.match(page.text, /2050 Wages owed can be the account that goods wait on until their bill comes/u, page.text);
        const said = await w.says(moving_over_world_js_1.JOURNAL, page, (0, moving_over_world_js_1.chooses)(page.html, { '2050': '2050' }));
        strict_1.default.match(said.text, /account 6100 is switched off/u, said.text);
    });
    const small = (amount) => [
        HEAD,
        ['1010', '', amount, ''],
        ['3000', '', '', amount],
    ];
    await t.test('who may, and in which company', async () => {
        const g = (0, books_gaps_world_js_1.booksGaps)({
            ...w,
            tenantId: w.scope[0],
            environmentId: w.scope[1],
        });
        const buyer = { actor: 'buyer' };
        const was = await opposite();
        await g.holds('buyer', agent_world_js_1.COMPANY);
        const page = await w.brought(moving_over_world_js_1.JOURNAL, small('10.00'), {}, buyer);
        strict_1.default.match(page.text, /New 1 record/u, page.text);
        // The right goes between the check and the yes.
        await g.holds('buyer', agent_world_js_1.COMPANY, [POST]);
        const late = await w.jobs
            .pressJob(moving_over_world_js_1.JOURNAL, page, 'begin', buyer)
            .then((one) => w.jobs.settle(moving_over_world_js_1.JOURNAL, one, buyer));
        strict_1.default.doesNotMatch(w.told(late).text, /Saved: 1/u);
        // What accounts hold is told, so reading them is asked for as well.
        await g.holds('buyer', agent_world_js_1.COMPANY, [READ]);
        const blind = await w.start(moving_over_world_js_1.JOURNAL, buyer);
        strict_1.default.doesNotMatch(blind.text, /Read the file/u, blind.text);
        strict_1.default.equal(await opposite(), was);
    });
    await t.test('another company has its own accounts and balances', async () => {
        const other = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke('legal_entity_create', {
            recordId: other,
            relations: {},
            values: {
                'northstar.app:field.legal_entity_code': 'SHED',
                'northstar.app:field.legal_entity_name': 'Tool Shed',
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        await w.books(other);
        const how = { company: other };
        const theirs = await w.brought(moving_over_world_js_1.JOURNAL, small('10.00'), {}, how);
        strict_1.default.match(theirs.text, /No account here has the number 1010/u);
        const page = await w.says(moving_over_world_js_1.JOURNAL, theirs, (0, moving_over_world_js_1.chooses)(theirs.html, { '1010': '1000', '3000': '3900' }), how);
        await w.begun(moving_over_world_js_1.JOURNAL, page, how);
        strict_1.default.deepEqual(await w.net(other), { '1000': 1000, '3900': -1000 });
        strict_1.default.deepEqual(await w.net(), {});
    });
    await t.test('two people at once: one list stands', async () => {
        const [one, two] = [
            await w.brought(moving_over_world_js_1.JOURNAL, small('20.00')),
            await w.brought(moving_over_world_js_1.JOURNAL, small('30.00')),
        ];
        const was = await opposite();
        const both = await Promise.all([
            w.begun(moving_over_world_js_1.JOURNAL, one),
            w.begun(moving_over_world_js_1.JOURNAL, two),
        ]);
        strict_1.default.equal(both.filter(({ text }) => /Saved: 1\./u.test(text)).length, 1, both.map(({ text }) => text).join('\n'));
        strict_1.default.equal(await opposite(), was + 1);
        await w.back(moving_over_world_js_1.JOURNAL, [one, two][both.findIndex(({ text }) => /Saved: 1\./u.test(text))]
            .jobId);
        strict_1.default.deepEqual(await w.net(), {});
    });
    await t.test('620 accounts are one entry', async () => {
        const codes = Array.from({ length: 619 }, (_, at) => String(70000 + at));
        await w.asOwner(`SELECT count(north_star_internal.ledger_put_account($1,gen_random_uuid(),c,'northstar.ledger:role.expense','Cost '||c,true)) FROM unnest($2::text[]) c`, [agent_world_js_1.COMPANY, codes]);
        const began = performance.now();
        const page = await w.brought(moving_over_world_js_1.JOURNAL, [
            HEAD,
            ...codes.map((code) => [code, '', '1.25', '']),
            ['3000', '', '', '773.75'],
        ]);
        strict_1.default.match(page.text, /New 1 record with 620 lines/u, page.text);
        const checked = performance.now();
        const done = await w.begun(moving_over_world_js_1.JOURNAL, page);
        strict_1.default.match(done.text, /Saved: 1\./u, done.text);
        const net = await w.net();
        strict_1.default.equal(net['3000'], -77375);
        strict_1.default.equal(Object.keys(net).length, 620);
        const posted = performance.now();
        await w.back(moving_over_world_js_1.JOURNAL, page.jobId);
        strict_1.default.deepEqual(await w.net(), {});
        t.diagnostic(`620 rows: checked in ${String(Math.round(checked - began))} ms, posted in ${String(Math.round(posted - checked))} ms, taken back in ${String(Math.round(performance.now() - posted))} ms`);
    });
    await t.test('typed without a list: one row takes the rest', async () => {
        const rows = [
            HEAD,
            ['1010', '', '5,000.00', ''],
            ['1500', '', '800.25', ''],
            ['2100', '', '', '200.00'],
            ['3900', '', 'rest', ''],
        ];
        const page = await w.brought(moving_over_world_js_1.JOURNAL, rows);
        strict_1.default.match(page.text, /3900 takes the rest, 5600\.25 credit, which makes Debit and Credit the same/u, page.text);
        strict_1.default.match(page.text, /New 1 record with 4 lines/u);
        await w.begun(moving_over_world_js_1.JOURNAL, page);
        strict_1.default.deepEqual(await w.net(), {
            '1010': 500000,
            '1500': 80025,
            '2100': -20000,
            '3900': -560025,
        });
        await w.back(moving_over_world_js_1.JOURNAL, page.jobId);
        const two = await w.brought(moving_over_world_js_1.JOURNAL, [...rows, ['3000', '', '', 'Rest']]);
        strict_1.default.match(two.text, /Only one row can say “rest”/u, two.text);
    });
    await t.test('typed and in the list: the list counts', async () => {
        const gate = w.app.runtime.fileImport;
        const check = gate.check;
        gate.check = (view, target, file) => check(view, target, {
            ...file,
            told: [
                { of: '1010', sides: ['60.00', ''] },
                { of: '3000', sides: ['', '50.00'] },
                { of: '2100', sides: ['', '10.00'] },
            ],
        });
        try {
            const page = await w.brought(moving_over_world_js_1.JOURNAL, small('50.00'));
            strict_1.default.match(page.text, /1010: 60\.00 was typed before, and the list says 50\.00\. The list counts\./u, page.text);
            strict_1.default.match(page.text, /2100: 10\.00 credit was typed before, and the list does not have it/u);
            strict_1.default.doesNotMatch(page.text, /3000: /u);
        }
        finally {
            gate.check = check;
        }
    });
    await t.test('who keeps stock counts it first', async () => {
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, `INSERT INTO platform.stock_accounting_companies SELECT a.tenant_id,a.environment_id,a.company_id,a.account_id,b.account_id,p.release_id
             FROM platform.ledger_accounts a JOIN platform.ledger_accounts b USING (tenant_id,environment_id,company_id)
             JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
            WHERE a.company_id=$1 AND a.account_code='1400' AND b.account_code='2050'`, [agent_world_js_1.COMPANY]);
        const page = await w.brought(moving_over_world_js_1.JOURNAL, [
            HEAD,
            ['1400', '', '1,000.00', ''],
            ['3000', '', '', '1,000.00'],
        ]);
        strict_1.default.match(page.text, /1400 Goods is 1,000\.00 CAD in the list and 0\.00 here: 1,000\.00 CAD of goods counted when the books start is missing/u, page.text);
    });
    await t.test('the day before the start is closed', async () => {
        const page = await w.brought(moving_over_world_js_1.JOURNAL, small('40.00'));
        const was = await opposite();
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, `UPDATE platform.ledger_companies SET closed_through='2026-01-14' WHERE company_id=$1`, [agent_world_js_1.COMPANY]);
        const late = await w.jobs
            .pressJob(moving_over_world_js_1.JOURNAL, page, 'begin')
            .then((one) => w.jobs.settle(moving_over_world_js_1.JOURNAL, one));
        strict_1.default.doesNotMatch(w.told(late).text, /Saved: 1/u);
        strict_1.default.equal(await opposite(), was);
        strict_1.default.match((await w.start(moving_over_world_js_1.JOURNAL)).text, /the books are closed through 2026-01-14/u);
    });
}));
