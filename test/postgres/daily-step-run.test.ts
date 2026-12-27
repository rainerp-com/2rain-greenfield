// postgres-suite: postgres-285 (estimate 107 s)
/**
 * DAILY-STEP end to end on the seeded release: the run lists due records through
 * the application's own query gateway and changes each one through its operation
 * gateway, as the schedule's robot. The due reader and the step are this test's;
 * no real kind of work exists.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { f, ids, NAMES, op, q } from '../agent/arrange.js';
import { nameOf, NOTE, withDailyRunWorld } from '../helpers/daily-step-run.js';

test('the daily run works through the application’s own gateways, in its company, once per record', async (t) => {
  await withDailyRunWorld('daily-step-run', 4, async (w) => {
    const {
      world,
      admin,
      ann,
      cora,
      orders,
      probed,
      act,
      drain,
      start,
      list,
      rows,
      written,
      getItem,
    } = w;
    const scheduleId = await start(ann);
    await t.test(
      'it lists its company’s records and changes each once, a lost answer included',
      async () => {
        await list(scheduleId, '2027-05-03');
        const listed = await rows(scheduleId);
        assert.deepEqual(
          listed.map(({ record }) => record).filter((r) => orders.includes(r)),
          orders,
        );
        assert.equal(
          probed.otherCompany,
          'SemanticQueryPolicyDeniedError',
          'another company’s records are not read, so never listed',
        );
        let lost = false;
        await assert.rejects(
          drain(async (view, request) => {
            const done = await act(view, request);
            if (lost) return done;
            lost = true;
            throw Object.assign(new Error('read ECONNRESET'), {
              code: 'ECONNRESET',
            });
          }),
          AggregateError,
        );
        assert.equal(await written(), listed.length);
        await admin.query(
          "UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'",
        );
        assert.equal((await drain()).done, 1);
        assert.equal(await written(), listed.length, 'the receipt was found');
        assert.ok(
          (await rows(scheduleId)).every(({ state }) => state === 'done'),
        );
        for (const recordId of orders) {
          const order = await world.read('purchase_order', recordId);
          assert.equal(order.values[f('purchase_order_notes')], NOTE);
          assert.equal(order.revision, 2);
        }
      },
    );

    await t.test('the next day finds nothing', async () => {
      const before = (await rows(scheduleId)).length;
      await list(scheduleId, '2027-05-04');
      assert.equal((await rows(scheduleId)).length, before);
    });

    await t.test(
      'a record of no company is read as its holder may, and never written',
      async () => {
        const seen: Record<string, string> = {};
        for (const [who, owner] of [
          ['ann', ann],
          ['cora', cora],
        ] as const) {
          await world.invoke('purchase_order_update', {
            recordId: orders[0]!,
            expectedRevision: (await world.read('purchase_order', orders[0]!))
              .revision,
            patch: { [f('purchase_order_notes')]: `for ${who}` },
          });
          const schedule = await start(owner);
          await list(schedule, '2027-05-03');
          assert.equal((await rows(schedule)).length, 1);
          await drain(async (view) => {
            let cost = 'nothing';
            seen[`${who} reads`] = await nameOf(
              getItem(view).then((result) => {
                cost = result.records[0]!.withheldFieldIds?.includes(
                  f('item_standard_cost_cad'),
                )
                  ? 'the item without its cost'
                  : 'the item with its cost';
              }),
            );
            seen[`${who} is shown`] = cost;
            seen[`${who} lists companies`] = await nameOf(
              world.runtime.queryGateway.invoke(view as never, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: q('legal_entity_list'),
                arguments: { includeArchived: false },
              }),
            );
            seen[`${who} writes`] = await nameOf(
              act(view, {
                operationId: op('item_update'),
                input: {
                  recordId: ids().notebook,
                  expectedRevision: 1,
                  patch: { [f('item_name')]: 'Changed' },
                },
                idempotencyKey: randomUUID(),
              }),
            );
            return { succeeded: true, result: {} };
          });
        }
        assert.deepEqual(seen, {
          'ann reads': 'SemanticQueryPolicyDeniedError',
          'ann is shown': 'nothing',
          'ann lists companies': 'SemanticQueryPolicyDeniedError',
          'ann writes': 'SemanticOperationPolicyDeniedError',
          'cora reads': 'ok',
          // The run was not given the reads of what items cost (COST-HIDDEN-1).
          'cora is shown': 'the item without its cost',
          'cora lists companies': 'SemanticQueryPolicyDeniedError',
          'cora writes': 'SemanticOperationPolicyDeniedError',
        });
        const item = await admin.query<{ n: string }>(
          "SELECT count(*) AS n FROM platform.trust_action_invocations WHERE action_id=$1 AND outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION'",
          [op('item_update')],
        );
        assert.equal(item.rows[0]!.n, '0', NAMES.notebook);
      },
    );
  });
});
