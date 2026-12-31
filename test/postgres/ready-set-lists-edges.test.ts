// postgres-suite: postgres-967 (estimate 260 s)
/**
 * BOOKS-START-1, slice 3, at its edges: a list of balances wins over what was
 * typed; what no list names is a row the person sees; what is asked of the words
 * of a list knows the accounts that a list before it brings; a step that fails
 * stops the run, a paper that came in since is seen and both figures are said;
 * taking back stops at the first that has to stay.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { INVOICE } from '../helpers/move-in-world.js';
import { withLists } from '../helpers/ready-set-lists-world.js';

const DAY = '2026-01-15';
const accounts = (rows: readonly (readonly string[])[]) =>
  Object.fromEntries(
    rows.flatMap((row, at) =>
      ['code', 'name', 'kind', 'holds', 'owes'].map((id, column) => [
        `accounts.${String(at)}.${id}`,
        row[column] ?? '',
      ]),
    ),
  );
const CHART = [
  ['Number', 'Name', 'Kind'],
  ['1010', 'Bank', 'Cash and bank'],
  ['1100', 'Customers', 'Owed by customers'],
  ['2000', 'Suppliers', 'Owed to suppliers'],
  ['3000', 'Money of the owner', 'Owner'],
  ['3900', 'Opening balance equity', 'Opening balances'],
  ['9000', 'Never used', 'Costs'],
];
const OWED = [
  ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
  ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00'],
];
const balances = (bank: string, customers = '1,200.00') => [
  ['Account', 'Name', 'Debit', 'Credit'],
  ['1010', 'Bank', bank, ''],
  ...(customers ? [['1100', 'Customers', customers, '']] : []),
  ['3000', 'Owner', '', '6,200.00'],
];

test('lists of a set at their edges', { timeout: 900_000 }, async (t) =>
  withLists('ready-set-lists-edges', async (w) => {
    await w.party('C-01', 'Aspen');
    const at = w.set();
    /** Everything filled in but the balances. */
    const filled = async () => {
      let page = await at.save(await at.open(), {
        day: DAY,
        money: 'CAD',
        // The bank was typed with another amount than the list has.
        ...accounts([['1020', 'Second bank', 'cash', '4900.00']]),
      });
      page = await w.give(at, page, 'more', CHART);
      page = await w.give(at, page, 'papers|Customer inv', OWED);
      return page;
    };
    let page = await filled();

    await t.test(
      'the list knows the accounts of the list before it',
      async () => {
        const asked = await w.give(at, page, 'balances', [
          ...balances('5,000.00').slice(0, -1),
          ['7777', 'Unknown', '', '6,200.00'],
        ]);
        assert.match(
          asked.text,
          /No account here has the number 7777/u,
          asked.text.slice(0, 1500),
        );
        // 1010, 1100 and 3000 are known, though none of them is there yet.
        assert.doesNotMatch(asked.text, /has the number (?:1010|1100|3000)/u);
        assert.deepEqual(await w.chart(), []);
      },
    );

    await t.test('what no list names is a row the person sees', async () => {
      page = await w.give(at, await at.open(), 'balances', [
        ['Account', 'Name', 'Debit', 'Credit'],
        ['1010', 'Bank', '6,200.00', ''],
        ['3000', 'Owner', '', '6,200.00'],
      ]);
      const review = await at.save(await at.open(), {}, 'review');
      assert.equal(review.status, 422);
      assert.match(
        review.text,
        /1100 Customers holds 1,200\.00 CAD here, from open papers, and is not in the list/u,
        review.text.slice(0, 2500),
      );
    });
    await t.test('a sum that differs is known before the yes', async () => {
      await w.give(
        at,
        await at.open(),
        'balances',
        balances('5,100.00', '1,100.00'),
      );
      const review = await at.save(await at.open(), {}, 'review');
      assert.equal(review.status, 422);
      assert.match(
        review.text,
        /1100 Customers is 1,100\.00 CAD in the list and 1,200\.00 here: 100\.00 CAD of open papers is too much/u,
        review.text.slice(0, 2500),
      );
      assert.deepEqual(await w.net(), {});
    });

    await t.test('a step that fails stops, and is read again', async () => {
      await w.give(at, await at.open(), 'balances', balances('5,000.00'));
      const review = await at.save(await at.open(), {}, 'review');
      assert.equal(review.status, 200, review.text.slice(0, 2500));
      // Typed beside a list it is only held against it, and said.
      assert.match(
        review.text,
        /1020: 4,900\.00 was typed before, and the list does not have it/u,
        review.text.slice(-3000),
      );
      const heal = await refused(w, 'opening.balances');
      const waits = await w.toEnd(at, await at.yes(review));
      await heal();
      assert.match(
        waits.text,
        /Nothing of this list came in/u,
        waits.text.slice(0, 1500),
      );
      assert.deepEqual(await w.net(), { '1100': 120000, '3900': -120000 });
      // A paper that came in since is seen, and both figures are said.
      const more = await w.read(INVOICE, [
        OWED[0]!,
        ['Aspen', 'INV-99', '2026-01-02', '2026-02-02', '40.00'],
      ]);
      await w.confirm(INVOICE, more);
      const again = await at.press((await at.open()).form('edit'));
      const seen = await at.press({
        ...again.form('review'),
        setThen: 'review',
      });
      assert.equal(seen.status, 422, seen.text.slice(0, 900));
      assert.match(
        seen.text,
        /1100 Customers is 1,200\.00 CAD in the list and 1,240\.00 here/u,
        seen.text.slice(0, 2500),
      );
      assert.deepEqual(await w.net(), { '1100': 124000, '3900': -124000 });
    });

    await t.test('what is left is changed and agreed to anew', async () => {
      const edit = await at.press((await at.open()).form('edit'));
      const [, href] =
        /data-ready-set-list="balances:[\s\S]*?<a href="([^"]+)"/u.exec(
          edit.html,
        ) ?? [];
      assert.ok(href, edit.html.slice(0, 3000));
      const given = await w.giveAt(
        href.replaceAll('&amp;', '&'),
        balances('5,000.00', '1,240.00').map((row) =>
          row[0] === '3000' ? ['3000', 'Owner', '', '6,240.00'] : row,
        ),
      );
      assert.match(
        given.text,
        /This is all it does/u,
        given.text.slice(0, 1500),
      );
      const done = await w.toEnd(at, await at.yes(given));
      assert.match(done.text, /All of it is done/u, done.text.slice(0, 1500));
      // The list counts, and what was typed is in no book.
      assert.deepEqual(await w.net(), {
        '1010': 500000,
        '1100': 124000,
        '3000': -624000,
      });
    });

    await t.test('back: the first that has to stay stops it', async () => {
      const stood = { '1010': 500000, '1100': 124000, '3000': -624000 };
      // A paper of the company itself stands, so nothing goes and there is no yes.
      const stays = await at.press((await at.open()).form('reviewBack'));
      assert.equal(stays.status, 422, stays.text.slice(0, 900));
      assert.match(
        stays.text,
        /“First day”: In the books stands what does not go with this: journal entry/u,
        stays.text.slice(0, 2500),
      );
      assert.deepEqual(await w.net(), stood);
      const [{ id }] = (await w.asOwner<{ id: string }>(
        "SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='INV-99'",
      )) as [{ id: string }];
      const voided = await w.world.invoke(`${INVOICE}_action_void`, {
        recordId: id,
        expectedRevision: (await w.world.read(INVOICE, id)).revision,
        arguments: {},
      });
      assert.equal(voided.outcome, 'succeeded');
      const again = await at.press((await at.open()).form('reviewBack'));
      assert.equal(again.status, 200, again.text.slice(0, 900));
      // The balances are refused as they go: what is under them stays too.
      const heal = await refused(w, 'opening.balancesBack');
      const stops = await w.toEnd(at, await at.yesBack(again));
      await heal();
      assert.match(stops.text, /1 of 1 stay/u, stops.text.slice(0, 2500));
      assert.deepEqual(await w.net(), {
        ...stood,
        '1100': 120000,
        '3900': 4000,
      });
      assert.equal(await w.firstDay(), DAY);
      const more = await at.press((await at.open()).form('reviewBack'));
      assert.equal(more.status, 200, more.text.slice(0, 900));
      const gone = await w.toEnd(at, await at.yesBack(more));
      assert.match(gone.text, /taken back/iu, gone.text.slice(0, 2500));
      assert.deepEqual(await w.net(), {});
      assert.equal(await w.firstDay(), null);
    });
  }),
);
/** Entries for that reason are refused by the database when they are written for
 * good. */
async function refused(
  w: { readonly pool: { query(sql: string): Promise<unknown> } },
  reason: string,
) {
  await w.pool
    .query(`CREATE FUNCTION public.lists_cut() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
    IF NEW.reason_code='${reason}' AND EXISTS (SELECT FROM platform.bulk_jobs b WHERE b.state='running') THEN
      RAISE EXCEPTION 'ledger.periodClosed'; END IF; RETURN NEW; END $$`);
  await w.pool.query(
    'CREATE TRIGGER lists_cut BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.lists_cut()',
  );
  return () => w.pool.query('DROP FUNCTION public.lists_cut() CASCADE');
}
