// postgres-suite: postgres-806 (estimate 90 s)
/**
 * COUNT-ORDER-2: a figure typed long ago is not taken for what lies there now,
 * and a piece somebody wrote off by hand does not leave again with the count,
 * in a company that does not keep its stock in the books, on real PostgreSQL
 * through the released operations. Every quantity is this file's own sum.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { companyMoves, VAN } from '../helpers/company-move-world.js';
import { countBooks } from '../helpers/count-books-world.js';
import { countOrder } from '../helpers/count-order-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

const LATER = 'INVENTORY_COUNTED_LATER';
const STALE = 'INVENTORY_COUNT_EXPECTED_STALE';

test('COUNT-ORDER-2 outside the books', { timeout: 900_000 }, async (t) =>
  withStockDocuments('part', async (w) => {
    const p = await partReturns(w, false);
    const c = await countBooks(w, p);
    const o = countOrder(w.pool, w.f.storage, c, w.location);
    const twenty = async (location = w.location) => {
      const item = await p.newItem();
      await o.adjust(item, '20', { location });
      return item;
    };

    await t.test('Monday read again on Wednesday: count again', async () => {
      const [item, still] = [await twenty(), await twenty()];
      const count = await c.counting([
        { item, physical: '19' },
        { item: still, physical: '18' },
      ]);
      const monday = await c.review(count);
      await p.take(item, '4');
      const tuesday = await c.reviewed([{ item, physical: '15' }]);
      await o.post(tuesday);
      assert.equal((await o.outcome(monday)).code, LATER);
      const back = await o.reopen(monday);
      const refused = await o.reviewing(back);
      assert.equal(refused.code, STALE, 'old figures got the moment of today');
      const number = await o.numberOf(tuesday);
      assert.match(
        refused.words,
        new RegExp(
          `^Stock moved here after it was counted: line 1\\. Line 1, Part \\d+ \\(PART-\\d+\\): taken from stock, 4 EA; counted again \\(${number}\\)\\. Nothing was changed\\. Count again: press Edit, .*The other line keeps its figure\\.$`,
          'u',
        ),
      );
      // Whoever may read neither is told the line, and not what or which.
      await c.without('inventory_movement_read', async () => {
        const { words } = await o.reviewing(back);
        assert.match(
          words,
          /^Stock moved here after it was counted: line 1\./u,
        );
        assert.doesNotMatch(words, new RegExp(`${number}|4 EA`, 'u'));
      });
      // Only that line is counted again; the other keeps what was typed.
      await c.enterAgain(count.lines[0]!, '15');
      await o.post(await c.review(back));
      assert.deepEqual(
        [await o.onHand(item), await o.onHand(still)],
        ['15', '18'],
      );
    });

    await t.test('nothing moved: nobody counts again', async () => {
      const annex = await c.place('ANNEX');
      const item = await twenty();
      await o.adjust(item, '20', { location: annex });
      const monday = await c.reviewed([{ item, physical: '19' }]);
      // At another place, and of another item.
      await o.adjust(item, '-1', { location: annex });
      await p.take(await twenty(), '1');
      await o.post(await c.review(await o.reopen(monday)));
      assert.equal(await o.onHand(item), '19');
    });

    await t.test('taken while it was being counted', async () => {
      const item = await twenty();
      const count = await c.counting([{ item, physical: '19' }]);
      await p.take(item, '1');
      // 19 there and 19 expected would hide the piece that is gone.
      assert.equal((await o.reviewing(count)).code, STALE);
      await c.enterAgain(count.lines[0]!, '18');
      await o.post(await c.review(count));
      assert.equal(await o.onHand(item), '18');
    });

    await t.test('taken and read at the same moment', async () => {
      const items = await Promise.all([1, 2, 3, 4].map(() => twenty()));
      const counts: Awaited<ReturnType<typeof c.counting>>[] = [];
      for (const item of items)
        counts.push(await c.counting([{ item, physical: '19' }]));
      await Promise.all(
        items.map(async (item, at) => {
          const count = counts[at]!;
          const [read] = await Promise.all([
            o.reviewing(count),
            p.take(item, '1'),
          ]);
          if (read.step && (await o.outcome(read.step)).code === 'posted')
            return;
          const back = read.step ? await o.reopen(read.step) : count;
          await c.enterAgain(count.lines[0]!, '18');
          await o.post(await c.review(back));
        }),
      );
      for (const item of items) assert.equal(await o.onHand(item), '18');
    });

    await t.test('written off by hand, then the count posted', async () => {
      const item = await twenty();
      const count = await c.counting([{ item, physical: '19' }]);
      const step = await c.review(count);
      await o.adjust(item, '-1');
      const shown = await c.preview(step);
      const refused = await o.outcome(step);
      assert.equal(await o.onHand(item), '19', 'the one piece left once');
      assert.equal(refused.code, STALE);
      assert.match(
        refused.words,
        /^Stock was written off or added here by hand after it was counted: line 1\. Line 1, Part \d+ \(PART-\d+\): taken out by an adjustment, 1 EA \(.+\)\. Posting this count too could book the same difference twice\. Nothing was posted and stock did not change\. Press Return to counting\. Count again: /u,
      );
      // The same before the yes.
      assert.ok(shown?.kind === 'refused');
      assert.equal(shown.message, refused.words);
      const back = await o.reopen(step);
      assert.equal((await o.reviewing(back)).code, STALE);
      await c.enterAgain(count.lines[0]!, '19');
      await o.post(await c.review(back));
      assert.equal(await o.onHand(item), '19');
    });

    await t.test('added by hand, then the count posted', async () => {
      const item = await twenty();
      const step = await c.reviewed([{ item, physical: '21' }]);
      await o.adjust(item, '1');
      assert.equal((await o.outcome(step)).code, STALE);
      assert.equal(await o.onHand(item), '21');
    });

    await t.test('what cannot be the same piece does not hold', async () => {
      // Sold since: the count speaks of its own moment.
      const sold = await c.reviewed([{ item: await twenty(), physical: '19' }]);
      const item = await twenty();
      const step = await c.reviewed([{ item, physical: '19' }]);
      await p.take(item, '4');
      // The other way: one came in, one is missing.
      await o.adjust(item, '2');
      assert.equal((await o.outcome(step)).code, 'posted');
      assert.equal(await o.onHand(item), '17');
      assert.equal((await o.outcome(sold)).code, 'posted');
      // A line that found no difference books nothing twice.
      const equal = await c.reviewed([{ item, physical: '17' }]);
      await o.adjust(item, '-1');
      assert.equal((await o.outcome(equal)).code, 'posted');
      assert.equal(await o.onHand(item), '16');
    });

    await t.test('the adjustment and the count at once', async () => {
      for (let at = 0; at < 4; at += 1) {
        const item = await twenty();
        const step = await c.reviewed([{ item, physical: '19' }]);
        const [counted] = await Promise.all([
          o.outcome(step),
          o.adjust(item, '-1'),
        ]);
        // Whoever is second under the lock: the count sees the adjustment. An
        // adjustment after a posted count is a statement of its own.
        assert.equal(
          await o.onHand(item),
          counted.code === 'posted' ? '18' : '19',
        );
        assert.ok(['posted', STALE].includes(counted.code), counted.code);
      }
    });

    await t.test('one line counted later: the others can post', async () => {
      const [a, b] = [await twenty(), await twenty()];
      const count = await c.counting([
        { item: a, physical: '19' },
        { item: b, physical: '19' },
      ]);
      const monday = await c.review(count);
      await o.post(await c.reviewed([{ item: b, physical: '19' }]));
      const refused = await o.outcome(monday);
      assert.equal(refused.code, LATER);
      assert.match(
        refused.words,
        /The difference on line 1 was not booked either\. To book it, press Return to counting, then Edit, remove line 2, save and confirm the removal\. Then review and post again\. If something is still wrong, count again or write an adjustment\.$/u,
      );
      // As told, and nothing is counted twice.
      const back = await o.reopen(monday);
      await o.removeLine(count.lines[1]!);
      await o.post(await c.review(back));
      assert.deepEqual([await o.onHand(a), await o.onHand(b)], ['19', '19']);
    });

    const moves = await companyMoves(w, p);
    await t.test('lots and serials: by number', async () => {
      const lot = await moves.numbered('batch', [COMPANY]);
      for (const number of ['L-1', 'L-2'])
        await o.adjust(lot, '20', { number });
      const one = await c.counting([
        { item: lot, physical: '19', number: 'L-1' },
      ]);
      // Another lot says nothing about this one.
      await o.adjust(lot, '-1', { number: 'L-2' });
      const step = await c.review(one);
      await o.adjust(lot, '-1', { number: 'L-2' });
      assert.equal((await o.outcome(step)).code, 'posted');
      // The same lot, typed another way.
      const typed = await c.counting([
        { item: lot, physical: '18', number: ' l-1 ' },
      ]);
      const read = await c.review(typed);
      await o.adjust(lot, '-1', { number: 'L-1' });
      assert.equal((await o.outcome(read)).code, STALE);
      const refused = await o.reviewing(await o.reopen(read));
      assert.equal(refused.code, STALE);
      assert.match(refused.words, /Line 1, Pump batch.* number l-1: taken/u);
      assert.equal(await o.onHand(lot, w.location, 'L-1'), '18');
      const serial = await moves.numbered('unit', [COMPANY]);
      await o.adjust(serial, '1', { number: 'S-1' });
      const gone = await c.reviewed([
        { item: serial, physical: '0', number: 'S-1' },
      ]);
      await o.adjust(serial, '-1', { number: 'S-1' });
      assert.equal((await o.outcome(gone)).code, STALE);
      assert.equal(await o.onHand(serial), '0');
    });

    await t.test('another company is another shelf', async () => {
      await moves.company(VAN, 'Van', false);
      const world = worldOver(
        w.runtime,
        w.pool.options.database!,
        w.databaseUrl,
        w.slug,
        VAN,
      );
      const theirs = countOrder(
        w.pool,
        w.f.storage,
        await countBooks({ ...w, world }, p, VAN),
        w.location,
        VAN,
      );
      const item = await twenty();
      await theirs.adjust(item, '20');
      const count = await c.counting([{ item, physical: '19' }]);
      await theirs.adjust(item, '-1');
      const step = await c.review(count);
      await theirs.adjust(item, '-1');
      assert.equal((await o.outcome(step)).code, 'posted');
      assert.deepEqual(
        [await o.onHand(item), await theirs.onHand(item)],
        ['19', '18'],
      );
    });
  }),
);
