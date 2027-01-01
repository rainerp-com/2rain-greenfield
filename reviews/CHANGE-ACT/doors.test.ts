/** READ-CHANGE-ACT on PostgreSQL, part 3: an empty value by the plain door, what
 * stood there, two at once, the assistant's channel, a follower that is called off. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../../test/agent/agent-world.js';
import { act, button, id, type Json, life, link, planned, type } from '../../test/helpers/record-follows-fixture.js';
import { oneCompany, ZORBLE } from '../../test/helpers/taken-back-world.js';

const f = (n: string) => id('field', `zorble_${n}`);
const KEEPER = id('relation', 'zorble_keeper'), BIN = id('relation', 'snood_bin');
const asking = (entity: string, action: string, asks: string[], mustFill?: string[]): Json => ({ kind: 'extendLifecycle', entity, states: [], transitions: [], asking: [{ action, asks, ...(mustFill && { mustFill }) }] });
test('doors', { timeout: 1_200_000 }, () => oneCompany('read-act-doors', async (a) => {
  await a.makeZorbles();
  await a.ship({ kind: 'changeSet', patches: [
    type('Quib', []), link('zorble', 'Keeper', 'quib'),
    ...[['Word', 'text'], ['Day', 'date'], ['Safe', 'yesNo'], ['Count', 'number'], ['Hue', 'choice']].map(([label, t]) => ({ kind: 'addField', entity: ZORBLE, field: { label, type: t, ...(t === 'choice' && { options: ['Red', 'Blue'] }) } })),
    type('Snood', []), link('snood', 'Zorble', 'zorble'), link('snood', 'Bin', 'quib'), planned('snood'),
  ] } as Json, 'types');
  await a.ship({ kind: 'changeSet', patches: [{ kind: 'declareLinkLater', entity: ZORBLE, links: [KEEPER], change: 'yes' }, { kind: 'declareLinkLater', entity: id('entity', 'snood'), links: [BIN], change: 'yes' }] } as Json, 'later');
  const said = (e: unknown) => { const o: string[] = []; for (let x = e as { code?: unknown; message?: string; sentence?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) o.push(`${String(x.code ?? '')} ${String(x.sentence ?? x.message)}`); return o.join(' < ').slice(0, 330); };
  const press = async (r: string, args: unknown, more: Json = {}) => a.world.invoke('custom_zorble_action_close', { recordId: r, expectedRevision: (await a.read(r)).revision, ...(args !== undefined && { arguments: args }) } as never, more as never).then((d) => String(d.outcome), said);
  for (const [name, values] of Object.entries({
    word: ['', '   ', '\u200b', '\u00a0\u2060', null, 'x'], day: [null, '', '2027-01-05'], safe: [null, false], count: [null, '', '0'], hue: [null, '', 'nonsense', id('option', 'zorble_hue_red')] })) {
    await a.ship(asking(ZORBLE, 'Close', [f(name)], [f(name)]), name);
    for (const value of values as unknown[]) {
      const r = await a.add({ name: 'Z' });
      console.log(`# ${name} ${JSON.stringify(value)}:`, await press(r, { [f(name)]: value }), (await a.read(r)).revision);
    }
  }
  // What stood there: a must that is there, emptied with the press.
  await a.ship(asking(ZORBLE, 'Close', [f('word')], [f('word')]), 'word again');
  const had = await a.add({ name: 'Had', word: 'kept' });
  console.log('# emptied with the press:', await press(had, { [f('word')]: null }), JSON.stringify((await a.read(had)).values[f('word')]));
  // A link: two at once, and the assistant's channel.
  await a.ship(asking(ZORBLE, 'Close', [KEEPER], [KEEPER]), 'link');
  const [ada, bo] = [await a.add({ name: 'Ada' }, 'quib'), await a.add({ name: 'Bo' }, 'quib')];
  const r = await a.add({ name: 'Both' });
  console.log('# two at once:', await Promise.all([press(r, { [KEEPER]: ada }), press(r, { [KEEPER]: bo })]), (await a.read(r)).revision);
  const g = await a.add({ name: 'Agent' });
  console.log('# channel of the assistant, link:', await press(g, { [KEEPER]: ada }, { channel: 'AGENT' }));
  const gone = await a.add({ name: 'Gone' }, 'quib');
  const arch = await a.world.invoke('custom_quib_archive', { recordId: gone, expectedRevision: 1 } as never).then((d) => d.outcome, said);
  console.log('# a link to one in the archive', arch, await press(await a.add({ name: 'X' }), { [KEEPER]: gone }));
  // A record that follows is called off by an action that has to have a link.
  await a.ship(asking(ZORBLE, 'Close', []), 'nothing');
  await a.ship({ kind: 'extendLifecycle', entity: ZORBLE, states: [], transitions: [{ label: 'Open again', from: 'Closed', to: 'Open' }] }, 'back');
  await a.ship(button('Plan snood', 'zorble', 'snood'), 'button');
  await a.ship({ kind: 'declareFollower', entity: ZORBLE, madeBy: id('operation', 'zorble_snood_generate'), stages: [id('state', 'zorble_closed')], callOff: [act('snood', 'call_off')] }, 'follower');
  const draft = await a.draft(asking(id('entity', 'snood'), 'Call off', [BIN], [BIN]));
  console.log('# the follower’s “Call off” has to have a link:', draft);
  if (/^[0-9a-f-]{36}$/u.test(draft)) {
    const s = await a.add({ name: 'Source' });
    const follow = async (action: string) => a.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
      const g = a.world.runtime.operationGateway, m = a.world.runtime.operationMediation;
      const input = { recordId: s, expectedRevision: (await a.read(s)).revision } as never, operationId = act('zorble', action);
      const env = () => ({ schemaVersion: 'northstar.semantic-operation-request/v1', operationId, input, idempotencyKey: randomUUID(), confirmationGrant: m.issueOrdinaryGrant(view, operationId, input) }) as never;
      const seen = await g.previewFollows(view, env(), m.issueInvocation(view, 'UI', COMPANY));
      await g.invoke(view, env(), m.issueInvocation(view, 'UI', COMPANY, undefined, seen?.digest));
      return JSON.stringify(seen?.sentences);
    }).catch(said);
    console.log('# closed:', await follow('close'));
    await a.publish(draft, 'must link on call off');
    console.log('# opened again:', await follow('open_again'), '| stage', JSON.stringify((await a.read(s)).values).match(/zorble_(open|closed)"/u)?.[1]);
  }
  assert.ok(life);
}));
