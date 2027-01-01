/**
 * READ-PARTS-1-S1, made-up types only: a report that names a link, or a box of a
 * linked record, inside a longer ID (`…:led_to.relation.x`,
 * `…:linked.relation.x.to.field.y`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { designInUse, stillNamed } from '../../packages/canonical-model/src/parts-away.js';
import { linkedColumnId, recordSource } from '../../packages/canonical-model/src/record-sources.js';
import { baseAuthored, applyChain } from '../../test/helpers/change-history-fixture.js';
import { compileRental } from '../../test/helpers/line-totals-fixture.js';
import { kitePart, without } from '../../test/helpers/parts-away-world.js';
import { sourceReportPatch } from '../../test/helpers/source-report-designs.js';
import { AUTHORED, COUNTED, field, list, records } from '../../test/helpers/two-sides-design.js';

type Row = Record<string, any>;
const NS = 'northstar.app';
const link = `${NS}:relation.custom_own_tally_rope`;
const made = (chain: unknown[], from: Row): Row => {
  const done = applyChain(chain as never, from as never);
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 600));
  return { ...(done.authored as Row), package: baseAuthored().package };
};
const look = (design: Row, name: string, boxes: () => Row[], inside: string) => {
  const away = without(design, kitePart(name, { boxes: boxes as never })) as Row;
  const still = stillNamed(away);
  const used = designInUse(away) as Row;
  const left = JSON.stringify({ ...used, partsAway: null }).split(inside).length - 1;
  let done: Row;
  try {
    done = compileRental(away as never, customPermissionBindings(away)) as Row;
  } catch (error) {
    done = { status: 'thrown', diagnostics: String(error) };
  }
  console.log(name, JSON.stringify({ still: still.slice(0, 2), left, compile: done.status, why: done.status === 'compiled' ? '' : JSON.stringify(done.diagnostics).slice(0, 300) }));
  const own = recordSource(used, records('own_tally'));
  console.log('  offered now:', own?.columns.map(({ columnId }) => columnId).filter((id) => id.includes('rope')).join(' '));
  return { still, left, status: done.status };
};
test('a report that goes by a link names it', () => {
  const r = look(made([COUNTED], AUTHORED as Row), 'Ropes', () => [{ relationId: link }], 'led_to.relation.custom_own_tally_rope');
  assert.ok(r.still.length || r.status !== 'compiled' || r.left === 0, 'the report still goes by the link, and nobody was told');
});
test('a report that shows a box of the linked record names it', () => {
  const two = made([{ kind: 'addField', entity: `${NS}:entity.custom_rope`, field: { label: 'Colour', type: 'text' } }], AUTHORED as Row);
  const column = linkedColumnId([link], `${NS}:field.custom_rope_colour`);
  const known = recordSource(two, records('own_tally'))!.columns.map(({ columnId }) => columnId);
  const real = known.find((id) => id.includes('colour'))!;
  console.log(column, known.join(' '));
  const report = sourceReportPatch(two as never, list('own_tally'), { reads: records('own_tally') } as never, {
    label: 'Coils by colour', 'by0.column': real, 'by0.label': 'Colour', 'figure0.column': field('own_tally_coils'), 'figure0.label': 'Coils',
  } as never);
  const shown = real.split('.to.')[1]!;
  const r = look(made([report], two), 'Colours', () => [{ fieldId: `${NS}:${shown}` }], real);
  assert.ok(r.still.length || r.status !== 'compiled' || r.left === 0, 'the report still shows the box, and nobody was told');
});
