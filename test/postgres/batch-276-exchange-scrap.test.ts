// postgres-suite: postgres-657 (estimate 200 s)
/**
 * BATCH-276: a pump is written off (SELL-HOME-1) after an exchange took it off
 * a hire (EXCHANGE-ASKS-1); the exchange that would put it back is then tried.
 * Three small pumps in stock, one of them out: 2 at the depot, 1 out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKS_STEPS,
  CHECK,
  HIRE,
  PUMP,
} from '../helpers/exchange-asks-steps.js';
import { withAsks } from '../helpers/exchange-asks-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { entity } from '../helpers/proof-names.js';
import { free } from '../helpers/sell-home-steps.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const SCRAP: readonly Step[] = [
  {
    name: 'A pump can be written off from where it stands',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(PUMP),
      states: [],
      transitions: [{ label: 'Scrap', from: 'Available', to: 'Written off' }],
    }),
  },
  {
    name: 'Written off only while free',
    draft: () => free('Scrap', 'adjustment'),
  },
];

test(
  'written off after an exchange, a pump does not come back onto the hire',
  { timeout: 1_200_000 },
  async (t) => {
    await withAsks(
      'batch-276-exchange-scrap',
      async (w, a) => {
        const { s1, s2, s3 } = a.pumps;
        const hire = await a.agreed(s1);
        await hire.out();
        let revision = hire.booking()!.revision;
        const exchange = async (other: string, reason: string) => {
          const { done } = await a.pressed(
            {
              ...hire,
              now: () => ({
                bookingId: hire.booking()!.bookingId,
                bookingRevision: revision,
              }),
            },
            other,
            reason,
          );
          ({ revision } = done.capabilityResult as unknown as {
            revision: number;
          });
        };
        const inOrder = async () => {
          for (const { recordId } of await a.checks(hire.id))
            if ((await w.state(CHECK, recordId)) !== 'in_order')
              await w.move(CHECK, recordId, 'in_order');
        };
        /** What stands: the pumps, the pieces, the swaps and their trips. */
        const stands = async () => ({
          pumps: await Promise.all([s1, s2, s3].map((p) => w.state(PUMP, p))),
          pieces: await a.pieces(),
          swaps: (await a.swaps(hire.id)).map(({ state, trips }) => [
            state,
            ...trips.map(({ words }) => words.split(' ')[1]).sort(),
          ]),
          bookings: (
            await w.pool.query<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id = $1',
              [hire.booking()!.bookingId],
            )
          ).rows[0]!.n,
        });

        await t.test('on the hire it cannot be written off: 2/1', async () => {
          assert.match(
            await refusal(w.move(PUMP, s1, 'scrap')),
            /S-1 is not free: Hires /u,
          );
          assert.equal(await a.pieces(), '2/1');
        });

        await t.test(
          'exchanged, checked and written off with its slip: 1/1, and the other is not free now',
          async () => {
            await exchange(s2, 'The casing is cracked');
            assert.equal(await a.pieces(), '2/1');
            await inOrder();
            await w.move(PUMP, s1, 'scrap');
            await a.writtenOff('1', a.depot);
            assert.equal(await a.pieces(), '1/1');
            assert.match(
              await refusal(w.move(PUMP, s2, 'scrap')),
              /S-2 is not free: Hires /u,
            );
            assert.deepEqual((await stands()).pumps, [
              'written_off',
              'available',
              'available',
            ]);
          },
        );

        await t.test(
          'the exchange back is refused and moves nothing: 1/1, one open swap with both trips',
          async () => {
            const before = await stands();
            assert.deepEqual(before.swaps, [['open', 'planned', 'planned']]);
            for (const channel of ['UI', 'API'] as const) {
              const said = await refusal(
                a.pressed(
                  {
                    ...hire,
                    now: () => ({
                      bookingId: hire.booking()!.bookingId,
                      bookingRevision: revision,
                    }),
                  },
                  s1,
                  'It was the wrong one',
                  { channel, read: channel === 'UI' },
                ),
              );
              assert.notEqual(
                said,
                'done',
                `${channel}: a scrapped pump went out`,
              );
              assert.match(said, /written off|cannot be booked|booking\./iu);
              assert.deepEqual(await stands(), before);
            }
          },
        );

        await t.test(
          'the third pump takes the place: 1/1, a swap of its own, and the scrapped one stays scrapped',
          async () => {
            await exchange(s3, 'It leaks too');
            assert.equal(await a.pieces(), '1/1');
            const now = await stands();
            assert.equal(now.pumps[0], 'written_off');
            assert.equal(now.swaps.length, 2);
            assert.match(await w.page(HIRE, hire.id), /S-3/u);
          },
        );
      },
      [...ASKS_STEPS, ...SCRAP],
    );
  },
);
