// postgres-suite: postgres-555 (estimate 122 s)
/**
 * COUNT-ORDER-2: a figure typed long ago is not taken for what lies there now,
 * and a piece somebody wrote off by hand does not leave again with the count,
 * in a company that does not keep its stock in the books, on real PostgreSQL
 * through the released operations. Every quantity is this file's own sum.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
          `^Stock moved here after it was counted: line 1\\. Line 1, Part \\d+ \\(PART-\\d+\\): taken from stock, 4 EA; counted again \\(${number}\\)\\. Nothing was changed\\. Count again: press Edit, .*The other line keeps its figure, unless its goods move before then\\.$`,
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
        /^Stock was written off, added, moved to or from another of your companies, or became your own equipment here after it was counted: line 1\. Line 1, Part \d+ \(PART-\d+\): taken out by an adjustment, 1 EA \(.+\)\. Posting this count too could book the same difference twice\. Nothing was posted and stock did not change\. Count again: press Return to counting\. Then press Edit, /u,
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
        /The difference on line 1 was not booked either\. To book it, take line 2, Part \d+ \(PART-\d+\), out of this count\. The other line keeps its figure and the moment it was counted\. Whoever may change a count and remove its lines has a button for it on the page of Post\. Then post again\. If something is still wrong, count again or write an adjustment\.$/u,
      );
      // The long way, for whoever wants to change more, still goes.
      const back = await o.reopen(monday);
      await o.removeLine(count.lines[1]!);
      await o.post(await c.review(back));
      assert.deepEqual([await o.onHand(a), await o.onHand(b)], ['19', '19']);
      // Removed while it was being counted, as any line: nothing is said.
      assert.deepEqual(await c.booked(monday), []);
    });

    /** The count and its lines as they are stored, the ones that left too. */
    const stored = async (step: { recordId: string }) => {
      const count = await w.world.read('stock_count', step.recordId);
      return {
        revision: count.revision,
        at: count.values[`${w.ns}field.stock_count_counted_at`],
        state: String(count.values[`${w.ns}field.stock_count_state`])
          .split('_')
          .at(-1),
      };
    };
    /** Monday: a and c one short of twenty; c sold from since, b counted later. */
    const overtaken = async () => {
      const [a, b, sold] = [await twenty(), await twenty(), await twenty()];
      const count = await c.counting([
        { item: a, physical: '19' },
        { item: b, physical: '19' },
        { item: sold, physical: '19' },
      ]);
      const monday = await c.review(count);
      await p.take(sold, '4');
      await o.post(await c.reviewed([{ item: b, physical: '19' }]));
      const held = async () => [
        await o.onHand(a),
        await o.onHand(b),
        await o.onHand(sold),
      ];
      return { count, monday, held };
    };

    await t.test('a line taken out: the others keep Monday', async () => {
      const { count, monday, held } = await overtaken();
      const way = (await o.wayOut(monday))!;
      assert.match(way.label, /^Take out line 2, Part \d+ \(PART-\d+\)$/u);
      const before = await stored(monday);
      const key = randomUUID();
      const step = await o.takeOut(monday, key, way);
      const after = await stored(monday);
      assert.deepEqual(
        after,
        { ...before, revision: before.revision + 1 },
        'the count kept neither its moment nor its state',
      );
      // Pressed again under its key: the same answer, and nothing more leaves.
      assert.deepEqual(await o.takeOut(monday, key, way), step);
      assert.deepEqual(await stored(monday), after);
      // What was read before with that line in it is not posted.
      await assert.rejects(c.confirm(monday, null));
      assert.deepEqual(await held(), ['20', '19', '16']);
      await o.post(step);
      // Four were sold from the third line since, and nobody counted it again.
      assert.deepEqual(await held(), ['19', '19', '15']);
      // The line that left is history of its own, as any removed line.
      const { rows } = await w.pool.query<{ changes: unknown }>(
        `SELECT changes FROM platform.trust_business_change_documents
          WHERE record_id=$1 AND record_type=$2 ORDER BY revision DESC LIMIT 1`,
        [count.lines[1], `${w.ns}entity.stock_count_line`],
      );
      assert.match(JSON.stringify(rows), /archiveStatus/u);
    });

    await t.test('a line taken out after an adjustment by hand', async () => {
      const [item, still] = [await twenty(), await twenty()];
      const step = await c.reviewed([
        { item, physical: '19' },
        { item: still, physical: '18' },
      ]);
      await o.adjust(item, '-1');
      const refused = await o.outcome(step);
      assert.match(
        refused.words,
        /To post the others, take line 1, Part \d+ \(PART-\d+\), out of this count\. The other line keeps its figure and the moment it was counted\. .*Or count again: press Return to counting\. .*Review then asks for every other line too whose goods moved since it was counted\.$/u,
      );
      await o.post(await o.takeOut(step));
      assert.deepEqual(
        [await o.onHand(item), await o.onHand(still)],
        ['19', '18'],
      );
    });

    await t.test('counted later and written off by hand: at once', async () => {
      const { monday, held } = await overtaken();
      const [a, b] = [await twenty(), await twenty()];
      const step = await c.reviewed(
        [a, b, await twenty()].map((item) => ({ item, physical: '19' })),
      );
      await o.adjust(a, '-1');
      await o.post(await c.reviewed([{ item: b, physical: '19' }]));
      const refused = await o.outcome(step);
      assert.equal(refused.code, LATER);
      assert.match(
        refused.words,
        /^This was counted again later, and that count is posted: line 2, .*Stock was written off, .*: line 1\. Line 1, .*: taken out by an adjustment, 1 EA .*To post the others, take line 1, [^;]+; line 2, [^;]+, out of this count\./u,
      );
      const left = await o.takeOut(step);
      await o.post(left);
      assert.deepEqual([await o.onHand(a), await o.onHand(b)], ['19', '19']);
      // What the posted count says of it, to who may read its lines.
      const two =
        '2 lines were taken out of this count after it was reviewed and before it was posted.';
      assert.deepEqual(await c.booked(left), [two]);
      await c.without('stock_count_line_read', async () =>
        assert.deepEqual(await c.booked(left), []),
      );
      // Before the post, and of another count, it is not said.
      const other = await o.takeOut(monday);
      assert.deepEqual(await c.booked(other), []);
      await o.post(other);
      assert.deepEqual(await held(), ['19', '19', '15']);
      assert.deepEqual(await c.booked(other), [
        '1 line was taken out of this count after it was reviewed and before it was posted.',
      ]);
    });

    await t.test('twelve lines in the way: every one is named', async () => {
      const items: string[] = [];
      for (let at = 0; at < 13; at += 1) items.push(await twenty());
      const step = await c.reviewed(
        items.map((item) => ({ item, physical: '19' })),
      );
      for (const item of items.slice(0, 12)) await o.adjust(item, '-1');
      const { words } = await o.outcome(step);
      assert.match(
        words,
        /after it was counted: lines 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12\. .*; line 10, [^;]+; and lines 11, 12, out of this count\./u,
      );
      const way = (await o.wayOut(step))!;
      assert.match(way.label, /; line 3, [^;]+ and 9 more lines$/u);
      await o.post(await o.takeOut(step));
      for (const item of items) assert.equal(await o.onHand(item), '19');
    });

    await t.test('only by who may do each part of it', async () => {
      const { monday, held } = await overtaken();
      const way = (await o.wayOut(monday))!;
      const before = [await stored(monday), await held()];
      for (const permission of [
        'stock_count_reopen',
        'stock_count_line_archive',
        'stock_count_review',
      ])
        await c.without(permission, async () => {
          assert.equal(await o.wayOut(monday), null, permission);
          await assert.rejects(
            o.takeOut(monday, randomUUID(), way),
            { code: 'SEMANTIC_OPERATION_POLICY_DENIED' },
            `taken out without ${permission}`,
          );
        });
      assert.deepEqual([await stored(monday), await held()], before);
    });

    await t.test('nothing else is taken out', async () => {
      const { count, monday } = await overtaken();
      const other = await overtaken();
      const way = (await o.wayOut(monday))!;
      const press = (takeOut: unknown, revision = monday.expectedRevision) =>
        c.press(way.operationId, {
          recordId: monday.recordId,
          expectedRevision: revision,
          takeOut: takeOut as string[],
        });
      const before = await stored(monday);
      for (const lines of [
        [],
        ['line 2'],
        [count.lines[0], count.lines[0]],
        // Of another count, alone and beside one of this one.
        [other.count.lines[1]],
        [count.lines[1], other.count.lines[1]],
        // All of them: that count is put away instead.
        count.lines,
      ])
        await assert.rejects(press(lines), JSON.stringify(lines));
      await assert.rejects(press([count.lines[1]], before.revision - 1));
      for (const command of ['start', 'review'])
        await assert.rejects(
          c.press(way.operationId.replace('reopen', command), way.input),
          /the lines to take out are not stated/u,
        );
      assert.deepEqual(await stored(monday), before);
      // Not of a count that is being counted, nor of one that is posted.
      const step = await o.takeOut(monday);
      await o.post(step);
      const posted = await stored(monday);
      await assert.rejects(press([count.lines[0]], posted.revision));
      const open = await o.reopen(other.monday);
      await assert.rejects(
        c.press(way.operationId, {
          recordId: open.recordId,
          expectedRevision: open.revision,
          takeOut: [other.count.lines[1]!],
        }),
      );
    });

    await t.test('taken out twice at once, and beside its Post', async () => {
      for (let at = 0; at < 3; at += 1) {
        const { monday, held } = await overtaken();
        const way = (await o.wayOut(monday))!;
        const both = await Promise.allSettled([
          o.takeOut(monday, randomUUID(), way),
          o.takeOut(monday, randomUUID(), way),
        ]);
        const done = both.flatMap((one) =>
          one.status === 'fulfilled' ? [one.value] : [],
        );
        assert.equal(done.length, 1, 'both took the line out');
        await o.post(done[0]!);
        assert.deepEqual(await held(), ['19', '19', '15']);
        // A count that can post: whole, or without the line, never between.
        const [one, two] = [await twenty(), await twenty()];
        const count = await c.counting([
          { item: one, physical: '19' },
          { item: two, physical: '19' },
        ]);
        const step = await c.review(count);
        const [, posted] = await Promise.allSettled([
          c.press(way.operationId, {
            recordId: step.recordId,
            expectedRevision: step.expectedRevision,
            takeOut: [count.lines[1]!],
          }),
          c.confirm(step, null),
        ]);
        assert.deepEqual(
          [await o.onHand(one), await o.onHand(two)],
          posted.status === 'fulfilled' ? ['19', '19'] : ['20', '20'],
        );
      }
    });

    const moves = await companyMoves(w, p);
    await t.test('taken out: a lot, and a serial', async () => {
      const lot = await moves.numbered('batch', [COMPANY]);
      for (const number of ['L-7', 'L-8'])
        await o.adjust(lot, '20', { number });
      const serial = await moves.numbered('unit', [COMPANY]);
      for (const number of ['S-7', 'S-8'])
        await o.adjust(serial, '1', { number });
      const step = await c.reviewed([
        { item: lot, physical: '19', number: 'L-7' },
        { item: lot, physical: '19', number: 'L-8' },
        { item: serial, physical: '0', number: 'S-7' },
        { item: serial, physical: '0', number: 'S-8' },
      ]);
      await o.adjust(lot, '-1', { number: 'L-8' });
      await o.adjust(serial, '-1', { number: 'S-7' });
      assert.match(
        (await o.wayOut(step))!.label,
        /^Take out line 2, Pump batch.* number L-8; line 3, Pump unit.* number S-7$/u,
      );
      await o.post(await o.takeOut(step));
      assert.deepEqual(
        [
          await o.onHand(lot, w.location, 'L-7'),
          await o.onHand(lot, w.location, 'L-8'),
          await o.onHand(serial),
        ],
        ['19', '19', '0'],
      );
    });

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

    await t.test('moved to another own company: said as it is', async () => {
      await moves.open();
      const [item, still] = [await twenty(), await twenty()];
      const step = await c.reviewed([
        { item, physical: '19' },
        { item: still, physical: '19' },
      ]);
      await moves.move(moves.goods(COMPANY, VAN, [{ item, quantity: '1' }]));
      const refused = await o.outcome(step);
      assert.equal(refused.code, STALE);
      assert.match(
        refused.words,
        /Line 1, Part \d+ \(PART-\d+\): moved to another of your companies, 1 EA/u,
      );
      assert.doesNotMatch(refused.words, /by hand|by an adjustment/u);
      await o.post(await o.takeOut(step));
      assert.deepEqual(
        [await o.onHand(item), await o.onHand(still)],
        ['19', '19'],
      );
    });
  }),
);
