// postgres-suite: postgres-703 (estimate 107 s)
/**
 * LOT-EXPIRY-1 on the application as it ships: a company's OWN arrival, made in
 * Customize, asks for the day a lot is good to on the page that brings it in.
 * A day that is none, or another one than the lot has, stops the arrival
 * before anything moves; a lot that has its day is not asked again.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { ownStockDesign, withOwnStock } from '../helpers/own-stock-world.js';
import {
  ARRIVAL,
  entity,
  field,
  ns,
} from '../helpers/part-for-record-designs.js';
import { words } from '../helpers/tracked-stock-world.js';

const MANAGER = 'northstar-demo-actor=manager';
const RECEIVE = `${ns}operation.${ARRIVAL}_action_receive_stock`;
/** What the page sends along with the yes. */
const hiddenOf = (html: string): Record<string, string> =>
  Object.fromEntries(
    [...html.matchAll(/<input type="hidden"[^>]*>/gu)].map(([input]) => {
      const read = (name: string) =>
        new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
      return [read('name'), read('value').replaceAll('&quot;', '"')];
    }),
  );
/** The lots a review asks a day for, and those that have one. */
const asks = (review: string) => ({
  asked: [
    ...review.matchAll(
      /<input type="date" name="([^"]+)"[^>]*data-arriving-lot="([^"]+)"/gu,
    ),
  ].map(([, input, lot]) => [lot!, input!] as const),
  has: [...review.matchAll(/<p data-arriving-lot="([^"]+)">([^<]*)</gu)].map(
    ([, lot, said]) => [lot!, said!] as const,
  ),
});

