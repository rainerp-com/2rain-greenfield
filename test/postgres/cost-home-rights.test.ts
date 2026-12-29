// postgres-suite: postgres-647 (estimate 200 s)
/**
 * COST-HOME-1 on PostgreSQL: a business with none of the built-in receipts,
 * bills and orders. What its goods cost comes from two of the owner's own
 * record types, and only who may read them ALL is told a cost, on any page.
 * One of the two is then taken out by a rollback: its cost still counts, and is
 * told to who could read that type before, and to nobody else (FINISH-COST-1).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  STOCK_COST_UNSEEN_PERMISSION_ID,
  STOCK_COST_UNSEEN_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  deliveriesChange,
  DELIVERY,
  PURCHASE,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  centsOf,
  costsToldTo,
  deliver,
  PEOPLE,
  press,
  recordOf,
  review,
  type Reviewed,
  roleOf,
  STANDARD_COST,
  valueOf,
} from '../helpers/cost-home-world.js';
import {
  ARRIVAL,
  entity,
  JOB,
  withGoodsBack,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const TAKE = deriveLineStockIds(entity(`${JOB}_lines`)).issueOperationId;
const TICK = [
  [STOCK_COST_UNSEEN_PERMISSION_ID, STOCK_COST_UNSEEN_RESOURCE_ID],
] as const;
const SOURCES = [ARRIVAL, `${ARRIVAL}_lines`, DELIVERY, `${DELIVERY}_lines`];
const { BUYER, MANAGER } = PEOPLE;
/** 10.00 each, 50.00 or 5000 cents for five; an ID may hold such digits. */
const NO_AMOUNT = /50\.00|10\.00|200\.00|150\.00|"-?5000"|CAD 10/u;
const said = (work: Promise<unknown>) =>
  work.then(
    (done) =>
      assert.fail(
        'a costed take is worked out for them: ' + JSON.stringify(done),
      ),
    (error: Error & { code?: string }) =>
      `${String(error.code)}: ${error.message}`,
  );

