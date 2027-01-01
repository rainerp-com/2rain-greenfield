// postgres-suite: postgres-894 (estimate 100 s)
/**
 * LAST-RULES-1 on PostgreSQL: an agreed extra joins open work, by set-up alone.
 * Its two steps, 3.00 hours, are typed once; one press takes them to the bench
 * that is open already, and the extra goes on showing planned, used and left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BENCH,
  BILL,
  JOINED_STEPS,
  STEP,
  WISH,
  WISH_PRICE,
} from '../helpers/joined-work-steps.js';
import { openBooks } from '../helpers/bought-cost-days.js';
import { linesMover } from '../helpers/lines-mover.js';
import { field, N } from '../helpers/proof-names.js';
import { day } from '../helpers/proof2-repair-shop.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';

const MOVE = `${N}operation.${BENCH}_move_benches_lines_generate`;

test('an agreed extra joins open work', { timeout: 900_000 }, (t) =>
  withRepairWorld('joined-work', JOINED_STEPS, async (w) => {
    await openBooks(w);
    await w.seat('manager', 'Ana');
    const customer = await w.party('Fern Theatre');
    const { move, review } = linesMover(w.app.runtime, MOVE, (id) =>
      w.revision(BENCH, id),
    );
    let made = 0;
    /** A wish at its own price, and a bench with its steps, typed once. */
    const wished = async (
      name: string,
      agreed: string,
      steps: readonly (readonly [string, string])[],
    ) => {
      const wish = await w.create(
        WISH,
        { name, currency: 'CAD' },
        { customer },
      );
      const price = await w.create(
        WISH_PRICE,
        { line_number: '1', what: name, agreed },
        { parent: wish },
      );
      const bench = await w.create(BENCH, { name }, { customer, wish });
      const ids: string[] = [];
      for (const [step, planned] of steps)
        ids.push(
          await w.create(
            STEP,
            { line_number: String((made += 1)), step, planned },
            { parent: bench, for_the_wish: wish },
          ),
        );
      return { wish, price, bench, steps: ids };
    };
    const opened = async (one: { wish: string; bench: string }) => {
      await w.move(WISH, one.wish, 'agree');
      await w.move(BENCH, one.bench, 'open_the_bench');
    };
    /** Planned, used and left, as the wish says them. */
    const hours = async (wish: string) => {
      const values = await w.values(WISH, wish);
      return ['planned', 'used', 'left'].map((one) =>
        Number(values[field(`${WISH}_hours_${one}`)] ?? NaN).toFixed(2),
      );
    };
    const stepsOn = async (bench: string) =>
      (await w.linesOf(STEP, bench))
        .map(({ values }) => String(values[field(`${STEP}_step`)]))
        .sort();
    // The time clock runs by the test's own instants, forward only.
    let last = Date.now() - 86_400_000;
    const clocked = async (step: string, minutes: number) => {
      const at = (instant: number) =>
        w.pool.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(instant).toISOString()}'::timestamptz $$`,
        );
      await at((last += 60_000));
      const { entryId, revision } = (
        await w.press(`${STEP}_clock_in`, { recordId: step })
      ).capabilityResult as { entryId: string; revision: number };
      await at((last += minutes * 60_000));
      await w.press(`${STEP}_clock_out`, {
        recordId: step,
        arguments: { entryId, entryRevision: revision },
      });
    };

    const main = await wished('Puppet king', '900', [['Carve', '2']]);
    await opened(main);

    await t.test('one that is not agreed is refused in words', async () => {
      const asked = await wished('Crown', '80', [['Gild', '1']]);
      assert.match(
        await said(w.move(BENCH, asked.bench, 'open_the_bench')),
        /Crown is Asked|must be Agreed/u,
      );
      assert.match(
        await move(asked.bench, { lines: asked.steps, into: main.bench }),
        /is not available in this record's current state/u,
      );
      assert.deepEqual(await stepsOn(main.bench), ['Carve']);
      assert.deepEqual(await stepsOn(asked.bench), ['Gild']);
    });

    await t.test('one press, and the extra keeps its hours', async () => {
      const extra = await wished('Strings', '350', [
        ['Drill', '2'],
        ['Thread', '1'],
      ]);
      await opened(extra);
      assert.deepEqual(await hours(extra.wish), ['3.00', '0.00', '3.00']);
      const shown = await review(extra.bench, {
        lines: extra.steps,
        into: main.bench,
      });
      assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
      assert.match(
        await move(extra.bench, { lines: extra.steps, into: main.bench }),
        /Moved: 2 lines to Puppet king\./u,
      );
      assert.deepEqual(await stepsOn(main.bench), ['Carve', 'Drill', 'Thread']);
      assert.deepEqual(await stepsOn(extra.bench), []);
      assert.deepEqual(await hours(extra.wish), ['3.00', '0.00', '3.00']);
      assert.deepEqual(await hours(main.wish), ['2.00', '0.00', '2.00']);
      // Clocked where it stands now, counted once, for the extra alone.
      await clocked(extra.steps[0]!, 90);
      await clocked(main.steps[0]!, 30);
      assert.deepEqual(await hours(extra.wish), ['3.00', '1.50', '1.50']);
      assert.deepEqual(await hours(main.wish), ['2.00', '0.50', '1.50']);
      const page = await w.page(`${WISH}_detail`, {
        record: extra.wish,
        [`${N}parameter.${WISH}_get_legal_entity_scope`]: w.company,
      });
      for (const one of [
        /Hours planned 3(?:\.00)?\b/u,
        /Hours used 1\.50?\b/u,
        /Hours left 1\.50?\b/u,
      ])
        assert.match(page, one);
      // A clock ran: it is not taken back.
      assert.match(
        await move(extra.bench, { lines: [], into: 'back' }),
        /Something has happened with a moved line since/u,
      );
      assert.equal((await stepsOn(main.bench)).length, 3);
    });

    await t.test('taken back, joined again, billed at its price', async () => {
      const extra = await wished('Bells', '350', [['Sew', '1']]);
      await opened(extra);
      const join = () =>
        move(extra.bench, { lines: extra.steps, into: main.bench });
      await join();
      assert.match(
        await move(extra.bench, { lines: [], into: 'back' }),
        /1 line/u,
      );
      assert.deepEqual(await stepsOn(extra.bench), ['Sew']);
      assert.deepEqual(await hours(extra.wish), ['1.00', '0.00', '1.00']);
      await join();
      // Its emptied bench is closed; the wish is in hand and can be billed.
      assert.match(
        await said(w.move(WISH, extra.wish, 'take_in_hand')),
        /Bells is Open/u,
      );
      await w.move(BENCH, extra.bench, 'close_as_joined');
      await w.move(WISH, extra.wish, 'take_in_hand');
      assert.equal(await w.state(WISH, extra.wish), 'in_hand');
      const bill = await w.press(`${WISH}_puppet_bills_generate`, {
        ...(await w.onRecord(WISH, extra.wish)),
        shares: [{ lineId: extra.price, upTo: '100' }],
      });
      const { documentId } = bill.capabilityResult as { documentId: string };
      const [line, ...more] = await w.linesOf(`${BILL}_lines`, documentId);
      assert.equal(more.length, 0);
      assert.equal(Number(line!.values[field(`${BILL}_lines_amount`)]), 350);
      await w.edit(BILL, documentId, { document_date: day() });
      await w.post(`${BILL}_action_issue`, documentId);
      // Nothing is taken back any more, from either bench.
      for (const bench of [extra.bench, main.bench])
        assert.match(
          await move(bench, { lines: [], into: 'back' }),
          /moved on since|current state|no move of this record/u,
        );
      assert.match(
        await said(w.move(BENCH, extra.bench, 'open_it_again')),
        /Bells is In hand/u,
      );
      assert.ok((await stepsOn(main.bench)).includes('Sew'));
      assert.deepEqual(await hours(extra.wish), ['1.00', '0.00', '1.00']);
    });
  }),
);
