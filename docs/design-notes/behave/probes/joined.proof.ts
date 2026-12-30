/** Correct stock, inside a design with a role, a stage and a workflow: the joined check, then the same press on PostgreSQL. */
import test from 'node:test';
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { CORRECT_STOCK } from '../../../../packages/postgres-provider/src/stock-correct-behavior.js';
import type { Row } from '../../../../test/helpers/company-rule-fixture.js';
import { designOf, entity, field, id, operation, relation, role, stages, type } from '../../../../test/helpers/config-made-up.js';
import { withOrderEntryFixture } from '../../../../test/helpers/order-entry-fixture.js';
import { stockBehaviorWorld } from '../../../../test/helpers/stock-behavior-world.js';
import type { JoinedAct } from './joined.js';
import './joined.js';

const base = { way: 'add', followed: 'none', places: 'several', reason: 'code', day: 'now', below: 'refused' };
const to = (label: string, target: string, required: boolean) => ({ kind: 'addLink', entity: entity('storm_check'), label, target: id(`entity.${target}`), ...(required ? { required: true } : {}) });
const design = (reasonMust: boolean, joined: Partial<JoinedAct>, rights: string[]): Row => ({ ...designOf([
  type('Storm check', [{ label: 'Count', type: 'number', required: true }, { label: 'Reason', type: 'text', ...(reasonMust ? { required: true } : {}) }, { label: 'Batch', type: 'text' }]),
  to('Item', 'item', true), to('Place', 'location', true), stages('storm_check', ['Open', 'Put right', 'Put it right']),
  role('storekeeper', 'Storekeeper', ['storm_check_create', 'storm_check_read', 'storm_check_update', ...rights])]),
  joinedActs: [{ actId: operation('storm_check_action_put_it_right'), inside: CORRECT_STOCK, answers: { 'the shop': base }, binds: { item: relation('storm_check_item'), quantity: field('storm_check_count'), place: relation('storm_check_place'), reasonCode: field('storm_check_reason') }, ...joined }] });
const say = (name: string, d: Row, people?: Parameters<typeof checkConfig>[1]) => {
  const r = checkConfig(d, people); const own = r.findings.filter((f) => f.entityId === entity('storm_check') && f.answer !== undefined);
  console.log(`JOINED ${name}: ${r.types.get(entity('storm_check'))}${own.map((f) => `\n     ${f.answer} ${f.question}: ${f.story.slice(0, 250)}`).join('')}${r.types.get(entity('storm_check')) === 'holds' ? `; pressed by ${r.can.find((c) => c.act.actId === operation('storm_check_action_put_it_right'))?.by.join(', ')}` : ''}`);
};
test('one act through the joined form', { timeout: 300_000 }, async () => {
  const press = ['storm_check_action_put_it_right'];
  const kim = { people: [{ name: 'Kim', roleKeys: ['storekeeper'] }] };
  say('all given and marked', design(true, {}, press));
  say('the reason has a box that does not say so', design(false, {}, press));
  say('this company wants no reason', design(false, { answers: { 'the shop': { ...base, reason: 'nothing' } } }, press));
  say('followed by batch, nothing bound to the batch', design(true, { answers: { 'the shop': { ...base, followed: 'batch' } } }, press));
  say('two companies, one follows by batch, one does not; one box', design(true, { answers: { 'the shop': base, 'the harbour': { ...base, followed: 'batch' } }, binds: { item: relation('storm_check_item'), quantity: field('storm_check_count'), place: relation('storm_check_place'), reasonCode: field('storm_check_reason'), number: field('storm_check_batch') } }, press));
  say('only Kim, who may not press it', design(true, {}, []), kim);
  say('Kim may press it, and may not post stock (nothing says that this right is needed)', design(true, {}, press), { people: [...kim.people, { name: 'the owner', owner: true, roleKeys: [] }] });
  const flow = design(true, {}, press); flow.workflows = [{ schemaVersion: 'v6', workflowId: 'put-right', trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: entity('storm_check') }, bodyDigest: '0'.repeat(64), grants: { operations: [operation('storm_check_action_put_it_right')], queries: [] } }];
  say('a workflow does it by itself', flow);
  await withOrderEntryFixture(async (fixture) => {
    const w = await stockBehaviorWorld(fixture);
    try {
      const item = await w.newItem('none');
      const given = { item, quantity: '2', place: fixture.location, reasonCode: 'FOUND' };
      const said = (g: Record<string, unknown>) => w.blocks('add', g, { reason: 'code', day: 'now' }).then(() => 'posted', (e: unknown) => w.called(e));
      console.log(`PRESSED all given, the answer “a reason”, the setting of the company still “a reason and what happened”: ${await said(given)}`);
      await w.settings({ reason: 'codeOnly' });
      console.log(`PRESSED all given: ${await said(given)}`);
      for (const key of ['item', 'quantity', 'place', 'reasonCode']) console.log(`PRESSED without ${key}: ${await said(Object.fromEntries(Object.entries(given).filter(([k]) => k !== key)))}`);
      console.log(`PRESSED with a batch that nobody follows: ${await said({ ...given, number: 'L-1' })}`);
    } finally { await w.close(); }
  });
});
