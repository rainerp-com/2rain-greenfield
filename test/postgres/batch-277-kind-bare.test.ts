// postgres-suite: postgres-711 (estimate 150 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2 where nothing is stock and the
 * machine has no stage that keeps it from being booked. One of three is lost:
 * two are free, a good one can be chosen, the lost one never; taken back, all
 * three are free. Machines are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { LOST_WITHOUT_STOCK } from '../helpers/batch-277-kind-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { lostOfSeveral } from '../helpers/lost-of-several.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { at, N, withProofWorld } from '../helpers/proof-world.js';
import { PUMP, RULE, UNIT } from '../helpers/several-units-steps.js';

test(
  'BATCH-277: a lost one is not counted where nothing is stock',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('batch-277-kind-bare', LOST_WITHOUT_STOCK, async (w) => {
      const start = wall(-3);
      const later = [wall(30), wall(32)] as const;
      await w.clock(start);
      const y = await kindYard(w);
      const pumps = y.pumps as [string, string, string];
      const l = await lostOfSeveral(w, '-B');
      const draft = await (
        await y.order(await w.party('Ash'))
      ).unit(start, wall(3));
      await w.publish(UNIT, draft.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      // The last of them by its record ID, which a count by number would keep.
      const [good, , lost] = pumps.toSorted() as [string, string, string];
      await w.edit(PUMP, lost, { replacement_price: '9400' });
      await w.clock(start);
      const alder = await y.lineOf('Alder', start, wall(3));
      await alder.order.move('agree');
      await alder.unit.hold(lost);
      await alder.unit.confirm();
      await w.clock(Date.now());
      await alder.unit.out(new Date(at(start)).toISOString());
      const free = () => y.free(...later);
      /** How many of one machine, as the page that offers them reads it. */
      const offered = async (pump: string) => {
        const { records } = await w.world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            w.world.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${N}query.${PUMP}_availability`,
              arguments: {
                [`${N}parameter.${PUMP}_get_legal_entity_scope`]: COMPANY,
                recordId: pump,
                availability: {
                  from: new Date(at(later[0])).toISOString(),
                  until: new Date(at(later[1])).toISOString(),
                },
              },
            } as never),
        );
        const answer = Object.values(records[0]!.values).find(
          (one) =>
            typeof one === 'object' && one !== null && 'resources' in one,
        ) as unknown as { resources: { available: string }[] };
        return Number(answer.resources[0]!.available);
      };
      assert.equal(await offered(lost), 1);
      assert.equal(await free(), 3);
      const birk = await y.lineOf('Birk', ...later);

      await t.test('lost: two are free, a good one is given', async () => {
        await l.report(alder.unit.line, wall(-1).slice(0, 10));
        assert.equal(await free(), 2);
        assert.deepEqual([await offered(good), await offered(lost)], [1, 0]);
        assert.match(
          await birk.asks.hold('3', ...later),
          /booking\.classCapacityTaken/u,
        );
        assert.equal(await birk.asks.hold('2', ...later), 'succeeded');
        assert.equal(await birk.asks.confirm(), 'succeeded');
        assert.equal(await y.short(y.kind), null);
        assert.match(
          await birk.asks.choose(lost),
          /booking\.resourceBlocked/u,
          'the lost one is never given',
        );
        assert.equal(await birk.asks.choose(good), 'succeeded');
        assert.equal(await free(), 0);
      });
      await t.test('taken back: one more is free', async () => {
        await l.undo(alder.unit.line);
        await w.clock(Date.now());
        assert.equal(await free(), 1);
      });
    }),
);
