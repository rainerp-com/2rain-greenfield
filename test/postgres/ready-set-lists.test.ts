// postgres-suite: postgres-677 (estimate 220 s)
/**
 * BOOKS-START-1, slice 3, on PostgreSQL: a ready-made set brings lists in under
 * its one yes. A yard opens: its first day, its accounts, what customers owe and
 * what it owes as lists, and what its bank and its card held, typed. The figures
 * are those of the design: bank 5,000.00, card 320.00 owed, customers 1,200.00
 * and 300.00, a supplier 450.00; the rest, 5,730.00, stands on opening balances
 * as a row the person sees. Then all of it goes back, last first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { INVOICE } from '../helpers/move-in-world.js';
import { withLists } from '../helpers/ready-set-lists-world.js';

const DAY = '2026-01-15';
const ACCOUNTS: readonly (readonly string[])[] = [
  ['1010', 'Bank', 'cash', '5000.00', ''],
  ['1100', 'Customers', 'receivable', '', ''],
  ['2000', 'Suppliers', 'payable', '', ''],
  ['2510', 'Card', 'other_current_liability', '', '320.00'],
  ['3900', 'Opening balance equity', 'opening_balance', '', ''],
];
const typed = {
  day: DAY,
  money: 'CAD',
  ...Object.fromEntries(
    ACCOUNTS.flatMap((row, at) =>
      ['code', 'name', 'kind', 'holds', 'owes'].map((id, column) => [
        `accounts.${String(at)}.${id}`,
        row[column]!,
      ]),
    ),
  ),
};
const OWED = [
  ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
  ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00'],
  ['Aspen', 'INV-82', '2026-01-10', '2026-02-10', '300.00'],
];
const WE_OWE = [
  ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
  ['Cedar Supply', 'B-9', '2025-12-20', '2026-01-20', '450.00'],
];
const OPENED = {
  '1010': 500000,
  '1100': 150000,
  '2000': -45000,
  '2510': -32000,
  '3900': -573000,
};

test(
  'a set brings lists in under one yes and takes them back last first',
  { timeout: 600_000 },
  async (t) =>
    withLists('ready-set-lists', async (w) => {
      await w.party('C-01', 'Aspen');
      await w.party('S-01', 'Cedar Supply');
      const at = w.set();

      await t.test('its form leads to the page of each list', async () => {
        const first = await at.save(await at.open(), typed);
        assert.match(first.text, /Open papers/u, first.text);
        assert.match(first.text, /no list yet/u);
        const given = await w.give(at, first, 'papers|Customer inv', OWED);
        assert.equal(given.status, 200, given.text.slice(0, 1500));
        assert.match(given.text, /old\.xlsx/u, given.text.slice(0, 1500));
        // Nothing is there yet: no day, no account, no paper.
        assert.equal(await w.firstDay(), null);
        assert.deepEqual(await w.chart(), []);
      });

      await t.test('a page of old papers opens without books', async () => {
        // The database keeps a plan of its own from the sixth call on.
        for (let times = 0; times < 8; times++) {
          const page = await w.start('custom_supplier_bills');
          assert.equal(page.status, 200, page.text);
          // ADOPT-4: such papers come in without books too.
          assert.match(page.text, /with its old number/u);
          assert.doesNotMatch(page.text, /entry on|have not started/u);
        }
      });

      let review = await at.open();
      const papers = { '1100': 150000, '2000': -45000, '3900': -105000 };
      await t.test('a wrong name is known before the yes', async () => {
        const wrong = await w.give(at, review, 'papers|Supplier', [
          WE_OWE[0]!,
          ['Nobody Ltd', 'B-9', '2025-12-20', '2026-01-20', '450.00'],
        ]);
        assert.match(wrong.text, /old\.xlsx/u, wrong.text.slice(0, 1500));
        const looked = await at.save(wrong, {}, 'review');
        assert.equal(looked.status, 422, looked.text.slice(0, 1500));
        assert.match(looked.text, /Nobody Ltd/u);
        await w.give(at, await at.open(), 'papers|Supplier', WE_OWE);
      });

      await t.test('all of it is read before the one yes', async () => {
        review = await at.save(await at.open(), {}, 'review');
        assert.equal(review.status, 200, review.text.slice(0, 3000));
        assert.match(review.text, /INV-71/u);
        assert.match(review.text, /1,500\.00|1500\.00/u);
        assert.match(review.text, /B-9/u);
        // What nobody typed is a row the person sees, the rest as well.
        assert.match(review.text, /3900 takes the rest, 5730\.00 credit/u);
        assert.match(review.text, /1100/u);
        assert.equal(await w.firstDay(), null);
        assert.deepEqual(await w.net(), {});
      });

      await t.test(
        'a paper since the yes stops a list that was typed',
        async () => {
          // The server goes away as the balances are begun.
          await w.pool
            .query(`CREATE FUNCTION public.lists_gone() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
        IF NEW.state='running' AND NEW.description#>>'{file,step,kind}'='openBooks' THEN
          RAISE EXCEPTION 'gone' USING ERRCODE='57P01'; END IF; RETURN NEW; END $$`);
          await w.pool.query(
            'CREATE TRIGGER lists_gone BEFORE UPDATE ON platform.bulk_jobs FOR EACH ROW EXECUTE FUNCTION public.lists_gone()',
          );
          const cut = await w.toEnd(at, await at.yes(review));
          await w.pool.query('DROP FUNCTION public.lists_gone() CASCADE');
          assert.match(cut.text, /not known yet/u, cut.text.slice(0, 1500));
          assert.deepEqual(await w.net(), papers);
          // The rest would now be another one than was read.
          const more = await w.confirm(
            INVOICE,
            await w.read(INVOICE, [
              OWED[0]!,
              ['Aspen', 'INV-99', '2026-01-02', '2026-02-02', '40.00'],
            ]),
          );
          const stops = await w.toEnd(
            at,
            await at.press((await at.open()).form('goOn')),
          );
          assert.match(
            stops.text,
            /does not say what was agreed to any more/u,
            stops.text.slice(0, 1500),
          );
          assert.deepEqual(await w.net(), {
            ...papers,
            '1100': 154000,
            '3900': -109000,
          });
          await w.takeBack(INVOICE, more);
          assert.deepEqual(await w.net(), papers);
        },
      );

      await t.test('one yes does all of it', async () => {
        // The list takes longer than one press has. What stopped it before is
        // over: the page goes on by itself and says nothing of it.
        const stopped = await at.open();
        assert.deepEqual(
          await w.net(),
          papers,
          'the resumed list did not start with just the agreed papers',
        );
        assert.match(stopped.text, /It stopped here/u);
        await w.pool
          .query(`CREATE FUNCTION public.lists_slow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.state='running' AND OLD.state<>'running' THEN PERFORM pg_sleep(8.5); END IF; RETURN NEW; END $$`);
        await w.pool.query(
          'CREATE TRIGGER lists_slow BEFORE UPDATE ON platform.bulk_jobs FOR EACH ROW EXECUTE FUNCTION public.lists_slow()',
        );
        const going = await at.press(stopped.form('goOn'));
        await w.pool.query('DROP FUNCTION public.lists_slow() CASCADE');
        // Finish this run before checking the page we captured. Even a page
        // that lost its automatic continuation still has the manual button.
        const done = await w.toEnd(at, await at.press(going.form('goOn')));
        assert.doesNotMatch(
          going.text,
          /It stopped here/u,
          'the running list repeated its old stop',
        );
        assert.match(going.html, /data-step-go-on/u, going.text.slice(0, 900));
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 3000));
        assert.equal(await w.firstDay(), DAY);
        assert.deepEqual(await w.net(), OPENED);
        // The same yes again brings nothing twice.
        await at.yes(review);
        assert.deepEqual(await w.net(), OPENED);
      });

      await t.test('it goes back last first, and the day with it', async () => {
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 200, asked.text.slice(0, 2000));
        const order = [
          ...asked.html.matchAll(/data-ready-set-step="([a-z]+):/gu),
        ].map(([, step]) => step);
        assert.deepEqual(
          [...new Set(order)],
          ['balances', 'papers', 'start', 'accounts'],
        );
        const gone = await w.toEnd(at, await at.yesBack(asked));
        assert.match(gone.text, /taken back/iu, gone.text.slice(0, 2500));
        assert.deepEqual(await w.net(), {});
        assert.equal(await w.firstDay(), null);
      });
    }),
);
