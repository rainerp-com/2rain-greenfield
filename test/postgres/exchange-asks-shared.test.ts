// postgres-suite: postgres-650 (estimate 200 s)
/**
 * EXCHANGE-ASKS-1, review B1: what is booked may be a type that all companies
 * share, so it has no company of its own. Its exchange is asked, written down
 * and undone all the same, and its Return opens its record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  HIRE,
  PUMP,
  RECEIPT,
  SHARED_STEPS,
  SIZE,
  SWAP,
  TRIP,
} from '../helpers/exchange-asks-steps.js';
import { linkedRecords, wall } from '../helpers/exchange-asks-world.js';
import { later } from '../helpers/proof-hire-price.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import {
  N,
  field,
  relation,
  when,
  withProofWorld,
  type Booked,
  type Json,
} from '../helpers/proof-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'an exchange of what all companies share',
  { timeout: 1_200_000 },
  async (t) => {
    await withProofWorld('exchange-asks-shared', SHARED_STEPS, async (w) => {
      const { runtime } = w.app;
      const list = linkedRecords(w);
      /** A record of a type that all companies share names no company. */
      const shared = async (
        type: string,
        name: string,
        relations: Json = {},
      ) => {
        const recordId = randomUUID();
        await w.press(`${type}_create`, {
          recordId,
          values: { [field(`${type}_name`)]: name },
          relations,
        });
        return recordId;
      };
      const size = await shared(SIZE, 'Small');
      const other = await shared(SIZE, 'Large');
      const pump = (name: string, of = size) =>
        shared(PUMP, name, { [relation(`${PUMP}_size`)]: of });
      const [a, b, c] = [await pump('A'), await pump('B'), await pump('C')];
      const large = await pump('L', other);
      const from = Math.floor(Date.now() / 60_000) * 60_000 - 30 * 60_000;
      const hire = await w.create(
        HIRE,
        {
          name: 'H',
          currency: 'CAD',
          starts_at: when(wall(from)),
          ends_at: when(later(wall(from), 10)),
        },
        { customer: await w.party('Alder') },
      );
      await w.move(HIRE, hire, 'agree');
      let booking: Booked;
      const step = async (verb: string, args: Json) => {
        const operationId = `${N}operation.${HIRE}_pump_${verb}`;
        const done = await runtime.entry.run(MANAGER, async (view) => {
          const { operationGateway, operationMediation } = runtime;
          const input = (await w.onRecord(HIRE, hire, args)) as never;
          const request = () => ({
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            confirmationGrant:
              verb === 'hold'
                ? null
                : operationMediation.issueOrdinaryGrant(
                    view,
                    operationId,
                    input,
                  ),
            idempotencyKey: randomUUID(),
          });
          const by = (read?: string) =>
            operationMediation.issueInvocation(
              view,
              'UI',
              COMPANY,
              undefined,
              read,
            );
          const follows = await operationGateway.previewFollows(
            view,
            request(),
            by(),
          );
          return operationGateway.invoke(view, request(), by(follows?.digest));
        });
        booking = done.capabilityResult as unknown as Booked;
      };
      const now = () => ({
        bookingId: booking.bookingId,
        bookingRevision: booking.revision,
      });
      const exchange = (to: string, reason = 'It leaks') =>
        w
          .clock(Date.now())
          .then(() =>
            step('exchange', { ...now(), replacementResourceId: to, reason }),
          );
      const swaps = async () =>
        Promise.all(
          (await list(SWAP, hire)).map(async ({ recordId, cells }) => ({
            state: await w.state(SWAP, recordId),
            cells,
            trips: await Promise.all(
              (await list(TRIP, recordId)).map((one) =>
                w.state(TRIP, one.recordId),
              ),
            ),
          })),
        );
      await w.clock(from - 60_000);
      await step('hold', {
        resourceId: c,
        quantity: '1',
        interval: {
          kind: 'time',
          start: wall(from),
          end: later(wall(from), 10),
        },
      });
      await step('confirm', now());

      await t.test(
        'before the hand-over: taken, and nothing is written down; another size is refused',
        async () => {
          assert.match(
            await refusal(exchange(large)),
            /booking\.exchangeOtherKind/u,
          );
          await exchange(a);
          assert.deepEqual(await swaps(), []);
        },
      );
      await t.test(
        'after it: written down, with what came back copied from the shared one, and a trip each way',
        async () => {
          await step('start', { ...now(), reason: null });
          await exchange(b);
          const [swap, ...more] = await swaps();
          assert.deepEqual(more, []);
          assert.equal(swap!.state, 'open');
          for (const cell of [a, b, 'A', 'It leaks'])
            assert.ok(swap!.cells.includes(cell), cell);
          assert.deepEqual(swap!.trips, ['planned', 'planned']);
        },
      );
      await t.test(
        'undone: the Swap and both trips are called off',
        async () => {
          await exchange(a, 'The wrong one');
          const [swap, ...more] = await swaps();
          assert.deepEqual(more, []);
          assert.equal(swap!.state, 'taken_back');
          assert.deepEqual(swap!.trips, ['not_needed', 'not_needed']);
        },
      );
      await t.test(
        'a Return that opens a record reads the shared one too',
        async () => {
          await w.clock(Date.now());
          await step('return', { ...now(), reason: null });
          const [receipt] = await list(RECEIPT, hire);
          assert.ok(receipt!.cells.includes('A'));
          assert.ok(receipt!.cells.includes(a));
        },
      );
    });
  },
);
