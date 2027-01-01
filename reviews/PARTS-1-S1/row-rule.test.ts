/**
 * READ-PARTS-1-S1, made-up types only: a rule of a company that makes a record of
 * a row by itself, when a box of the LINKED record is empty. That box is put away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { designInUse, stillNamed } from '../../packages/canonical-model/src/parts-away.js';
import { linkedColumnId, recordSource, recordSourceId } from '../../packages/canonical-model/src/record-sources.js';
import { rowRulesIn } from '../../packages/canonical-model/src/row-rule.js';
import { missesOf, readRow, valueFor } from '../../packages/postgres-provider/src/row-rule-judge.js';
import { baseAuthored, applyChain } from '../../test/helpers/change-history-fixture.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
import { kitePart, without } from '../../test/helpers/parts-away-world.js';
import { CHECK, harbour, LOG, typeOf } from '../../test/helpers/row-rule-designs.js';

type Row = Record<string, any>;
const NS = 'northstar.app';
const LINK = `${NS}:relation.custom_harbour_log_pilot`;
const BADGE = `${NS}:field.custom_pilot_badge`;
const column = linkedColumnId([LINK], BADGE);
const made = (chain: unknown[], from: Row = baseAuthored()): Row => {
  const done = applyChain(chain as never, from as never);
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  return { ...(done.authored as Row), package: baseAuthored().package };
};
const types = [
  ...harbour,
  { kind: 'addRecordType', label: 'Pilot', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Badge', type: 'text' }] },
  { kind: 'addLink', entity: typeOf(LOG), label: 'Pilot', target: typeOf('custom_pilot'), required: false },
];
const source = recordSourceId(`${NS}:surface.${LOG}_list`);
const rule = {
  kind: 'declareRowRule', label: 'Pilot without a badge', source, make: typeOf(CHECK),
  when: { kind: 'not', schemaVersion: 'v6', term: { kind: 'required', schemaVersion: 'v6', operand: { kind: 'engine', schemaVersion: 'v6', valueId: column } } },
  fields: 'Berth = Place\nReason = "No badge"',
};
const live = made([rule], made(types));
// And then the owner lets it go without a person.
const design = made([{ ...rule, rule: rowRulesIn(live)[0]!.ruleId, alone: 'yes' }], live);
test('a rule that goes by a box of a linked record names it', () => {
  const [stored] = rowRulesIn(design);
  console.log('rule', JSON.stringify(stored));
  const row = { [`${NS}:field.${LOG}_place`]: 'Pier 4', [column]: 'B-17' };
  const before = readRow(recordSource(design, source) as never, 'r1', row);
  console.log('before: does not fit, for', JSON.stringify(missesOf(stored!, before)));
  const away = without(design, kitePart('Badges', { boxes: () => [{ fieldId: BADGE }] })) as Row;
  const used = designInUse(away) as Row;
  const left = { [`${NS}:field.${LOG}_place`]: 'Pier 4' };
  const after = readRow(recordSource(used, source) as never, 'r1', left);
  console.log('still', JSON.stringify(stillNamed(away)), 'the rule stands', rowRulesIn(used).length);
  console.log('after: does not fit, for', JSON.stringify(missesOf(rowRulesIn(used)[0]!, after)), valueFor(after, { from: 'column', columnId: column }, null, 'x'));
  const done = compileRental(away as never, customPermissionBindings(away)) as Row;
  console.log('compile', done.status, done.status === 'compiled' ? '' : JSON.stringify(done.diagnostics).slice(0, 500));
  assert.ok(stillNamed(away).length || done.status !== 'compiled', 'the rule now fits every row, makes a record by itself, and nobody was told');
});
