// postgres-suite: postgres-771 (estimate 200 s)
/**
 * LINES-FOLLOW-1, parts 1 and 3, on PostgreSQL, for a repair and for a sale
 * from the shelf: a hold follows its line, and the lines of one record help
 * each other. Every figure was worked out by hand; what is held, taken and free
 * of an item always adds up to what was brought in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  followChange,
  TRADES,
  withFollowing,
  withoutFollowing,
} from '../helpers/lines-follow-designs.js';
import { linesFollowWorld, refusal } from '../helpers/lines-follow-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf, ledger } from '../helpers/tracked-documents.js';
import {
  changed,
  entity,
  field,
  JOB,
} from '../helpers/part-for-record-designs.js';

test(
  'LINES-FOLLOW-1: a hold follows its line, and lines of one record help each other',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'lines-follow',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          withFollowing(),
          'lines-follow',
          connection,
          pool,
        );
        const south = await w.place('SOUTH');
        try {
          for (const type of TRADES) {
            const r = w.of(type);
            const sku = (name: string) =>
              w.item(`${name}-${type === JOB ? 'R' : 'S'}`);
            await t.test(
              `${type}: 6 held, lowered to 4: 2 are free at once; raised, 1 is short; removed, all is free`,
              async () => {
                const hose = await sku('HOSE');
                await w.shelve(hose, '6');
                const a = await r.open('Lowers', [[hose, '6']]);
                const line = a.lines[0]!;
                assert.deepEqual(await w.shelf(hose), {
                  here: 6,
                  held: 6,
                  free: 0,
                });
                const stage = await r.stage(a.recordId);
                await r.need(line, '4');
                assert.deepEqual(
                  await w.shelf(hose),
                  { here: 6, held: 4, free: 2 },
                  'a lowered line keeps what it no longer needs',
                );
                assert.equal(await r.stage(a.recordId), stage);
                // Somebody else gets one of the two.
                const b = await r.open('Takes one', [[hose, '1']]);
                assert.equal(await w.heldFor(b.lines[0]!), 1);
                await r.need(line, '7');
                assert.equal(
                  await w.heldFor(line),
                  5,
                  'a raised line holds more or less than is free',
                );
                assert.equal(await w.heldFor(b.lines[0]!), 1);
                assert.deepEqual(await w.shelf(hose), {
                  here: 6,
                  held: 6,
                  free: 0,
                });
                const shortLines = await w.runtime.entry.run(
                  w.manager,
                  (view) =>
                    w.runtime.orderedFor.heldInPart(view, w.scope[2]!, {
                      entityId: entity(type),
                      recordId: a.recordId,
                    }),
                );
                assert.ok(shortLines !== 'withheld');
                const [short] = shortLines;
                assert.deepEqual(
                  [short?.needs, short?.held, short?.open],
                  ['7', '5', '2'],
                  'the page does not say how many are short',
                );
                // The words of a line change nothing.
                w.succeeded(await r.save(line, { description: 'Long hose' }));
                assert.equal(await w.heldFor(line), 5);
                w.succeeded(await r.remove(line));
                assert.deepEqual(await w.shelf(hose), {
                  here: 6,
                  held: 1,
                  free: 5,
                });
              },
            );

            await t.test(
              `${type}: a part taken stays taken; only the hold of the rest follows`,
              async () => {
                const belt = await sku('BELT');
                await w.shelve(belt, '6');
                const a = await r.open('Partly taken', [[belt, '6']]);
                const line = a.lines[0]!;
                await r.take(a.recordId, { [line]: '2' });
                assert.deepEqual(await w.shelf(belt), {
                  here: 4,
                  held: 4,
                  free: 0,
                });
                await r.need(line, '3');
                assert.deepEqual(await w.shelf(belt), {
                  here: 4,
                  held: 1,
                  free: 3,
                });
                await r.take(a.recordId);
                assert.deepEqual(await w.shelf(belt), {
                  here: 3,
                  held: 0,
                  free: 3,
                });
              },
            );

            await t.test(
              `${type}: what one line gives up goes to the record's own other line, never beyond its need`,
              async () => {
                const bolt = await sku('BOLT');
                await w.shelve(bolt, '4');
                const a = await r
                  .open('Helps', [
                    [bolt, '4'],
                    [bolt, '2'],
                  ])
                  .catch((error: Error) => error.message);
                // Four on the shelf for six: the opening does not hold a part.
                assert.match(String(a), /line 2 needs 2/u);
                const b = await r.open('Helps 2', [[bolt, '4']]);
                const second = await r.add(b.recordId, bolt, '2', '2');
                assert.equal(await w.heldFor(second), 0);
                await r.need(b.lines[0]!, '1');
                assert.deepEqual(
                  [await w.heldFor(b.lines[0]!), await w.heldFor(second)],
                  [1, 2],
                  'the record’s own line does not get what the other gave up',
                );
                assert.deepEqual(await w.shelf(bolt), {
                  here: 4,
                  held: 3,
                  free: 1,
                });
              },
            );

            await t.test(
              `${type}: taking uses its own hold, then free stock, then the spare of its own record, and says so`,
              async () => {
                const nut = await sku('NUT');
                await w.shelve(nut, '7');
                const a = await r.open('Has a spare', [[nut, '4']]);
                const other = await r.open('Another', [[nut, '3']]);
                const line = a.lines[0]!;
                const table = w.table(entity(`${type}_lines`));
                const needed = table.column(field(`${type}_lines_needed`));
                // From before this choice: the line needs 1 and still holds 4;
                // the other record's line needs 1 and still holds 3.
                await pool.query(
                  `UPDATE ${table.name} SET ${needed} = 1 WHERE record_id = ANY($1::uuid[])`,
                  [[line, other.lines[0]]],
                );
                const second = await r.add(a.recordId, nut, '2', '2');
                assert.equal(await w.heldFor(second), 0);
                assert.deepEqual(await w.shelf(nut), {
                  here: 7,
                  held: 7,
                  free: 0,
                });
                const slip = await r.slip(a.recordId, { [second]: '2' });
                const { review } = await r.review(slip);
                assert.match(
                  review.summary,
                  /other lines of this record help with what they hold and do not need: line 1 gives 2 of the 4 EA held for it\./u,
                );
                await r.confirm(slip);
                assert.deepEqual(
                  [await w.heldFor(line), await w.heldFor(other.lines[0]!)],
                  [2, 3],
                  'the wrong line gave its stock',
                );
                assert.deepEqual(await w.shelf(nut), {
                  here: 5,
                  held: 5,
                  free: 0,
                });
                // Three for line 2: line 1 has 1 to spare, the other record 2.
                await pool.query(
                  `UPDATE ${table.name} SET ${needed} = 5 WHERE record_id = $1`,
                  [second],
                );
                const more = await r.slip(a.recordId, { [second]: '3' });
                assert.match(
                  await refusal(r.tryTake(more)),
                  /RESERVATION_SHORTAGE|held|reserved/iu,
                  'another record’s stock was taken',
                );
                assert.deepEqual(await w.shelf(nut), {
                  here: 5,
                  held: 5,
                  free: 0,
                });
              },
            );

            await t.test(
              `${type}: only what a line does not need itself helps, also when both lines are on one slip`,
              async () => {
                const cap = await sku('CAP');
                await w.shelve(cap, '4');
                const a = await r.open('One slip', [[cap, '4']]);
                const line = a.lines[0]!;
                const second = await r.add(a.recordId, cap, '2', '2');
                const table = w.table(entity(`${type}_lines`));
                const needed = table.column(field(`${type}_lines_needed`));
                const asks = (quantity: string) =>
                  pool.query(
                    `UPDATE ${table.name} SET ${needed} = $2::numeric WHERE record_id = $1`,
                    [line, quantity],
                  );
                // It holds 4 and needs 3: 1 to spare, and 2 are wanted.
                await asks('3');
                const slip = await r.slip(a.recordId, { [second]: '2' });
                assert.match(
                  await refusal(r.tryTake(slip)),
                  /RESERVATION_SHORTAGE|held|reserved/iu,
                  'a line gave what it needs itself',
                );
                assert.equal(await w.heldFor(line), 4);
                w.succeeded(
                  await w.world.invoke(`${r.slipType}_action_discard`, {
                    recordId: slip,
                    expectedRevision: (await w.world.read(r.slipType, slip))
                      .revision,
                  }),
                );
                // It needs 1: both lines on one slip, 3 leave and 1 stays held.
                await asks('1');
                await r.take(a.recordId, { [line]: '1', [second]: '2' });
                assert.deepEqual(await w.shelf(cap), {
                  here: 1,
                  held: 1,
                  free: 0,
                });
              },
            );
          }

          await t.test(
            'two shops: a line follows the shelf of its own shop alone',
            async () => {
              const jobs = w.of(JOB);
              const seal = await w.item('SEAL-2');
              await w.shelve(seal, '5');
              await w.shelve(seal, '3', '2', south);
              const north = await jobs.open('North', [[seal, '5']]);
              const far = await jobs.open('South', [[seal, '3']], south);
              await jobs.need(north.lines[0]!, '2');
              assert.deepEqual(
                [await w.shelf(seal), await w.shelf(seal, south)],
                [
                  { here: 5, held: 2, free: 3 },
                  { here: 3, held: 3, free: 0 },
                ],
              );
              // Three lie free in the north; a line of the south gets none.
              await jobs.need(far.lines[0]!, '6');
              assert.equal(await w.heldFor(far.lines[0]!), 3);
            },
          );

          await t.test(
            'two people at once: one raises, one lowers, and nothing is held twice',
            async () => {
              const jobs = w.of(JOB);
              const pin = await w.item('PIN-2');
              await w.shelve(pin, '10');
              const a = await jobs.open('One', [[pin, '5']]);
              const b = await jobs.open('Two', [[pin, '5']]);
              for (let round = 0; round < 4; round += 1) {
                const low = round % 2 ? a : b;
                const high = round % 2 ? b : a;
                await Promise.all([
                  jobs.need(low.lines[0]!, '2'),
                  jobs.need(high.lines[0]!, '9'),
                ]);
                const held = [
                  await w.heldFor(low.lines[0]!),
                  await w.heldFor(high.lines[0]!),
                ];
                assert.equal(held[0], 2);
                assert.ok(held[1]! <= 8, `held ${String(held)}`);
                const shelf = await w.shelf(pin);
                assert.equal(shelf.here, 10);
                assert.equal(shelf.held, held[0]! + held[1]!);
                // Whoever came second: saved once more it holds what is free.
                await jobs.need(high.lines[0]!, '8');
                assert.equal(await w.heldFor(high.lines[0]!), 8);
              }
            },
          );
          await t.test(
            'lots L-1 and L-2, and the serial S-4 alone, come back as themselves',
            async () => {
              const [tenantId, environmentId, company] = w.scope as [
                string,
                string,
                string,
              ];
              await switchStockTracking(
                pool,
                { tenantId, environmentId },
                await seatStaffAccount(
                  pool,
                  { tenantId, environmentId },
                  'staff-owner',
                ),
                company,
              );
              const tracked = itemsOf({
                world: w.world,
                item: await w.item('PLAIN'),
                succeeded: w.succeeded,
              } as never);
              for (const type of TRADES) {
                const r = w.of(type);
                const mark = type === JOB ? 'R' : 'S';
                const oil = await tracked('batch', `OIL-${mark}`);
                await comesIn(w.world, oil, w.main, [
                  ['L-1', '3'],
                  ['L-2', '4'],
                ]);
                const a = await r.open('Lots', []);
                const line = await r.add(a.recordId, oil, '5', '1');
                w.succeeded(
                  await w.press(r.stock.takeOperationId, {
                    recordId: a.recordId,
                    quantities: [
                      { lineId: line, quantity: '3', trackingNumber: 'L-1' },
                      { lineId: line, quantity: '2', trackingNumber: 'L-2' },
                    ],
                  }),
                );
                const newest = async (record: string) => {
                  const slips = w.table(entity(r.slipType));
                  const { rows } = await pool.query<{ id: string }>(
                    `SELECT record_id::text AS id FROM ${slips.name} WHERE ${slips.link(
                      w.storage.relations.find(
                        (one) =>
                          one.sourceEntityId === entity(r.slipType) &&
                          one.targetEntityId === entity(type),
                      )!.relationId,
                    )} = $1`,
                    [record],
                  );
                  assert.equal(rows.length, 1);
                  return rows[0]!.id;
                };
                await r.confirm(await newest(a.recordId));
                assert.deepEqual(await ledger(pool, oil, w.main), {
                  'L-2': '2',
                });
                const ask = (await r.ask(line, '2'))!;
                assert.deepEqual(ask.rows.map((row) => row.number).sort(), [
                  'L-1',
                  'L-2',
                ]);
                const rows = (back: Readonly<Record<string, string>>) =>
                  ask.rows.map((row) => ({
                    slipLineId: row.slipLineId,
                    quantity: back[row.number!] ?? '0',
                    place: null,
                  }));
                w.succeeded(
                  await r.answer(
                    line,
                    '2',
                    ask,
                    rows({ 'L-1': '2', 'L-2': '1' }),
                  ),
                );
                assert.deepEqual(await ledger(pool, oil, w.main), {
                  'L-1': '2',
                  'L-2': '3',
                });
                assert.equal(await r.needs(line), 2);

                const drill = await tracked('unit', `DRILL-${mark}`);
                const serials = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5'];
                await comesIn(
                  w.world,
                  drill,
                  w.main,
                  serials.map((one) => [one, '1'] as const),
                );
                const b = await r.open('Serials', []);
                const five = await r.add(b.recordId, drill, '5', '1');
                w.succeeded(
                  await w.press(r.stock.takeOperationId, {
                    recordId: b.recordId,
                    quantities: serials.map((trackingNumber) => ({
                      lineId: five,
                      quantity: '1',
                      trackingNumber,
                    })),
                  }),
                );
                await r.confirm(await newest(b.recordId));
                const which = (await r.ask(five, '4'))!;
                w.succeeded(
                  await r.answer(
                    five,
                    '4',
                    which,
                    which.rows.map((row) => ({
                      slipLineId: row.slipLineId,
                      quantity: row.number === 'S-4' ? '1' : '0',
                      place: null,
                    })),
                  ),
                );
                assert.deepEqual(await ledger(pool, drill, w.main), {
                  'S-4': '1',
                });
              }
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'LINES-FOLLOW-1: a company that chose nothing keeps every refusal it had',
  { timeout: 600_000 },
  async () => {
    // Only the repairs chose; the sales of the same company did not.
    const authored = changed(
      withoutFollowing(),
      followChange(JOB, { held: true, putBack: false, help: false }),
    );
    await withEphemeralPostgres(
      'lines-follow-not',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          authored,
          'lines-follow-not',
          connection,
          pool,
        );
        try {
          const sales = w.of(TRADES[1]);
          const cap = await w.item('CAP');
          await w.shelve(cap, '6');
          const a = await sales.open('As before', [[cap, '6']]);
          for (const work of [
            () => sales.need(a.lines[0]!, '4'),
            () => sales.remove(a.lines[0]!),
          ])
            assert.match(
              await refusal(work()),
              /Release the hold before changing the lines/u,
            );
          assert.equal(await w.heldFor(a.lines[0]!), 6);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
