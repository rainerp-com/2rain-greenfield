// postgres-suite: postgres-817 (estimate 100 s)
/**
 * COUNT-ORDER-1: two counts of one shelf never take the same piece off twice,
 * in a company that does not keep its stock in the books, on real PostgreSQL
 * through the released operations. Every quantity is this file's own sum.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { readByAPerson } from '../../packages/runtime/src/review-warnings.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { companyMoves, VAN } from '../helpers/company-move-world.js';
import { countBooks, type Step } from '../helpers/count-books-world.js';
import { countOrder, itemIn } from '../helpers/count-order-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

const LATER = 'INVENTORY_COUNTED_LATER';
const STALE = 'INVENTORY_COUNT_EXPECTED_STALE';

test('COUNT-ORDER-1 outside the books', { timeout: 900_000 }, async (t) =>
  withStockDocuments('part', async (w) => {
    const p = await partReturns(w, false);
    const c = await countBooks(w, p);
    const o = countOrder(w.pool, w.f.storage, c, w.location);
    const twenty = async (location = w.location) => {
      const item = await p.newItem();
      await o.adjust(item, '20', { location });
      return item;
    };

    await t.test(
      '20, one missing, Tuesday posted first: 19 stand',
      async () => {
        const item = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        assert.equal((await o.outcome(tuesday)).code, 'posted');
        assert.equal(await o.onHand(item), '19');
        const refused = await o.outcome(monday);
        assert.equal(await o.onHand(item), '19', 'the one piece left once');
        assert.equal(refused.code, LATER);
        const number = await o.numberOf(tuesday);
        const words = new RegExp(
          `^This was counted again later, and that count is posted: line 1, Part \\d+ \\(PART-\\d+\\), by count ${number} of \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}\\. .*Put this count away with Cancel count\\. If something is still wrong, count again or write an adjustment\\.$`,
          'u',
        );
        assert.match(refused.words, words);
        // Told before the yes, in the same words.
        const shown = await c.preview(monday);
        assert.ok(shown?.kind === 'refused');
        assert.match(shown.message, words);
        // And it can be put away.
        await c.command('cancel', monday.recordId, monday.expectedRevision);
        assert.equal(await o.onHand(item), '19');
      },
    );

    await t.test('three counts, in every order', async () => {
      const found = ['19', '18', '18'];
      for (const order of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ]) {
        const said = order.join();
        const item = await twenty();
        const steps: Step[] = [];
        const lines: string[] = [];
        for (const physical of found) {
          const count = await c.counting([{ item, physical }]);
          lines.push(count.lines[0]!);
          steps.push(await c.review(count));
        }
        let last = -1;
        const again: number[] = [];
        for (const day of order) {
          const { code } = await o.outcome(steps[day]!);
          // Behind the last one that is posted: put away. Before it: its
          // figures are old, so it is counted again.
          assert.equal(code, last < 0 ? 'posted' : day < last ? LATER : STALE);
          if (code === 'posted') last = day;
          if (code === STALE) again.push(day);
          assert.equal(await o.onHand(item), found[last], said);
        }
        for (const day of again.toSorted()) {
          const back = await o.reopen(steps[day]!);
          await c.enterAgain(lines[day]!, found[day]!);
          await o.post(await c.review(back));
        }
        assert.equal(
          await o.onHand(item),
          order[0] === 0 || again.length ? '18' : found[last],
          said,
        );
      }
    });

    await t.test('goods taken between Monday and Tuesday', async () => {
      const item = await twenty();
      const monday = await c.reviewed([{ item, physical: '19' }]);
      await p.take(item, '4');
      const tuesday = await c.reviewed([{ item, physical: '15' }]);
      assert.equal((await o.outcome(tuesday)).code, 'posted');
      assert.equal(await o.onHand(item), '15');
      assert.equal((await o.outcome(monday)).code, LATER);
      assert.equal(await o.onHand(item), '15');
      // The other way round nothing is lost either: Tuesday is read again.
      const other = await twenty();
      const first = await c.reviewed([{ item: other, physical: '19' }]);
      await p.take(other, '4');
      const second = await c.reviewed([{ item: other, physical: '15' }]);
      assert.equal((await o.outcome(first)).code, 'posted');
      assert.equal(await o.onHand(other), '15');
      assert.equal((await o.outcome(second)).code, STALE);
      assert.equal(await o.onHand(other), '15');
    });

    await t.test('two places are two shelves, two units one', async () => {
      const annex = await c.place('ANNEX');
      const item = await twenty();
      await o.adjust(item, '20', { location: annex });
      const here = await c.reviewed([{ item, physical: '19' }]);
      const there = await c.reviewed([{ item, physical: '19' }], {
        location: annex,
      });
      const thereLater = await c.reviewed([{ item, physical: '19' }], {
        location: annex,
      });
      assert.equal((await o.outcome(thereLater)).code, 'posted');
      assert.equal((await o.outcome(here)).code, 'posted');
      assert.equal((await o.outcome(there)).code, LATER);
      assert.deepEqual(
        [await o.onHand(item), await o.onHand(item, annex)],
        ['19', '19'],
      );
      // Kept in boxes.
      const box = await itemIn(w.world, w.ns, 'BOX');
      await o.adjust(box, '20', { unit: 'BOX' });
      const boxes = await o.pair([{ item: box, physical: '19', unit: 'BOX' }]);
      assert.equal((await o.outcome(boxes.tuesday)).code, 'posted');
      assert.equal((await o.outcome(boxes.monday)).code, LATER);
      assert.equal(await o.onHand(box), '19');
    });

    await t.test('one of several items was counted later', async () => {
      const [a, b] = [await twenty(), await twenty()];
      const both = (first: string, second: string) => [
        { item: a, physical: first },
        { item: b, physical: second },
      ];
      const monday = await c.reviewed(both('19', '19'));
      const equal = await c.reviewed(both('19', '20'));
      const tuesday = await c.reviewed([{ item: b, physical: '19' }]);
      assert.equal((await o.outcome(tuesday)).code, 'posted');
      const refused = await o.outcome(monday);
      assert.equal(refused.code, LATER);
      assert.match(refused.words, /posted: line 2, Part/u);
      assert.doesNotMatch(refused.words, /line 1, Part/u);
      assert.deepEqual([await o.onHand(a), await o.onHand(b)], ['20', '19']);
      // A line that found no difference does no harm.
      assert.equal((await o.outcome(equal)).code, 'posted');
      assert.deepEqual([await o.onHand(a), await o.onHand(b)], ['19', '19']);
      // Counted later without a difference is counted all the same.
      const item = await twenty();
      const old = await c.reviewed([{ item, physical: '19' }]);
      await o.post(await c.reviewed([{ item, physical: '20' }]));
      assert.equal((await o.outcome(old)).code, LATER);
      assert.equal(await o.onHand(item), '20');
    });

    await t.test(
      'a later count that was taken back does not stand',
      async () => {
        const item = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        await o.post(tuesday);
        await o.post(await c.reversal(tuesday.recordId));
        assert.equal(await o.onHand(item), '20');
        assert.equal((await o.outcome(monday)).code, 'posted');
        assert.equal(await o.onHand(item), '19');
      },
    );

    await t.test('a count is not taken back under a later one', async () => {
      const item = await twenty();
      const monday = await c.reviewed([{ item, physical: '19' }]);
      await o.post(monday);
      // Reviewed while nothing stood above it, pressed when something did.
      const early = await c.reversal(monday.recordId);
      const tuesday = await c.reviewed([{ item, physical: '19' }]);
      await o.post(tuesday);
      const number = await o.numberOf(tuesday);
      const words = new RegExp(
        `This count cannot be taken back alone\\. .*by count ${number} of .*Take the later count back first\\.`,
        'u',
      );
      const refused = await o.outcome(early);
      assert.deepEqual([refused.code, await o.onHand(item)], [LATER, '19']);
      assert.match(refused.words, words);
      await c.command('cancel', early.recordId, early.expectedRevision);
      await assert.rejects(c.reversal(monday.recordId), words);
      // The later one first, then this one.
      await o.post(await c.reversal(tuesday.recordId));
      await o.post(await c.reversal(monday.recordId));
      assert.equal(await o.onHand(item), '20');
    });

    await t.test(
      'one that stands behind a later one from before can be taken back',
      async () => {
        const item = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(monday);
        const tuesday = await c.reviewed([{ item, physical: '18' }]);
        await o.post(tuesday);
        // As the fault left it: Tuesday had been counted before Monday was
        // posted, so Tuesday's figures know nothing of Monday's piece.
        await w.pool.query(
          `UPDATE ${fulfillmentTable(o.count)} later
              SET ${o.field('counted_at')}=first.${o.field('recorded_at')}-interval '1 millisecond'
             FROM ${fulfillmentTable(o.count)} first
            WHERE later.record_id=$1 AND first.record_id=$2`,
          [tuesday.recordId, monday.recordId],
        );
        await o.post(await c.reversal(monday.recordId));
        assert.equal(await o.onHand(item), '19');
      },
    );

    await t.test('two jobs beside each other, whoever is first', async () => {
      const items = [];
      for (let at = 0; at < 6; at += 1) items.push(await twenty());
      const pairs: Awaited<ReturnType<typeof o.pair>>[] = [];
      for (const item of items)
        pairs.push(await o.pair([{ item, physical: '19' }]));
      const job = async (day: 'monday' | 'tuesday') => {
        const codes = [];
        for (const pair of pairs) codes.push((await o.outcome(pair[day])).code);
        return codes;
      };
      const [monday, tuesday] = await Promise.all([
        job('monday'),
        job('tuesday'),
      ]);
      for (const [at, item] of items.entries()) {
        assert.equal(await o.onHand(item), '19');
        assert.deepEqual(
          [monday[at], tuesday[at]],
          monday[at] === 'posted' ? ['posted', STALE] : [LATER, 'posted'],
        );
      }
    });

    const moves = await companyMoves(w, p);
    await t.test('lots: the same lot once, another lot beside it', async () => {
      const item = await moves.numbered('batch', [COMPANY]);
      for (const number of ['L-1', 'L-2'])
        await o.adjust(item, '20', { number });
      const first = await o.pair(
        [{ item, physical: '19', number: 'L-1' }],
        // The same lot, typed another way.
        [{ item, physical: '19', number: ' l-1 ' }],
      );
      const beside = await c.reviewed([
        { item, physical: '18', number: 'L-2' },
      ]);
      // Counted earlier than the other lot, which says nothing about it.
      assert.equal((await o.outcome(beside)).code, 'posted');
      assert.equal((await o.outcome(first.tuesday)).code, 'posted');
      const refused = await o.outcome(first.monday);
      assert.equal(refused.code, LATER);
      assert.match(refused.words, /line 1, Pump batch.* number L-1, by count/u);
      assert.deepEqual(
        [
          await o.onHand(item, w.location, 'L-1'),
          await o.onHand(item, w.location, 'L-2'),
        ],
        ['19', '18'],
      );
    });

    await t.test('serials: gone once, found once', async () => {
      const item = await moves.numbered('unit', [COMPANY]);
      await o.adjust(item, '1', { number: 'S-1' });
      const gone = await o.pair([{ item, physical: '0', number: 'S-1' }]);
      assert.equal((await o.outcome(gone.tuesday)).code, 'posted');
      assert.equal((await o.outcome(gone.monday)).code, LATER);
      assert.equal(await o.onHand(item), '0');
      const found = await o.pair([{ item, physical: '1', number: 'S-2' }]);
      assert.equal((await o.outcome(found.tuesday)).code, 'posted');
      assert.equal((await o.outcome(found.monday)).code, LATER);
      assert.equal(await o.onHand(item), '1');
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
      const ours = await o.pair([{ item, physical: '19' }]);
      const other = await theirs.pair([{ item, physical: '17' }]);
      assert.equal((await theirs.outcome(other.tuesday)).code, 'posted');
      // Theirs was counted last of all and stands: it says nothing about ours.
      assert.equal((await o.outcome(ours.tuesday)).code, 'posted');
      assert.equal((await o.outcome(ours.monday)).code, LATER);
      assert.equal((await theirs.outcome(other.monday)).code, LATER);
      assert.deepEqual(
        [await o.onHand(item), await theirs.onHand(item)],
        ['19', '17'],
      );
    });

    await t.test(
      'written down late: the yes says the place was counted since',
      async () => {
        const item = await p.newItem();
        await o.adjust(item, '20', {
          at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
        });
        const tuesday = await c.reviewed([{ item, physical: '20' }]);
        await o.post(tuesday);
        const number = await o.numberOf(tuesday);
        const ago = new Date(Date.now() - 2 * 86_400_000).toISOString();
        const said = (after = '') =>
          new RegExp(
            `Counted later than the moment of this document: Part \\d+ \\(PART-\\d+\\) at [^;]+ on \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2} \\(count ${number}\\); the stock there will differ from what was counted\\.${after}$`,
            'u',
          );
        // A slip of a type that a company made itself.
        const slip = await w.draft(
          '4',
          undefined,
          false,
          item,
          undefined,
          [],
          ago,
        );
        const reviewed = await w.review(slip.id);
        assert.match(
          reviewed.review.summary,
          said(' You can still confirm\\.'),
        );
        // And whoever acts with nobody at the review stops there.
        assert.equal(readByAPerson(reviewed.review)?.length, 1);
        // The shipped stock document.
        const late = await c.adjustment(
          [{ item, quantity: '3' }],
          'FOUND',
          ago,
        );
        const shown = c.said(await c.preview(late));
        assert.match(shown.summary, said());
        assert.deepEqual(shown.rows[0]!.slice(2), ['3 EA']);
        // Whoever may not read counts is told that, and not which or when.
        await c.without('stock_count_read', async () => {
          for (const summary of [
            (await w.review(slip.id)).review.summary,
            c.said(await c.preview(late)).summary,
          ]) {
            assert.match(summary, /Counted later than the moment of this/u);
            assert.doesNotMatch(summary, new RegExp(number, 'u'));
            assert.doesNotMatch(summary, /counted[^;]* on \d/iu);
          }
        });
        // It is a sentence, no refusal.
        assert.equal((await w.post(reviewed)).outcome, 'succeeded');
        assert.equal((await c.confirm(late, shown)).outcome, 'succeeded');
        assert.equal(await o.onHand(item), '19');
        // Dated now, or where nobody counted: nothing is said.
        const now = await c.adjustment([{ item, quantity: '1' }]);
        assert.equal(await c.preview(now), null);
        const fresh = await w.draft('1', undefined, false, item);
        assert.doesNotMatch(
          (await w.review(fresh.id)).review.summary,
          /Counted later/u,
        );
        // A count that was taken back is no count.
        await o.post(await c.reversal(tuesday.recordId));
        const after = await c.adjustment(
          [{ item, quantity: '1' }],
          'FOUND',
          ago,
        );
        assert.equal(await c.preview(after), null);
      },
    );
  }),
);
