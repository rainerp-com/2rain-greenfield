/** READ-CHANGE-ACT on PostgreSQL: the assistant puts a link in an action it plans,
 * and a yes that is asked for without what the action has to have. */
import test from 'node:test';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { id, type Json, link, type } from '../../test/helpers/record-follows-fixture.js';
import { oneCompany, ZORBLE } from '../../test/helpers/taken-back-world.js';
const KEEPER = id('relation', 'zorble_keeper');
test('assistant', { timeout: 900_000 }, () => oneCompany('read-act-agent', async (a) => {
  await a.makeZorbles();
  await a.ship({ kind: 'changeSet', patches: [type('Quib', []), link('zorble', 'Keeper', 'quib'), { kind: 'addField', entity: ZORBLE, field: { label: 'Note', type: 'text' } }] } as Json, 'types');
  await a.ship({ kind: 'declareLinkLater', entity: ZORBLE, links: [KEEPER], change: 'yes' }, 'later');
  await a.ship({ kind: 'extendLifecycle', entity: ZORBLE, states: [], transitions: [], asking: [{ action: 'Close', asks: [KEEPER, id('field', 'zorble_note')], mustFill: [KEEPER] }] }, 'asks');
  const ada = await a.add({ name: 'Ada' }, 'quib');
  const cards: unknown[] = [];
  const session = new OperationsAgentSession({ runtime: a.world.runtime as never, personHeaders: { cookie: 'northstar-demo-actor=manager' }, companyId: COMPANY, approve: (card) => { cards.push(card); return Promise.resolve(true); }, immediateEdits: [] });
  for (const key of ['keeper', 'custom_zorble_keeper', KEEPER]) {
    const target = await a.add({ name: `For ${key.slice(-8)}` });
    await session.call('erp_query', { queryId: 'custom_zorble_list', arguments: {} } as never);
    const { content } = await session.call('erp_plan', { intents: [{ operationId: 'custom_zorble_action_close', target, arguments: { [key]: ada } }] } as never);
    const { planId } = content as { planId?: string };
    console.log(`# plan with ${key}:`, JSON.stringify(content).slice(0, 700));
    if (planId) { const done = await session.call('erp_execute', { planId, executionIdempotencyKey: crypto.randomUUID() } as never); console.log('# done:', JSON.stringify(done.content).slice(0, 400)); console.log('# the card:', JSON.stringify(cards.at(-1)).slice(0, 900)); }
  }
}));
