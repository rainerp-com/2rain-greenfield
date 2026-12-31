// postgres-suite: postgres-233 (estimate 112 s)
/**
 * OUTSIDE-1-A7 on PostgreSQL: a company's own workflow proposes the action that
 * waits for an amount, and a person says yes. Nothing goes through unpaid by
 * that way either. A made-up company; no code names its types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { HELD, JOB } from '../helpers/money-asks-design.js';
import { office } from '../helpers/money-asks-world.js';
import {
  AMOUNT_BASE,
  amountRule,
  ASKED,
} from '../helpers/paid-amount-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { entity, N } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { read, trade, yes } from '../helpers/workflow-flow-levy.js';

const SETTLE = `${N}operation.${JOB}_action_settle`;
const THREE_DAYS = 3 * 86_400_000;
const SAYS = 'It was just made.';

/** Every new job is proposed to be settled at once. */
const settleNew = () => {
  const recordId = randomUUID();
  return {
    workflowId: 'settle-new-jobs',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity(JOB),
    },
    grants: { operations: [], queries: [], proposes: [SETTLE] },
    body: `const ticket = sdk.propose(${JSON.stringify(SETTLE)}, { recordId: event.recordId }, ${JSON.stringify(SAYS)});
      const met = sdk.waitFor([{ milliseconds: ${String(THREE_DAYS)} }, { ticket }]);
      if (met.branch === 0) sdk.withdraw(ticket);`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity(JOB),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'propose',
              act: SETTLE,
              input: { recordId },
              says: SAYS,
            },
            result: 0,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ milliseconds: THREE_DAYS }, { ticket: 0 }],
            },
            result: {
              branch: 1,
              tickets: [{ ticket: 0, answer: 'declined', recordId: null }],
            },
          },
        ],
      },
    ],
  };
};

test('a workflow lets nothing go unpaid', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'paid-amount-workflow',
    async ({ connection, pool }) => {
      const design = initialOf(
        composeSteps([
          ...AMOUNT_BASE,
          amountRule(JOB, 'Settle', { paidField: ASKED, held: [HELD] }),
        ]),
      );
      const desk = await flowDesk(
        connection,
        pool,
        'paidflow',
        ['jobs'],
        [],
        (() => design) as never,
      );
      try {
        await desk.automate(settleNew());
        const customer = randomUUID();
        await desk.world.invoke('party_create', {
          recordId: customer,
          relations: {},
          values: {
            [`${N}field.party_number`]: 'C-2',
            [`${N}field.party_name`]: 'Customer B',
          },
        } as never);
        const { recordId } = await desk.world.create(
          JOB,
          { name: 'Gate', currency: 'CAD', asked: '500' },
          { customer },
        );
        await desk.work();
        const stage = async () =>
          JSON.stringify((await desk.world.read(JOB, recordId)).values);
        const [proposal] = await trade(desk).open(recordId);
        assert.ok(proposal, 'the workflow proposed nothing');

        await t.test(
          'its proposal is refused while it is not paid',
          async () => {
            const review = await read(desk, proposal.proposalId);
            assert.equal(review?.status, 'refused', JSON.stringify(review));
            const { error } = review as unknown as {
              error: Error & { sentence?: string };
            };
            assert.match(
              `${error.sentence ?? ''} ${error.message}`,
              /Gate is not paid yet: CAD 500\.00 is missing/u,
            );
            assert.doesNotMatch(await stage(), /state\.custom_jobs_settled/u);
          },
        );

        await t.test('what asks for nothing goes by the same yes', async () => {
          await desk.world.invoke(`${JOB}_update`, {
            recordId,
            expectedRevision: 1,
            patch: { [ASKED]: '0' },
          } as never);
          await yes(desk, proposal.proposalId);
          assert.match(await stage(), /state\.custom_jobs_settled/u);
        });

        await t.test('and one goes by it once it is paid', async () => {
          const w = await office(
            { runtime: desk.runtime } as never,
            pool,
            String(connection.database),
          );
          const { id } = await w.priced(JOB, 'Fence', []);
          await w.edit(JOB, id, { asked: '500' });
          await desk.work();
          const [its] = await trade(desk).open(id);
          assert.ok(its, 'the workflow proposed nothing');
          await w.hold(await w.receive('499.99'), id, '499.99');
          const early = await read(desk, its.proposalId);
          assert.equal(early?.status, 'refused', 'a cent was not asked for');
          await w.hold(await w.receive('0.01'), id, '0.01');
          await yes(desk, its.proposalId);
          assert.match(
            JSON.stringify((await w.read(JOB, id)).values),
            /state\.custom_jobs_settled/u,
          );
        });
      } finally {
        await desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
