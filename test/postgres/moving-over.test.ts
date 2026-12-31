// postgres-suite: postgres-901 (estimate 200 s)
/**
 * BOOKS-IN-1, part 2: a shop moves over from other books. Its accounts come in,
 * its open bills, and then the balances of the day before the books start, held
 * against what the bills hold already. The figures are the record's: 1,200.00 and
 * 300.00 of customers, 450.00 to a supplier, bank 5,000.00, equipment 8,000.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { BILL, DAY_BEFORE, INVOICE } from '../helpers/move-in-world.js';
import {
  chooses,
  COMPANIES,
  JOURNAL,
  PAYMENT,
  withMovingOver,
} from '../helpers/moving-over-world.js';

const ACCOUNTS = [
  ['Number', 'Name', 'Kind'],
  ['1000', '1000', 'Cash and bank'],
  ['1010', 'Bank', 'Bank account'],
  ['1500', 'Machines', 'Plant'],
  ['1590', 'Wear of machines', 'Depreciation of fixed assets'],
  ['2100', 'Prepaid by guests', 'Other debts'],
  ['3000', 'Money of the owner', 'Owner'],
  ['3500', 'Earlier years', 'Kept earnings'],
  ['6000', 'Rent', 'Costs'],
  ['9000', 'Never used', 'Costs'],
];
const HEAD = ['Account', 'Name', 'Debit', 'Credit'];
/** The old trial balance of 14 January: 18,200.00 on both sides. */
const OLD = [
  HEAD,
  ['1010', 'Bank', '5,000.00', ''],
  ['1100', 'Customers', '1,500.00', ''],
  ['1500', 'Machines', '8,000.00', ''],
  ['1590', 'Wear', '', '3,000.00'],
  ['2000', 'Suppliers', '', '450.00'],
  ['2100', 'Prepaid by guests', '', '200.00'],
  ['3000', 'Owner', '', '10,000.00'],
  ['4000', 'Sales', '', '4,550.00'],
  ['6000', 'Rent', '3,700.00', ''],
  ['', 'Total', '18,200.00', '18,200.00'],
];
const changed = (code: string, debit: string, credit: string) =>
  OLD.map((row) => (row[0] === code ? [code, row[1]!, debit, credit] : row));

