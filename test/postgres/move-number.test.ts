// postgres-suite: postgres-596 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (HIRE S41): a quote has its number, and
 * “Agree” gives the contract number from a series of its own. Going back keeps
 * it, a new agreement gets the next one, and no number is given twice: not to
 * people at the same moment, not after an archive, not when another record's
 * action makes the move. Each company counts for itself. Also in a workshop.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  APPROVAL_NUMBER,
  CONTRACT_NUMBER,
  HIRE,
  JOB,
  QUOTE_NUMBER,
  STEP,
  TYPES,
  VISIT,
} from '../helpers/move-number-fixture.js';
import { N } from '../helpers/proof-names.js';
import {
  said,
  withRepairWorld,
  type CompanyWorld,
} from '../helpers/proof2-repair-world.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('a number that an action gives', { timeout: 900_000 }, (t) =>
  withRepairWorld(
    'move-number',
    [TYPES, STEP, QUOTE_NUMBER, CONTRACT_NUMBER, APPROVAL_NUMBER],
    async (w) => {
      const hire = (on: CompanyWorld = w) => on.create(HIRE, { name: 'Pump' });
      const numbers = async (id: string, on: CompanyWorld = w) => [
        await on.value(HIRE, id, 'quote_number'),
        await on.value(HIRE, id, 'contract_number'),
      ];

      /** Reviewed with its step, then confirmed, as on the page. */
      const finishVisit = (recordId: string) =>
        w.world.runtime.entry.run(manager, async (view) => {
          const { operationGateway, operationMediation } = w.world.runtime;
          const operationId = `${N}operation.${VISIT}_action_finish`;
          const reviewed = await operationGateway.prepareMoveReview(
            view,
            operationMediation.issueInvocation(view, 'UI'),
            operationId,
            recordId,
            w.company,
          );
          return operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: reviewed.input ?? null,
              idempotencyKey: randomUUID(),
              confirmationGrant: reviewed.grant ?? null,
            },
            operationMediation.issueInvocation(view, 'UI'),
          );
        });

      await t.test('Q-1, then C-1, then C-2 for a new agreement', async () => {
        const id = await hire();
        assert.deepEqual(await numbers(id), ['Q-1', null]);
        await w.move(HIRE, id, 'agree');
        assert.deepEqual(await numbers(id), ['Q-1', 'C-1']);
        await w.move(HIRE, id, 'back_to_quote');
        assert.deepEqual(await numbers(id), ['Q-1', 'C-1']);
        await w.move(HIRE, id, 'agree');
        assert.deepEqual(await numbers(id), ['Q-1', 'C-2']);
        // Reopening leads to the same stage and is no new agreement.
        await w.move(HIRE, id, 'close');
        await w.move(HIRE, id, 'reopen');
        assert.deepEqual(await numbers(id), ['Q-1', 'C-2']);
        // Every number it had stays in its history.
        const { rows } = await w.pool.query<{ given: string }>(
          `SELECT DISTINCT c#>>'{newState,value}' AS given
             FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c
            WHERE d.record_id=$1 AND c#>>'{newState,value}' LIKE 'C-%' ORDER BY 1`,
          [id],
        );
        assert.deepEqual(
          rows.map(({ given }) => given),
          ['C-1', 'C-2'],
        );
      });

      await t.test('nobody types it', async () => {
        const id = await hire();
        assert.match(
          await said(w.edit(HIRE, id, { contract_number: 'C-99' })),
          /MODULE_|OPERATION_/u,
        );
        assert.equal((await numbers(id))[1], null);
      });

      await t.test('twelve people at the same moment', async () => {
        const ids = await Promise.all(Array.from({ length: 12 }, () => hire()));
        await Promise.all(ids.map((id) => w.move(HIRE, id, 'agree')));
        const given = await Promise.all(ids.map((id) => numbers(id)));
        for (const at of [0, 1])
          assert.equal(new Set(given.map((pair) => pair[at])).size, 12);
        assert.deepEqual(
          given
            .map(([, c]) => Number(String(c).slice(2)))
            .sort((a, b) => a - b),
          Array.from({ length: 12 }, (_, at) => at + 3),
        );
        // Two presses on one record: one agreement, one number.
        const one = await hire();
        const both = await w.onRecord(HIRE, one);
        const done = await Promise.all(
          [1, 2].map(() => w.tried(`${HIRE}_action_agree`, both)),
        );
        assert.equal(done.filter((said) => said === 'succeeded').length, 1);
        assert.equal((await numbers(one))[1], 'C-15');
      });

      await t.test('an archived record keeps its number', async () => {
        const id = await hire();
        await w.move(HIRE, id, 'agree');
        assert.equal((await numbers(id))[1], 'C-16');
        assert.equal(await w.archive(HIRE, id), 'succeeded');
        const next = await hire();
        await w.move(HIRE, next, 'agree');
        assert.equal((await numbers(next))[1], 'C-17');
      });

      await t.test(
        'a workshop: two actions, and a visit that does one',
        async () => {
          const approval = (id: string) => w.value(JOB, id, 'approval_number');
          const [a, b, c] = await Promise.all(
            ['A', 'B', 'C'].map((name) => w.create(JOB, { name })),
          );
          await w.move(JOB, a!, 'approve');
          await w.move(JOB, b!, 'approve_by_phone');
          const visit = await w.create(VISIT, { name: 'Visit' }, { job: c! });
          await finishVisit(visit);
          assert.equal(await w.state(JOB, c!), 'approved');
          assert.deepEqual(
            [await approval(a!), await approval(b!), await approval(c!)],
            ['A-0101', 'A-0102', 'A-0103'],
          );
        },
      );

      await t.test('another company counts for itself', async () => {
        const other = w.over(await w.secondCompany('Southfield', 'SF'));
        const id = await hire(other);
        await other.move(HIRE, id, 'agree');
        assert.deepEqual(await numbers(id, other), ['Q-1', 'C-1']);
      });
    },
  ),
);