test('LOT-EXPIRY-1 on an own arrival', { timeout: 600_000 }, async (t) => {
  await withOwnStock('lot-expiry-own', ownStockDesign(), async (w) => {
    const scope = {
      tenantId: w.runtime.identity.tenantId,
      environmentId: w.runtime.identity.environmentId,
    };
    await managerIsOwner({ app: w } as never, w.pool, scope);
    const sealant = await w.item('SEALANT', {
      tracking: `${ns}option.item_tracking_batch`,
    });
    const day = async (after: number) =>
      (
        await w.pool.query<{ day: string }>(
          `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`,
          [scope.tenantId, after],
        )
      ).rows[0]!.day;
    const [soon, later] = [await day(20), await day(80)];
    const send = async (recordId: string, form: Record<string, string>) => {
      const response = await fetch(
        `${w.origin}/?${new URLSearchParams({
          surface: `${ns}surface.${ARRIVAL}_detail`,
          record: recordId,
          [`${ns}parameter.${ARRIVAL}_get_legal_entity_scope`]: COMPANY,
        }).toString()}`,
        {
          method: 'POST',
          headers: { cookie: MANAGER, origin: w.origin },
          body: new URLSearchParams(form),
        },
      );
      return response.text();
    };
    /** The arrival's own Receive, up to the page that asks for the yes. */
    const receive = async (lots: readonly (readonly [string, string])[]) => {
      const id = await w.arriving(
        sealant,
        lots.map(([lot, quantity]) => [lot, quantity, '3.25']),
      );
      const { revision } = await w.world.read(ARRIVAL, id);
      const review = await send(id, {
        operationId: RECEIVE,
        recordId: id,
        expectedRevision: String(revision),
        idempotencyKey: randomUUID(),
      });
      assert.match(review, /name="confirmationGrant"/u, words(review));
      return {
        id,
        review,
        confirm: (from: string, more: Record<string, string> = {}) =>
          send(id, { ...hiddenOf(from), ...more }),
      };
    };
    const moved = w.table(entity('inventory_movement'));
    const column = (name: string) =>
      moved.column(field(`inventory_movement_${name}`));
    /** What the movements hold, by lot; never read from a page. */
    const stock = async () =>
      Object.fromEntries(
        (
          await w.pool.query<{ lot: string; quantity: string }>(
            `SELECT ${column('tracking_number')} AS lot,
                    trim_scale(sum(${column('quantity_delta')}))::text AS quantity
               FROM ${moved.name} WHERE ${column('item_id')} = $1 AND archived_at IS NULL
              GROUP BY 1 ORDER BY 1`,
            [sealant],
          )
        ).rows.map(({ lot, quantity }) => [lot, quantity]),
      );
    /** Which days the database holds of a lot, oldest entry first. */
    const history = async (lot: string) =>
      (
        await w.pool.query<{ expires: string }>(
          'SELECT expires_on::text AS expires FROM platform.stock_lot_dates WHERE item_id=$1 AND lot=$2 ORDER BY change_no',
          [sealant, lot],
        )
      ).rows.map(({ expires }) => expires);

    await t.test('closed, or not added: nothing is asked', async () => {
      const closed = await receive([['L-1', '1']]);
      assert.doesNotMatch(closed.review, /data-arriving-lot/u);
      await closed.confirm(closed.review);
      await openDailyStock(w.pool, scope, ['lotExpiry']);
      const open = await receive([['L-2', '1']]);
      assert.doesNotMatch(open.review, /data-arriving-lot/u);
      await open.confirm(open.review);
      assert.deepEqual(await stock(), { 'L-1': '1', 'L-2': '1' });
      assert.deepEqual(await history('L-1'), []);
    });
    assert.equal(
      await w.runtime.entry.run(w.manager, (view) =>
        w.runtime.dailyStock.setPart(view, {
          company: COMPANY,
          part: 'lotExpiry',
          itemId: sealant,
          on: true,
        }),
      ),
      null,
    );

    await t.test(
      'the arrival asks for the day of each lot, and one may stay empty',
      async () => {
        const run = await receive([
          ['L-17', '7'],
          ['l-18', '5'],
        ]);
        const { asked } = asks(run.review);
        assert.deepEqual(asked.map(([lot]) => lot).toSorted(), [
          'L-17',
          'L-18',
        ]);
        const [, input] = asked.find(([lot]) => lot === 'L-17')!;
        await run.confirm(run.review, { [input]: soon });
        assert.deepEqual(await stock(), {
          'L-1': '1',
          'L-17': '7',
          'L-18': '5',
          'L-2': '1',
        });
        assert.deepEqual(await history('L-17'), [soon]);
        assert.deepEqual(await history('L-18'), []);
      },
    );

    await t.test(
      'more of a lot that has its day is not asked again',
      async () => {
        const run = await receive([['L-17', '3']]);
        const { asked, has } = asks(run.review);
        assert.deepEqual(asked, []);
        assert.equal(has[0]![0], 'L-17');
        assert.match(has[0]![1], new RegExp(`is good to ${soon} already`, 'u'));
        await run.confirm(run.review);
        assert.equal((await stock())['L-17'], '10');
        assert.deepEqual(await history('L-17'), [soon]);
      },
    );

    await t.test(
      'a day that is none, or another one than somebody just gave the lot, stops the arrival before anything moves',
      async () => {
        const run = await receive([['L-19', '4']]);
        const [[, input]] = asks(run.review).asked as [
          readonly [string, string],
        ];
        const stands = async () =>
          (await w.world.read(ARRIVAL, run.id)).revision;
        const before = await stands();
        const wrong = await run.confirm(run.review, { [input]: '2027-02-30' });
        assert.match(
          words(wrong),
          /“2027-02-30” is not a day lot L-19 can be good to/u,
        );
        assert.deepEqual(await history('L-19'), []);
        assert.equal(
          await w.runtime.entry.run(w.manager, (view) =>
            w.runtime.dailyStock.setDate(view, {
              company: COMPANY,
              itemId: sealant,
              lot: 'L-19',
              expires: later,
            }),
          ),
          null,
        );
        const other = await run.confirm(wrong, { [input]: soon });
        assert.match(
          words(other),
          new RegExp(`Lot L-19 is good to ${later} already`, 'u'),
        );
        assert.equal((await stock())['L-19'], undefined);
        assert.equal(await stands(), before, 'the arrival moved on');
        assert.deepEqual(await history('L-19'), [later]);
        // The page now says the day the lot has, asks for none, and goes on.
        assert.deepEqual(asks(other).asked, []);
        await run.confirm(other);
        assert.equal((await stock())['L-19'], '4');
        assert.deepEqual(await history('L-19'), [later]);
      },
    );
  });
});
