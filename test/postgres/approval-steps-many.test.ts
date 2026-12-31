// postgres-suite: postgres-765 (estimate 200 s)
/**
 * APPROVAL-STEPS-1, how long it takes: the list of what waits for a person with
 * 10,000 waiting requests that have steps, 100,000 old ones beside them, and one
 * whole approval and press on the same data.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { APPROVAL_SOURCES } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { KILN } from '../helpers/approval-steps-design.js';
import { withKilns } from '../helpers/approval-steps-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_approvals_list`;

test(
  'the list of what waits, with 10,000 waiting requests that have steps',
  { timeout: 900_000 },
  async (t) => {
    await withKilns('approval-steps-many', async (w) => {
      const { sam, ben, owner } = w.people;
      const ready = (await w.service.targets()).lists.find(
        ({ surfaceId }) => surfaceId === APPROVAL_SOURCES.waiting,
      )?.ofSource?.ready?.[0]?.patches;
      assert.ok(ready, 'Customize offers no list of approvals');
      await w.publish([...ready]);
      const abroad = await w.grower('abroad');
      const order = await w.order(abroad, ['20000']);
      await w.decide(sam, await w.ask(order));
      assert.equal((await w.waiting(order))[0]?.role, 'books');

      const table = `north_star_module.${physicalNameFor('table', KILN)}`;
      const client = await w.pool.connect();
      try {
        // Rows as the engine wrote them, for other records.
        await client.query("SET session_replication_role = 'replica'");
        await client.query(
          `CREATE TEMP TABLE many AS SELECT gen_random_uuid() AS id FROM generate_series(1, 10000)`,
        );
        const { rows: columns } = await client.query<{ name: string }>(
          `SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '' AND attname <> 'record_id'`,
          [table],
        );
        const others = columns.map(({ name }) => name).join(', ');
        await client.query(
          `INSERT INTO ${table} (record_id, ${others})
           SELECT m.id, ${others} FROM ${table} r, many m WHERE r.record_id = $1`,
          [order],
        );
        await client.query(
          `INSERT INTO platform.record_move_approvals
           SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(), 'record_id', m.id))).*
             FROM platform.record_move_approvals a, many m WHERE a.record_id = $1`,
          [order],
        );
        await client.query(
          `INSERT INTO platform.record_move_approvals
           SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(), 'record_id', m.id,
                    'status', 'CONSUMED', 'consumed_at', a.decided_at, 'consumed_xact', '3',
                    'requested_at', a.requested_at - interval '2 years', 'decided_at', a.decided_at - interval '2 years'))).*
             FROM platform.record_move_approvals a, many m, generate_series(1, 10)
            WHERE a.record_id = $1 AND a.status = 'APPROVED'`,
          [order],
        );
        await client.query('SET session_replication_role = DEFAULT');
        await client.query('ANALYZE platform.record_move_approvals');
        await client.query(`ANALYZE ${table}`);
      } finally {
        client.release();
      }
      const timed = async <T>(what: string, run: () => Promise<T>) => {
        const began = performance.now();
        const answer = await run();
        const took = Math.round(performance.now() - began);
        t.diagnostic(`${what}: ${String(took)} ms`);
        return { answer, took };
      };
      const listOf = (who: typeof ben, label: string) =>
        who((view) =>
          readSourceView(
            w.app.runtime.queryGateway,
            view,
            LIST,
            label,
            COMPANY,
          ),
        );
      const mine = await timed('a page of what is mine to decide', () =>
        listOf(ben, 'Mine to decide'),
      );
      assert.equal(mine.answer.total, 10_001);
      const others = await timed('the same for somebody who gave a step', () =>
        listOf(sam, 'Mine to decide'),
      );
      assert.equal(others.answer.total, 0);
      const seat = await timed('the same for the owner', () =>
        listOf(owner, 'Mine to decide'),
      );
      const one = await w.order(abroad, ['20000']);
      const whole = await timed(
        'one approval of three steps and its press',
        async () => {
          await w.decide(sam, await w.ask(one));
          await w.decide(ben, (await w.waiting(one))[0]!.id);
          await w.decide(owner, (await w.waiting(one))[0]!.id);
          return w.press(one);
        },
      );
      assert.equal(whole.answer, 'succeeded');
      // Each of the 10,000 now asks which of the two steps this person gives.
      await w.alsoHolds('sam', 'books');
      const both = await timed('the same for a person with two roles', () =>
        listOf(sam, 'Mine to decide'),
      );
      for (const { took } of [mine, others, seat, both])
        assert.ok(took < 5_000, `a page took ${String(took)} ms`);
      assert.ok(whole.took < 15_000);
    });
  },
);
