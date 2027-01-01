/** READ-CHANGE-ACT, no database: who uses an action that asks for more since, on
 * made-up types. Prints what the design says; the asserts are the reader's bar. */
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { act, button, entity, followChain, followsAuthored, id, type Json } from '../../test/helpers/record-follows-fixture.js';
import { rentalApplication } from '../../test/helpers/line-totals-fixture.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';

const say = (name: string, chain: readonly Json[], from: Json) => {
  const parsed = chain.map((one) => {
    const p = parseCustomizationPatch(one);
    if (p.status !== 'parsed') throw new Error(`${name}: ${JSON.stringify(p).slice(0, 400)}`);
    return p.patch;
  });
  const done = applyCustomizationPatches(from, parsed);
  if (done.status !== 'applied') return console.log(`# ${name}: REFUSED ${(done as unknown as Json).message}`);
  try {
    const authored = { ...(done.authored as Json), package: base.package } as Json;
    normalizeApplicationPackage(authored as never);
    rentalApplication(authored as never, customPermissionBindings(authored));
    console.log(`# ${name}: ACCEPTED`);
  } catch (error) { console.log(`# ${name}: COMPILER ${String((error as Error).message).slice(0, 500)}`); }
};
const base = JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Json;
const asking = (type: string, action: string, asks: string[], mustFill?: string[]): Json => ({
  kind: 'extendLifecycle', entity: entity(type), states: [], transitions: [],
  asking: [{ action, asks, ...(mustFill && { mustFill }) }] });
test('who uses it', () => {
  const live = followsAuthored(followChain());
  say('nothing', [], live);
  say('a follower is called off by an action that now has a must field', [asking('test', 'Call off', [id('field', 'test_day')], [id('field', 'test_day')])], live);
  say('a follower is called off by an action that now asks a field', [asking('test', 'Call off', [id('field', 'test_day')])], live);
  const later: Json = { kind: 'declareLinkLater', entity: entity('unit'), links: [id('relation', 'unit_bin')], change: 'yes' };
  const bin: Json[] = [
    { kind: 'addRecordType', label: 'Bin', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
    { kind: 'addLink', entity: entity('test'), label: 'Bin', target: entity('bin'), required: false },
    { ...later, entity: entity('test'), links: [id('relation', 'test_bin')] }];
  say('a follower is called off by an action that now has a must link', [...bin, asking('test', 'Call off', [id('relation', 'test_bin')], [id('relation', 'test_bin')])], live);
  say('a follower is called off by an action that may ask a link', [...bin, asking('test', 'Call off', [id('relation', 'test_bin')])], live);
  // A step of another action makes this action.
  const step: Json = { kind: 'addLinkedStep', entity: entity('collection'), action: 'Leave', step: { kind: 'move' } };
  void step; void act; void button;
});
test('bytes, and what else names the action', () => {
  const live = followsAuthored(followChain());
  // Asked and asked no more: the compiled release is the same to the byte.
  const name = id('field', 'collection_name');
  const release = (chain: readonly Json[]) => {
    const done = applyCustomizationPatches(live, chain.map((one) => { const p = parseCustomizationPatch(one); if (p.status !== 'parsed') throw new Error(JSON.stringify(p)); return p.patch; }));
    if (done.status !== 'applied') throw new Error(JSON.stringify(done));
    return JSON.stringify(rentalApplication({ ...(done.authored as Json), package: base.package } as never, customPermissionBindings(done.authored as never)));
  };
  const plain = release([]);
  console.log('# same bytes after taking it off:', release([asking('collection', 'Leave', [name], [name]), asking('collection', 'Leave', [])]) === plain);
  // A check that was there on a field the action asked for already.
  const check: Json = { kind: 'guardMove', entity: entity('zed'), action: 'Shut', requires: { kind: 'textGiven', field: id('field', 'zed_note') } };
  const zed: Json[] = [
    { kind: 'addRecordType', label: 'Zed', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Note', type: 'text' }] },
    { kind: 'declareLifecycle', entity: entity('zed'), initial: 'Open', states: [{ label: 'Open' }, { label: 'Done' }], transitions: [{ label: 'Close', from: 'Open', to: 'Done' }] },
    { kind: 'extendLifecycle', entity: entity('zed'), states: [], transitions: [{ label: 'Shut', from: 'Open', to: 'Done', asks: [id('field', 'zed_note')] }] }, check];
  const with_ = release(zed);
  console.log('# asked before and checked before, compiled by the code of today: asked', /"asked":true/u.test(with_), '421', /\b421\b/u.test(with_));
});
