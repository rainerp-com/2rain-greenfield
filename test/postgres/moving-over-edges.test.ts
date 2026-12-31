// postgres-suite: postgres-780 (estimate 237 s)
/**
 * BOOKS-IN-1, part 2: what a list of balances meets in ordinary old books. One
 * account on several rows, accounts that only payments write, stock before anybody
 * chose how to keep it, more than 200 accounts, a machine, a list of 620 rows,
 * rights, two people at once, and a bank statement. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import {
  chooses,
  JOURNAL,
  withMovingOver,
} from '../helpers/moving-over-world.js';

const HEAD = ['Account', 'What it is', 'Debit', 'Credit'];
const POST = 'northstar.ledger:permission.journal_post';
const READ = 'northstar.ledger:permission.journal_read';

test('balances of ordinary old books', { timeout: 900_000 }, async (t) =>
  withMovingOver('moving-over-edges', async (w) => {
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
    ] as const)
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
    const answers = (html: string) =>
      chooses(html, { '2300': '2100', '2310': '2100', '1400': '1400' });
    let first = '';
    await t.test(
      'an account on several rows, and accounts nobody here can take',
      async () => {
        const asked = await w.brought(JOURNAL, machines);
        assert.match(
          asked.text,
          /Account: 1 stands on several rows/u,
          asked.text,
        );
        assert.match(asked.text, /1500 3, 5 The rows are different/u);
        assert.match(
          asked.text,
          /2300 Deposits: only payments, credits or stock write this account/u,
        );
        assert.match(asked.text, /No account here has the number 2310/u);
        assert.match(
          asked.text,
          /1400 Goods is stock\. Will you keep stock in the books\? Then choose its accounts and count first; afterwards it is no longer possible/u,
        );
        // Without an answer the whole list stays out.
        const none = await w.says(JOURNAL, asked);
        assert.match(none.text, /Nothing to save/u, none.text);
        assert.equal(await opposite(), 0);
        const page = await w.says(JOURNAL, asked, {
          ...answers(asked.html),
          joined: 'one',
        });
        assert.match(page.text, /New 1 record with 7 lines/u, page.text);
        assert.match(page.text, /1500/u);
        first = page.jobId;
        const done = await w.begun(JOURNAL, page);
        assert.match(done.text, /Saved: 1\./u, done.text);
        assert.deepEqual(await w.net(), {
          '1010': 500000,
          '1400': 100000,
          '1500': 800000,
          '2100': -250000,
          '3000': -1150000,
        });
        const [{ record }] = (await w.asOwner<{ record: string }>(
          "SELECT record_id AS record FROM platform.ledger_entries WHERE company_id=$1 AND reason_code='opening.balances'",
          [COMPANY],
        )) as [{ record: string }];
        assert.match(
          (await w.record(JOURNAL, record)).text,
          /line 2 Press; line 4 Lathe/u,
          'the machines are not told apart',
        );
      },
    );
    await t.test('a machine of old books is no new cost', async () => {
      const [line] = await w.asOwner<{ entry: string; n: number }>(
        `SELECT l.entry_id AS entry, l.line_number AS n FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE a.account_code='1500' AND l.company_id=$1 ORDER BY 2 LIMIT 1`,
        [COMPANY],
      );
      const [{ stands }] = (await w.asOwner<{ stands: boolean }>(
        'SELECT north_star_internal.fixed_asset_entry_stands($1,$2) AS stands',
        [COMPANY, line!.entry],
      )) as [{ stands: boolean }];
      assert.equal(stands, false);
    });
    await t.test('taken back, a row written twice counts once', async () => {
      // Its line on the bank was matched: it stays until then, whether a
      // reconciliation holds the line of the bank or none does yet.
      const line = randomUUID();
      const set = randomUUID();
      const scoped =
        'tenant_id,environment_id,company_id,account_id,currency_code';
      const of = `x AS (SELECT l.* FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE l.company_id=$1 AND a.account_code='1010')`;
      await setClosedThroughAsOwner(
        w.pool,
        `WITH ${of},
            i AS (INSERT INTO platform.bank_imports (${scoped},import_id,way,file_name,file_sha256,first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
              SELECT ${scoped},gen_random_uuid(),'file','bank.csv',repeat('b',64),'2026-01-05','2026-01-05',false,1,0,gen_random_uuid(),gen_random_uuid() FROM x RETURNING *),
            b AS (INSERT INTO platform.bank_lines (${scoped},import_id,line_id,place,day,amount,words)
              SELECT ${scoped},import_id,$2,1,'2026-01-05',500000,'Came with it' FROM i),
            s AS (INSERT INTO platform.bank_match_sets (${scoped},match_set,principal_id,invocation_id)
              SELECT ${scoped},$3,gen_random_uuid(),gen_random_uuid() FROM x)
          INSERT INTO platform.bank_reconciliation_matches(tenant_id,environment_id,company_id,match_set,line_id,entry_id,entry_line,amount,invocation_id)
            SELECT tenant_id,environment_id,company_id,$3,$2,entry_id,line_number,500000,gen_random_uuid() FROM x`,
        [COMPANY, line, set],
      );
      try {
        const free = await w.back(JOURNAL, first);
        assert.match(
          free.text,
          /A bank statement was matched with these balances: account 1010, a line of 2026-01-05 on no reconciliation yet\. Undo that match first\./u,
          free.text,
        );
        await setClosedThroughAsOwner(
          w.pool,
          `WITH ${of},
            r AS (INSERT INTO platform.bank_reconciliations SELECT tenant_id,environment_id,company_id,gen_random_uuid(),account_id,'CAD','2026-01-01','2026-01-31',0,500000,repeat('a',64),'completed',1,now()
              FROM x RETURNING *)
          INSERT INTO platform.bank_statement_lines (tenant_id,environment_id,company_id,reconciliation_id,line_number,statement_date,amount,description,line_id,held)
            SELECT tenant_id,environment_id,company_id,reconciliation_id,1,'2026-01-05',500000,'Came with it',$2,true FROM r`,
          [COMPANY, line],
        );
        const held = await w.back(JOURNAL, first);
        assert.match(
          held.text,
          /A bank statement was matched with these balances: account 1010, through 2026-01-31, which is finished\. Undo that match first\./u,
          held.text,
        );
      } finally {
        // Also where it is told wrongly: what comes after begins without them.
        await setClosedThroughAsOwner(
          w.pool,
          'UPDATE platform.bank_reconciliation_matches SET live=false,unmatch_invocation_id=gen_random_uuid() WHERE company_id=$1',
          [COMPANY],
        );
        await w.back(JOURNAL, first);
      }
      assert.deepEqual(await w.net(), {});
      const twice = [
        HEAD,
        ['1010', '', '700.00', ''],
        ['3000', '', '', '700.00'],
        ['3000', '', '', '700.00'],
      ];
      const asked = await w.brought(JOURNAL, twice);
      assert.match(asked.text, /3000 3, 4 The rows are the same/u);
      const page = await w.says(JOURNAL, asked, { joined: 'twice' });
      assert.match(page.text, /New 1 record with 2 lines/u, page.text);
      assert.match(page.text, /Debit 700\.00 CAD Credit 700\.00 CAD/u);
    });
    await t.test('one that is switched off, and stock on the way', async () => {
      const page = await w.brought(JOURNAL, [
        HEAD,
        ['6100', '', '700.00', ''],
        ['2050', '', '', '100.00'],
        ['3000', '', '', '600.00'],
      ]);
      assert.match(
        page.text,
        /2050 Wages owed can be the account that goods wait on until their bill comes/u,
        page.text,
      );
      const said = await w.says(
        JOURNAL,
        page,
        chooses(page.html, { '2050': '2050' }),
      );
      assert.match(said.text, /account 6100 is switched off/u, said.text);
    });

    const small = (amount: string) => [
      HEAD,
      ['1010', '', amount, ''],
      ['3000', '', '', amount],
    ];
    await t.test('who may, and in which company', async () => {
      const g = booksGaps({
        ...w,
        tenantId: w.scope[0],
        environmentId: w.scope[1],
      } as never);
      const buyer = { actor: 'buyer' as const };
      const was = await opposite();
      await g.holds('buyer', COMPANY);
      const page = await w.brought(JOURNAL, small('10.00'), {}, buyer);
      assert.match(page.text, /New 1 record/u, page.text);
      // The right goes between the check and the yes.
      await g.holds('buyer', COMPANY, [POST]);
      const late = await w.jobs
        .pressJob(JOURNAL, page, 'begin', buyer)
        .then((one) => w.jobs.settle(JOURNAL, one, buyer));
      assert.doesNotMatch(w.told(late).text, /Saved: 1/u);
      // What accounts hold is told, so reading them is asked for as well.
      await g.holds('buyer', COMPANY, [READ]);
      const blind = await w.start(JOURNAL, buyer);
      assert.doesNotMatch(blind.text, /Read the file/u, blind.text);
      assert.equal(await opposite(), was);
    });
    await t.test(
      'another company has its own accounts and balances',
      async () => {
        const other = randomUUID();
        const made = await w.world.invoke('legal_entity_create', {
          recordId: other,
          relations: {},
          values: {
            'northstar.app:field.legal_entity_code': 'SHED',
            'northstar.app:field.legal_entity_name': 'Tool Shed',
            'northstar.app:field.legal_entity_is_default': false,
            'northstar.app:field.legal_entity_status':
              'northstar.app:option.legal_entity_status_active',
          },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        await w.books(other);
        const how = { company: other };
        const theirs = await w.brought(JOURNAL, small('10.00'), {}, how);
        assert.match(theirs.text, /No account here has the number 1010/u);
        const page = await w.says(
          JOURNAL,
          theirs,
          chooses(theirs.html, { '1010': '1000', '3000': '3900' }),
          how,
        );
        await w.begun(JOURNAL, page, how);
        assert.deepEqual(await w.net(other), { '1000': 1000, '3900': -1000 });
        assert.deepEqual(await w.net(), {});
      },
    );
    await t.test('two people at once: one list stands', async () => {
      const [one, two] = [
        await w.brought(JOURNAL, small('20.00')),
        await w.brought(JOURNAL, small('30.00')),
      ];
      const was = await opposite();
      const both = await Promise.all([
        w.begun(JOURNAL, one),
        w.begun(JOURNAL, two),
      ]);
      assert.equal(
        both.filter(({ text }) => /Saved: 1\./u.test(text)).length,
        1,
        both.map(({ text }) => text).join('\n'),
      );
      assert.equal(await opposite(), was + 1);
      await w.back(
        JOURNAL,
        [one, two][both.findIndex(({ text }) => /Saved: 1\./u.test(text))]!
          .jobId,
      );
      assert.deepEqual(await w.net(), {});
    });
    await t.test('620 accounts are one entry', async () => {
      const codes = Array.from({ length: 619 }, (_, at) => String(70000 + at));
      await w.asOwner(
        `SELECT count(north_star_internal.ledger_put_account($1,gen_random_uuid(),c,'northstar.ledger:role.expense','Cost '||c,true)) FROM unnest($2::text[]) c`,
        [COMPANY, codes],
      );
      const began = performance.now();
      const page = await w.brought(JOURNAL, [
        HEAD,
        ...codes.map((code) => [code, '', '1.25', '']),
        ['3000', '', '', '773.75'],
      ]);
      assert.match(page.text, /New 1 record with 620 lines/u, page.text);
      const checked = performance.now();
      const done = await w.begun(JOURNAL, page);
      assert.match(done.text, /Saved: 1\./u, done.text);
      const net = await w.net();
      assert.equal(net['3000'], -77375);
      assert.equal(Object.keys(net).length, 620);
      const posted = performance.now();
      await w.back(JOURNAL, page.jobId);
      assert.deepEqual(await w.net(), {});
      t.diagnostic(
        `620 rows: checked in ${String(Math.round(checked - began))} ms, posted in ${String(Math.round(posted - checked))} ms, taken back in ${String(Math.round(performance.now() - posted))} ms`,
      );
    });
    await t.test('typed without a list: one row takes the rest', async () => {
      const rows = [
        HEAD,
        ['1010', '', '5,000.00', ''],
        ['1500', '', '800.25', ''],
        ['2100', '', '', '200.00'],
        ['3900', '', 'rest', ''],
      ];
      const page = await w.brought(JOURNAL, rows);
      assert.match(
        page.text,
        /3900 takes the rest, 5600\.25 credit, which makes Debit and Credit the same/u,
        page.text,
      );
      assert.match(page.text, /New 1 record with 4 lines/u);
      await w.begun(JOURNAL, page);
      assert.deepEqual(await w.net(), {
        '1010': 500000,
        '1500': 80025,
        '2100': -20000,
        '3900': -560025,
      });
      await w.back(JOURNAL, page.jobId);
      const two = await w.brought(JOURNAL, [...rows, ['3000', '', '', 'Rest']]);
      assert.match(two.text, /Only one row can say “rest”/u, two.text);
    });
    await t.test('typed and in the list: the list counts', async () => {
      const gate = w.app.runtime.fileImport as { check: unknown };
      const check = gate.check as (...given: unknown[]) => Promise<unknown>;
      gate.check = (view: unknown, target: unknown, file: object) =>
        check(view, target, {
          ...file,
          told: [
            { of: '1010', sides: ['60.00', ''] },
            { of: '3000', sides: ['', '50.00'] },
            { of: '2100', sides: ['', '10.00'] },
          ],
        });
      try {
        const page = await w.brought(JOURNAL, small('50.00'));
        assert.match(
          page.text,
          /1010: 60\.00 was typed before, and the list says 50\.00\. The list counts\./u,
          page.text,
        );
        assert.match(
          page.text,
          /2100: 10\.00 credit was typed before, and the list does not have it/u,
        );
        assert.doesNotMatch(page.text, /3000: /u);
      } finally {
        gate.check = check;
      }
    });
    await t.test('who keeps stock counts it first', async () => {
      await setClosedThroughAsOwner(
        w.pool,
        `INSERT INTO platform.stock_accounting_companies SELECT a.tenant_id,a.environment_id,a.company_id,a.account_id,b.account_id,p.release_id
             FROM platform.ledger_accounts a JOIN platform.ledger_accounts b USING (tenant_id,environment_id,company_id)
             JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
            WHERE a.company_id=$1 AND a.account_code='1400' AND b.account_code='2050'`,
        [COMPANY],
      );
      const page = await w.brought(JOURNAL, [
        HEAD,
        ['1400', '', '1,000.00', ''],
        ['3000', '', '', '1,000.00'],
      ]);
      assert.match(
        page.text,
        /1400 Goods is 1,000\.00 CAD in the list and 0\.00 here: 1,000\.00 CAD of goods counted when the books start is missing/u,
        page.text,
      );
    });
    await t.test('the day before the start is closed', async () => {
      const page = await w.brought(JOURNAL, small('40.00'));
      const was = await opposite();
      await setClosedThroughAsOwner(
        w.pool,
        `UPDATE platform.ledger_companies SET closed_through='2026-01-14' WHERE company_id=$1`,
        [COMPANY],
      );
      const late = await w.jobs
        .pressJob(JOURNAL, page, 'begin')
        .then((one) => w.jobs.settle(JOURNAL, one));
      assert.doesNotMatch(w.told(late).text, /Saved: 1/u);
      assert.equal(await opposite(), was);
      assert.match(
        (await w.start(JOURNAL)).text,
        /the books are closed through 2026-01-14/u,
      );
    });
  }),
);