test(
  'a shop moves over: accounts, open bills, balances',
  { timeout: 900_000 },
  async (t) =>
    withMovingOver('moving-over', async (w) => {
      await w.party('C-01', 'Aspen');
      await w.party('S-01', 'Cedar Supply');

      await t.test('before the books start the pages say so', async () => {
        const page = await w.start(JOURNAL);
        assert.match(page.text, /books of this company have not started/u);
      });
      await w.books();

      let accounts = '';
      let credit = '';
      await t.test('accounts: a word of the file is asked once', async () => {
        const asked = await w.brought(COMPANIES, ACCOUNTS);
        assert.match(asked.html, /data-import-words/u, asked.text);
        assert.match(asked.text, /Bank account row 3/u);
        assert.match(asked.text, /Plant row 4/u);
        assert.match(asked.text, /Other debts row 6/u);
        assert.doesNotMatch(asked.html, /name="meanWord-\d+" value="Costs"/u);
        const page = await w.says(
          COMPANIES,
          asked,
          chooses(asked.html, {
            'Bank account': 'Cash and bank',
            Plant: 'Fixed assets',
            'Other debts': 'Other current debts',
          }),
        );
        assert.match(page.text, /New 8 records/u, page.text);
        assert.match(page.text, /In already, not added again 1 record/u);
        assert.match(page.text, /By Kind of account/u);
        assert.match(page.text, /Costs 2/u);
        assert.match(page.text, /kind of an account is fixed/iu);
        const before = await w.chart();
        assert.ok(!before.some(({ code }) => code === '1010'));
        const done = await w.begun(COMPANIES, page);
        assert.match(done.text, /Saved: 8\./u, done.text);
        accounts = page.jobId;
        const now = new Map((await w.chart()).map((one) => [one.code, one]));
        assert.deepEqual(now.get('1500'), {
          code: '1500',
          kind: 'fixed_asset',
          label: 'Machines',
          active: true,
        });
        assert.equal(now.get('2100')!.kind, 'other_current_liability');
      });
      await t.test('the same accounts again bring nothing', async () => {
        const page = await w.brought(COMPANIES, [
          ACCOUNTS[0]!,
          ['1500', 'Machines', 'Fixed assets'],
          ['1010', 'House bank', 'Cash and bank'],
          ['6000', 'Rent', 'Sales'],
          ['7000', 'Twice', 'Costs'],
          ['7000', 'Twice', 'Costs'],
        ]);
        assert.match(page.text, /In already, not added again 1 record/u);
        assert.match(
          page.text,
          /1010 “Bank”, Cash and bank, is here already, and the list says 1010 “House bank”/u,
        );
        assert.match(page.text, /The kind of an account is fixed/u);
        assert.match(page.text, /One of the two is too many/u);
      });

      await t.test('without the open bills nothing is booked', async () => {
        const page = await w.brought(JOURNAL, OLD);
        assert.match(page.text, /Nothing to save/u, page.text);
        assert.match(
          page.text,
          /1100 1100 is 1,500\.00 CAD in the list and 0\.00 here: 1,500\.00 CAD of open papers is missing/u,
        );
        assert.match(
          page.text,
          /2000 2000 is 450\.00 credit CAD in the list and 0\.00 here/u,
        );
      });
      await t.test('the open bills', async () => {
        const bills = async (local: string, rows: string[][]) => {
          const review = await w.read(local, rows);
          const done = await w.confirm(local, review);
          assert.match(done.text, /Added/u, done.text);
        };
        await bills(INVOICE, [
          ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
          ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00'],
        ]);
        await bills(BILL, [
          ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
          ['Cedar Supply', 'B-9', '2025-12-20', '2026-01-20', '450.00'],
        ]);
        const page = await w.brought(JOURNAL, OLD);
        assert.match(
          page.text,
          /1100 1100 is 1,500\.00 CAD in the list and 1,200\.00 here: 300\.00 CAD of open papers is missing/u,
          page.text,
        );
        await bills(INVOICE, [
          ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
          ['Aspen', 'INV-82', '2026-01-10', '', '500'],
        ]);
      });
      await t.test(
        'what a customer paid too much, from a workbook',
        async () => {
          const start = await w.start(PAYMENT);
          assert.match(
            start.text,
            /Unused credit at the start day/u,
            start.text,
          );
          const page = await w.brought(PAYMENT, [
            ['Customer', 'Number', 'Date', 'Amount left'],
            ['Aspen', 'P-5', '2026-01-08', '200.00'],
          ]);
          assert.match(page.text, /New 1 record/u, page.text);
          assert.match(page.text, /lowers what is owed there/u);
          assert.equal((await w.net())['1100'], 170000);
          credit = page.jobId;
          const done = await w.begun(PAYMENT, page);
          assert.match(done.text, /Saved: 1\./u, done.text);
          assert.equal((await w.net())['1100'], 150000);
          const again = await w.brought(PAYMENT, [
            ['Customer', 'Number', 'Date', 'Amount left'],
            ['Aspen', 'P-5', '2026-01-08', '200.00'],
          ]);
          assert.match(
            again.text,
            /Nothing to save|not added again/u,
            again.text,
          );
        },
      );
      await t.test('a list that does not add up', async () => {
        const page = await w.brought(
          JOURNAL,
          changed('6000', '3,690.00', '').slice(0, -1),
        );
        assert.match(
          page.text,
          /Debit is 18,190\.00 CAD and credit is 18,200\.00 CAD/u,
          page.text,
        );
        const total = await w.brought(JOURNAL, changed('6000', '3,690.00', ''));
        assert.match(
          total.text,
          /Row 11 is called a total and is not what the rows above it add up to/u,
          total.text,
        );
      });

      let balances = '';
      const net = {
        '1010': 500000,
        '1100': 150000,
        '1500': 800000,
        '1590': -300000,
        '2000': -45000,
        '2100': -20000,
        '3000': -1000000,
        '4000': -455000,
        '6000': 370000,
      };
      await t.test('the balances, held against the bills', async () => {
        const page = await w.brought(JOURNAL, OLD);
        assert.match(page.text, /New 1 record with 9 lines/u, page.text);
        assert.match(page.text, /row 11, total row/u);
        assert.match(page.text, /Debit 18,200\.00 CAD Credit 18,200\.00 CAD/u);
        assert.match(page.text, /not booked again/u);
        assert.match(page.text, /1,050\.00 CAD goes to 3900/u);
        assert.equal((await w.openings()).length, 0);
        const done = await w.begun(JOURNAL, page);
        assert.match(done.text, /Saved: 1\./u, done.text);
        balances = page.jobId;
        // Opening balances came back to nothing: `net` leaves out what is 0.
        assert.deepEqual(await w.net(), net);
        assert.deepEqual(await w.openings(), [
          {
            day: DAY_BEFORE,
            reason: 'opening.balances',
            linked: false,
            lines: 8,
          },
        ]);
      });
      await t.test(
        'a second list is refused, the same one is known',
        async () => {
          const same = await w.brought(JOURNAL, OLD);
          assert.match(same.text, /In already, not added again 1 record/u);
          const other = await w.brought(
            JOURNAL,
            changed('6000', '3,600.00', '').map((row) =>
              row[0] === '1010' ? ['1010', 'Bank', '5,100.00', ''] : row,
            ),
          );
          assert.match(other.text, /Another list of the same is in already/u);
          assert.match(
            (await w.start(JOURNAL)).text,
            /The balances in CAD are in: journal entry \d+\./u,
          );
        },
      );
      await t.test('papers under the balances do not go back', async () => {
        const done = await w.back(PAYMENT, credit);
        assert.match(
          done.review,
          /The balances in CAD were held against these: journal entry \d+\. Take the balances back first\./u,
        );
        assert.match(done.text, /Taken back: 0\. Stay: 1\./u, done.text);
        assert.match(done.text, /Take the balances back first/u);
        assert.deepEqual(await w.net(), net);
        // One more by its own page is allowed, and every page tells it.
        const more = await w.read(INVOICE, [
          ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
          ['Aspen', 'INV-99', '2026-01-11', '', '40'],
        ]);
        await w.confirm(INVOICE, more);
        for (const list of [JOURNAL, INVOICE, PAYMENT])
          assert.match(
            (await w.start(list)).text,
            /Opening balances is 40\.00 credit CAD and no longer 0\.00/u,
            list,
          );
      });
      await t.test('accounts that were used stay, the others go', async () => {
        const done = await w.back(COMPANIES, accounts);
        assert.match(done.review, /An account cannot be deleted/u);
        assert.match(
          done.text,
          /Account 1500 “Machines”, Fixed assets was used/u,
          done.text,
        );
        const off = (await w.chart()).filter(({ active }) => !active);
        assert.deepEqual(
          off.map(({ code }) => code),
          ['3500', '9000'],
        );
        const again = await w.brought(COMPANIES, [
          ACCOUNTS[0]!,
          ['9000', 'Never used', 'Costs'],
        ]);
        assert.match(again.text, /switched off: they are switched on again/u);
        assert.match((await w.begun(COMPANIES, again)).text, /Saved: 1\./u);
        assert.equal(
          (await w.chart()).find(({ code }) => code === '9000')!.active,
          true,
        );
      });
      await t.test('taken back, and a corrected list comes in', async () => {
        const done = await w.back(JOURNAL, balances);
        assert.match(done.review, /exact opposite/u);
        assert.match(done.text, /Taken back: 1\./u, done.text);
        assert.deepEqual(await w.net(), {
          '1100': 154000,
          '2000': -45000,
          '3900': -109000,
        });
        // Nothing is held against the credit any more: it goes back now.
        const gone = await w.back(PAYMENT, credit);
        assert.match(gone.text, /Taken back: 1\./u, gone.text);
        assert.deepEqual((await w.openings()).at(-1), {
          day: DAY_BEFORE,
          reason: 'opening.balancesBack',
          linked: true,
          lines: 8,
        });
        const corrected = new Map([
          ['1010', ['5,100.00', '']],
          ['1100', ['1,740.00', '']],
          ['4000', ['', '4,790.00']],
          ['6000', ['3,600.00', '']],
          ['', ['18,440.00', '18,440.00']],
        ]);
        const again = await w.brought(
          JOURNAL,
          OLD.map(([code, name, ...amounts]) => [
            code!,
            name!,
            ...(corrected.get(code!) ?? amounts),
          ]),
        );
        assert.match(again.text, /New 1 record/u, again.text);
        await w.begun(JOURNAL, again);
        assert.deepEqual(await w.net(), {
          ...net,
          '1010': 510000,
          '1100': 174000,
          '4000': -479000,
          '6000': 360000,
        });
        const [{ n }] = (await w.asOwner<{ n: number }>(
          'SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE company_id=$1 AND reason_code=$2',
          [COMPANY, 'opening.balances'],
        )) as [{ n: number }];
        assert.equal(n, 2);
      });
    }),
);