test(
  'COST-HOME-1: a cost made of an owner’s own arrivals is told to who may read them all',
  { timeout: 900_000 },
  async (t) => {
    const authored = withPurchases(
      withGoodsBack(withoutOrderingFor(false, withoutOrders())),
    );
    await withEphemeralPostgres(
      'cost-home-rights',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'cost-home-rights',
          connection,
          pool,
        );
        try {
          const item = await w.item('PUMP', { standard_cost_cad: '7.31' });
          const o = await w.order('Stock', [{ item, quantity: '10' }]);
          const truck = await w.arrival('Truck', o.recordId, [
            { item, quantity: '10', origin: o.lines[0]!, cost: '8' },
          ]);
          await w.receive(truck);
          await deliver(
            w,
            { item, quantity: '10', cost: '12' },
            w.now(120_000),
          );
          const slip = async (quantity: string) => {
            const one = await w.job('Take', [[item, quantity]]);
            return w.takeSlip(one.recordId);
          };
          const role = await roleOf(w, pool);

          await t.test('10 at 8.00 and 10 at 12.00 are 200.00', async () => {
            for (const kind of ['get', 'list'] as const) {
              const told = await valueOf(w.runtime, MANAGER, item, kind);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.inventory_value, 'CAD 200.00');
              assert.equal(told.average_cost, 'CAD 10');
              assert.equal(told.unvalued_quantity, '0');
            }
          });

          let held: { slip: string; reviewed: Reviewed } | undefined;
          await t.test(
            'who may read every arrival is told, as the owner',
            async () => {
              await role([]);
              const told = await valueOf(w.runtime, BUYER, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.inventory_value, 'CAD 200.00');
              const five = await slip('5');
              held = {
                slip: five,
                reviewed: await review(w, BUYER, TAKE, five),
              };
              assert.match(
                JSON.stringify(held.reviewed.review.rows),
                /50\.00/u,
              );
              assert.equal(
                (await recordOf(w, BUYER, 'item', item)).values[STANDARD_COST],
                '7.310000000000000000',
              );
            },
          );
          const { slip: five, reviewed } = held!;

          for (const type of SOURCES)
            await t.test(
              `without the read of ${type}: on no page`,
              async () => {
                await role([`${type}_read`]);
                for (const kind of ['get', 'list'] as const)
                  assert.match(
                    String(await valueOf(w.runtime, BUYER, item, kind)),
                    /^SemanticQueryPolicyDeniedError/u,
                    `the value ${kind} is answered`,
                  );
                const seen = await recordOf(w, BUYER, 'item', item);
                assert.ok(
                  !(STANDARD_COST in seen.values),
                  'the standard cost is shown',
                );
                for (const refusal of [
                  await said(review(w, BUYER, TAKE, five)),
                  // A review they were given while they still held the read.
                  await said(press(w, BUYER, TAKE, reviewed)),
                ]) {
                  assert.doesNotMatch(refusal, NO_AMOUNT);
                }
                assert.equal(await centsOf(pool, five), null, 'stock moved');
              },
            );

          await t.test('a right held in another company is none', async () => {
            await role([], [], randomUUID());
            assert.match(
              String(await valueOf(w.runtime, BUYER, item)),
              /^SemanticQueryPolicyDeniedError/u,
            );
            await said(review(w, BUYER, TAKE, five));
          });

          await t.test(
            'with the tick they take, to the cent, and are shown no cost',
            async () => {
              await role(
                SOURCES.map((type) => `${type}_read`),
                TICK,
              );
              const theirs = await review(w, BUYER, TAKE, five);
              assert.doesNotMatch(JSON.stringify(theirs.review), NO_AMOUNT);
              assert.match(theirs.review.summary, /not shown to you/u);
              const done = await press(w, BUYER, TAKE, theirs);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              assert.doesNotMatch(JSON.stringify(done), NO_AMOUNT);
              assert.equal(await centsOf(pool, five), '-5000');
              const type = TAKE.split('.')
                .at(-1)!
                .replace(/_take$/u, '');
              assert.equal(
                (await recordOf(w, BUYER, type, five)).postingFacts,
                undefined,
                'the posted slip tells the cost',
              );
              assert.match(
                JSON.stringify(
                  (await recordOf(w, MANAGER, type, five)).postingFacts,
                ),
                /5000/u,
              );
              assert.match(
                String(await valueOf(w.runtime, BUYER, item)),
                /^SemanticQueryPolicyDeniedError/u,
                'the tick opens the value page',
              );
              await role([]);
              const told = await valueOf(w.runtime, BUYER, item);
              assert.ok(typeof told === 'object');
              assert.equal(told.inventory_value, 'CAD 150.00');
            },
          );

          await t.test(
            'who may not read a slip is told that a cost is withheld, not that there is none',
            async () => {
              const type = TAKE.split('.')
                .at(-1)!
                .replace(/_take$/u, '');
              await role([`${type}_read`]);
              const told = await valueOf(w.runtime, BUYER, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.inventory_value, null);
              assert.equal(told.average_cost, null);
              assert.equal(told.on_hand, '15');
              assert.match(
                String(told.unvalued_quantity),
                /^Unstated: a stored/u,
              );
              await role([]);
            },
          );

          await t.test(
            'one of the 12.00 goes back at its own cost',
            async () => {
              // The goods of the first arrival cost 8.00 each: 150.00 less 8.00.
              const back = await w.sendBack(
                truck,
                [o.lines[0]!],
                ['1'],
                w.now(-60_000),
              );
              await w.confirmSent(back);
              assert.equal(await centsOf(pool, back), '-800');
              const told = await valueOf(w.runtime, MANAGER, item);
              assert.ok(typeof told === 'object');
              assert.equal(
                told.inventory_value,
                'CAD 142.00',
                JSON.stringify(told),
              );
            },
          );

          await t.test(
            'a type taken out later: its cost counts, and is told to who could read it',
            async () => {
              // The return is dated the next whole minute; what follows is later.
              await sleep(61_000 - (Date.now() % 60_000));
              const rolled = await w.service.rollback();
              assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
              const told = await valueOf(w.runtime, MANAGER, item);
              assert.ok(typeof told === 'object', String(told));
              assert.equal(told.on_hand, '14');
              assert.equal(told.inventory_value, 'CAD 142.00');
              const rules = async (who: typeof MANAGER) => {
                const all = await costsToldTo(w, pool, who, item);
                return [all.costs, all.counts];
              };
              assert.deepEqual(await rules(MANAGER), [true, true]);
              // Work goes on: a take is worked out over all of it, 7 of 14.
              const seven = await slip('7');
              for (const type of [DELIVERY, `${DELIVERY}_lines`]) {
                await role([`${type}_read`]);
                const page = await valueOf(w.runtime, BUYER, item);
                assert.ok(typeof page === 'object', String(page));
                assert.equal(
                  page.inventory_value,
                  null,
                  'a part is told as all',
                );
                assert.match(
                  String(page.unvalued_quantity),
                  /^Unstated: a stored/u,
                  'a stored cost is told as none',
                );
                assert.deepEqual(
                  await rules(BUYER),
                  [false, false],
                  'freight or a count tells a cost a missing type is part of',
                );
                const theirs = await review(w, BUYER, TAKE, seven);
                assert.match(
                  theirs.review.summary,
                  /not shown to you/u,
                  'the cost of a type they could not read is told',
                );
                assert.doesNotMatch(JSON.stringify(theirs.review), /71\.00/u);
              }
              // What the arrival itself asked to be read is asked for still.
              await role([`${PURCHASE}_read`]);
              const part = await valueOf(w.runtime, BUYER, item);
              assert.ok(typeof part === 'object', String(part));
              assert.equal(
                part.inventory_value,
                null,
                'an arrival is told to who could not read what it was for',
              );
              await role([]);
              assert.deepEqual(await rules(BUYER), [true, true]);
              const taken = await review(w, MANAGER, TAKE, seven);
              assert.match(JSON.stringify(taken.review.rows), /71\.00/u);
              const done = await press(w, MANAGER, TAKE, taken);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              assert.equal(await centsOf(pool, seven), '-7100');
            },
          );
          await t.test('the type is back: the cost is told again', async () => {
            await w.publish(deliveriesChange(authored));
            const told = await valueOf(w.runtime, MANAGER, item);
            assert.ok(typeof told === 'object', String(told));
            assert.equal(
              told.inventory_value,
              'CAD 71.00',
              'what is left after the type is back',
            );
            assert.equal(told.on_hand, '7');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
