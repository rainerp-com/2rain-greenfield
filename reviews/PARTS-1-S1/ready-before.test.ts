/**
 * READ-PARTS-1-S1, made-up types only: a press that waits until a saved list is
 * empty, and the box that narrows that list is put away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { designInUse, stillNamed } from '../../packages/canonical-model/src/parts-away.js';
import { compileListEmpty, readyBeforeOf } from '../../packages/canonical-model/src/ready-before.js';
import { applyChain, baseAuthored } from '../../test/helpers/change-history-fixture.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
import { kitePart, without } from '../../test/helpers/parts-away-world.js';
import { CHORE, choreColumn, choreList, kilnTypes, readyBefore, tabOf } from '../../test/helpers/ready-before-designs.js';

type Row = Record<string, any>;
const N = 'northstar.app:';
const made = (chain: Row[], from = baseAuthored()): Row => {
  const done = applyChain(chain, from);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return { ...(done.authored as Row), package: baseAuthored().package };
};
const types = kilnTypes() as Row[];
types[2]!.fields.push({ label: 'Urgent', type: 'choice', options: ['Must', 'May'] });
const urgent = `${N}field.${CHORE}_urgent`;
const one = made([
  ...types,
  { kind: 'addListFilter', surface: choreList, field: urgent },
].filter(({ kind }) => kind !== 'addListFilter'));
const withTab = made([{
  kind: 'saveListView', surface: choreList, label: 'Still must',
  columns: [choreColumn('name')], sort: [],
  filters: [{ field: urgent, value: 'Must' }],
}], one);
const guarded = made([readyBefore('custom_kiln_firing_action_fire', choreList, tabOf(withTab, choreList, 'Still must'))] as Row[], withTab);
const away = without(guarded, kitePart('Urgency', { boxes: () => [{ fieldId: urgent }] }));

test('the tab a press waits for goes with the box: the place is named', () => {
  const [entry] = readyBeforeOf(guarded);
  console.log('before', JSON.stringify(compileListEmpty(guarded, entry!.checks[0]!)));
  const used = designInUse(away);
  console.log('still', JSON.stringify(stillNamed(away)));
  console.log('after ', JSON.stringify(compileListEmpty(used, entry!.checks[0]!)));
  const done = compileRental(away as never, customPermissionBindings(away));
  console.log('compile', done.status, done.status === 'compiled' ? '' : JSON.stringify(done.diagnostics).slice(0, 400));
  assert.ok(stillNamed(away).length > 0 || done.status !== 'compiled',
    'the tab went, the press now waits for the whole list, and nobody was told');
});
