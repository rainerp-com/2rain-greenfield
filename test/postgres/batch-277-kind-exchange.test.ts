// postgres-suite: postgres-712 (estimate 200 s)
/**
 * BATCH-277: EXCHANGE-ASKS-1 and KIND-COUNT-1. An exchange takes another one of
 * the kind while nobody asked for it. The last one, which somebody did ask for,
 * is refused where the company chose "stop"; where it chose to be told, it goes
 * and the booking that is short is named. Machines are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { exchangeAsks, SIZE } from '../helpers/batch-277-kind-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { N, withProofWorld, type ProofWorld } from '../helpers/proof-world.js';
import { PUMP, SLOT, UNIT } from '../helpers/several-units.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Yard = Awaited<ReturnType<typeof kindYard>>;

/** The exchange as its page presses it; 'succeeded' or why not. */
const exchange = async (
  w: ProofWorld,
  y: Yard,
  line: string,
  other: string,
  reason: string | null,
) => {
  const booked = (await y.live(line, SLOT))!;
  const { entry, operationGateway } = w.world.runtime;
  const moves = await entry.run(manager, (view) =>
    operationGateway.previewUnitStock(
      view,
      `${N}operation.${UNIT}_pump_exchange`,
      line,
      booked.bookingId,
      COMPANY,
      other,
    ),
  );
  return w.tried(
    `${UNIT}_pump_exchange`,
    await w.onRecord(UNIT, line, {
      bookingId: booked.bookingId,
      bookingRevision: booked.revision,
      replacementResourceId: other,
      reason,
      ...moves?.arguments,
    }),
  );
};

for (const short of ['stop', 'warn'] as const)
  test(
    `BATCH-277: an exchange beside what is asked for by kind (${short})`,
    {
      timeout: 900_000,
    },
    () =>
      withProofWorld(
        `batch-277-kind-exchange-${short}`,
        exchangeAsks(short),
        async (w) => {
          await w.clock('2027-06-01T09:00');
          const y = await kindYard(w, '', { stocked: '7' });
          for (const pump of y.pumps)
            assert.equal(await y.belongs('remove', y.kind, pump), 'succeeded');
          const [small, big] = [
            await w.create(SIZE, { name: 'Small' }),
            await w.create(SIZE, { name: 'Big' }),
          ];
          const machine = async (name: string, size: string) => {
            const id = await w.create(
              PUMP,
              { name },
              { stock_item: y.item, kept_at: y.depot, out_at: y.out, size },
            );
            assert.equal(await y.belongs('add', y.kind, id), 'succeeded');
            return id;
          };
          const [s1, s2, s3] = [
            await machine('S-1', small),
            await machine('S-2', small),
            await machine('S-3', small),
          ];
          const large = await w.create(
            PUMP,
            { name: 'B-1' },
            { stock_item: y.item, kept_at: y.depot, out_at: y.out, size: big },
          );
          const [alder, birk] = [
            await y.lineOf('Alder'),
            await y.lineOf('Birk'),
          ];
          await alder.unit.hold(s1);
          await alder.unit.confirm();
          assert.equal(await birk.asks.hold('1'), 'succeeded');
          assert.equal(await birk.asks.confirm(), 'succeeded');
          assert.equal(await y.free(), 1);

          // S-1 breaks: S-2 and S-3 are there, one of them for Birk.
          await w.move(PUMP, s1, 'break');
          assert.equal(await y.free(), 1);
          const { line } = alder.unit;
          assert.notEqual(
            await exchange(w, y, line, large, 'It broke'),
            'succeeded',
            'another size',
          );
          assert.notEqual(
            await exchange(w, y, line, s2, null),
            'succeeded',
            'no reason',
          );
          assert.equal(await exchange(w, y, line, s2, 'It broke'), 'succeeded');
          assert.equal(await y.free(), 0);
          assert.equal(await y.short(y.kind), null);

          // S-2 breaks too: only S-3 is there, and Birk asked for one.
          await w.move(PUMP, s2, 'break');
          const last = await exchange(w, y, line, s3, 'It broke too');
          const told = await y.short(y.kind);
          const holder = async () =>
            (
              await w.pool.query<{ id: string }>(
                `SELECT d.record_id::text AS id FROM platform.booking_commitments f
                 JOIN platform.booking_resources d USING (resource_key)
                WHERE f.booking_id=$1`,
                [(await y.live(line, SLOT))!.bookingId],
              )
            ).rows[0]!.id;
          if (short === 'stop') {
            assert.match(last, /booking\.classCapacityTaken/u);
            assert.equal(await holder(), s2, 'it moved all the same');
            assert.equal(told, null);
            assert.equal(await birk.asks.choose(s3), 'succeeded');
          } else {
            assert.equal(last, 'succeeded');
            assert.equal(await holder(), s3);
            assert.deepEqual(
              told!.lines.map(({ by, asked, missing }) => [
                by.recordId,
                asked,
                missing,
              ]),
              [[birk.unit.line, 1, 1]],
            );
          }
          assert.equal(await y.free(), 0);
        },
      ),
  );
