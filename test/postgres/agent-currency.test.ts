// postgres-suite: postgres-214 (estimate 60 s)
/**
 * BATCH-290, a cure of BUILT-IN-OUT-1: which currencies there are the platform
 * says, not the form of a built-in order. With those gone the assistant refused
 * every currency. The type is made up, and no form offers one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import {
  festivalRelease,
  withFestival,
} from '../helpers/given-record-world.js';
import { type } from '../helpers/given-record-types.js';

test('the assistant takes a currency that the person named, and no other', async () => {
  const release = festivalRelease([
    type('Kite prize', [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ]),
  ]);
  await withFestival(async (w) => {
    const cards: PlanForApproval[] = [];
    const session = new OperationsAgentSession({
      runtime: w.f.app.runtime,
      personHeaders: { cookie: 'northstar-demo-actor=manager' },
      companyId: w.f.scope,
      approve: (card) => {
        cards.push(card);
        return Promise.resolve(true);
      },
      immediateEdits: [],
    });
    const plan = async (asked: string, currency: string) => {
      session.noteRequest(asked);
      const { content } = await session.call('erp_plan', {
        intents: [
          {
            operationId: 'custom_kite_prize_create',
            values: { name: 'Longest flight', currency },
          },
        ],
      } as never);
      return content as unknown as {
        readonly approval?: string;
        readonly reason?: string;
      };
    };
    assert.match(
      (await plan('Add a prize in QQQ.', 'QQQ')).reason ?? '',
      /"QQQ" is not a currency code such as CAD/u,
    );
    assert.match(
      (await plan('Add a prize.', 'USD')).reason ?? '',
      /currency USD is not .* one the person named in this request/u,
    );
    assert.equal(cards.length, 0, 'a person was asked for a refused plan');
    const taken = await plan('Add a prize in USD.', 'USD');
    assert.equal(
      taken.approval,
      'approved by the person',
      JSON.stringify(taken),
    );
    assert.equal(cards.length, 1);
  }, release);
});
