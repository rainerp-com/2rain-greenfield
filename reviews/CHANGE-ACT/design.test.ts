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
