// postgres-suite: postgres-931 (estimate 150 s)
/**
 * ASKED-SHORT-1, some of a kind: a line of an order asks for five small machines
 * and three are free. Two are short, for the customer of the order the line is
 * on. More of what is booked, and other hours for it, are asks as well.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import {
  ASKED_SHORT as A,
  ASKED_SHORT_SOURCE,
} from '../../packages/canonical-model/src/asked-short-source.js';
import { askedShortKeeper } from '../../packages/postgres-provider/src/asked-short.js';
import { COMPANY } from '../agent/agent-world.js';
import { ASKED_LIST, keepAsks } from '../helpers/asked-short-world.js';
import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import { FROM, kindYard, TO } from '../helpers/kind-count-world.js';
import { entity, relation, withProofWorld } from '../helpers/proof-world.js';
import { ORDER, UNIT } from '../helpers/several-units.js';
import { readyList, readSourceView } from '../helpers/source-lists.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const SHORT = /booking\.classCapacityTaken/u;

test('some of a kind, and not enough', { timeout: 900_000 }, (t) =>
  withProofWorld(
    'asked-short-kinds',
    [
      ...KIND_STEPS('stop'),
      {
        name: 'What is not to be had is kept',
        draft: () =>
          keepAsks(entity(UNIT), { forWhom: relation(`${ORDER}_customer`) }),
      },
      { name: 'The list of it', draft: readyList(ASKED_SHORT_SOURCE) as never },
    ],
    async (w) => {
      await w.clock('2027-06-01T09:00');
      const y = await kindYard(w);
      const read = async () => {
        await w.app.runtime.askedShort.settled();
        const { rows } = await w.app.runtime.entry.run(manager, (view) =>
          readSourceView(
            w.app.runtime.queryGateway,
            view,
            ASKED_LIST,
            'All',
            COMPANY,
          ),
        );
        return rows.map(({ text }) =>
          [A.what, A.asked, A.short, A.forWhom].map((id) => text[id] ?? null),
        );
      };
      const alder = await y.lineOf('Alder');
      const birk = await y.lineOf('Birk');

      await t.test('five asked for, three free: two short', async () => {
        assert.match(await alder.asks.hold('5'), SHORT);
        assert.deepEqual(await read(), [
          ['Small', '5 each', '2 each', 'Alder'],
        ]);
      });
      await t.test(
        'six by the same customer: one row, three short',
        async () => {
          assert.match(await alder.asks.hold('6'), SHORT);
          assert.match(await alder.asks.hold('4'), SHORT);
          assert.deepEqual(
            await read(),
            [['Small', '6 each', '3 each', 'Alder']],
            'the most that was asked for is not what is told',
          );
        },
      );
      await t.test(
        'more of what is booked: the kind and the number',
        async () => {
          assert.equal(await birk.asks.hold('2'), 'succeeded');
          assert.equal(await birk.asks.confirm(), 'succeeded');
          assert.match(await birk.asks.count('9'), SHORT);
          const [row] = await read();
          // How many were free beside its own is not counted, and not guessed.
          assert.deepEqual(row, ['Small', '9 each', null, 'Birk']);
        },
      );
      await t.test(
        'a count that never answers holds nobody up: kept without it',
        async () => {
          // The login of the pages, as the keeper has it.
          const own = new pg.Pool({
            ...w.pool.options,
            user: 'north_star_runtime',
          });
          const slow = askedShortKeeper(own, () => ({
            invoke: () => new Promise<never>(() => undefined),
          }));
          const [last] = (
            await w.pool.query<{
              asking_id: string;
              thing_id: string;
              thing_type: string;
            }>(
              'SELECT asking_id, thing_id, thing_type FROM platform.asked_short LIMIT 1',
            )
          ).rows;
          const began = performance.now();
          await w.app.runtime.entry.run(manager, (view) => {
            slow.keep(view, [
              {
                asking: { entityId: entity(UNIT), recordId: last!.asking_id },
                thing: { entityId: last!.thing_type, recordId: last!.thing_id },
                hours: { from: '2027-09-01T09:00', until: '2027-09-02T09:00' },
                asked: '7',
              },
            ]);
            return Promise.resolve();
          });
          assert.equal(await slow.settled(20), false, 'whoever closes waits');
          assert.equal(await slow.settled(), true);
          assert.ok(performance.now() - began < 5_000);
          const { rows } = await w.pool.query(
            'SELECT short, worth FROM platform.asked_short WHERE asked = 7',
          );
          assert.deepEqual(rows, [{ short: null, worth: null }]);
          await w.pool.query(
            "UPDATE platform.asked_short SET asked_at = asked_at - interval '500 days' WHERE asked = 7",
          );
          await own.end();
        },
      );
      await t.test('one by its name is one', async () => {
        const [p1, p2] = y.pumps as [string, string];
        await birk.unit.hold(p1).catch(() => undefined);
        await alder.unit.hold(p2).catch(() => undefined);
        const cedar = await y.lineOf('Cedar', FROM, TO);
        await assert.rejects(cedar.unit.hold(p2));
        assert.deepEqual((await read())[0], [
          'P-2',
          '1 each',
          '1 each',
          'Cedar',
        ]);
      });
    },
  ),
);
