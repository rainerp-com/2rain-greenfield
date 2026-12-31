/**
 * PARTS-1, TRIAL: the one statement, without a database: what goes, what still
 * needs it, and an arranged form while a box is away and when it is back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  designInUse,
  stillNamed,
} from '../../packages/canonical-model/src/parts-away.js';
import {
  baseLayout,
  layoutProblem,
  type SurfaceLayout,
} from '../../packages/canonical-model/src/layout.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import {
  fillFormApplication,
  layoutOf,
  visitField,
} from '../helpers/fill-form-fixture.js';

const FORM = 'northstar.app:surface.custom_site_visit_form';
const VISIT = 'northstar.app:entity.custom_site_visit';
const J = JSON.stringify;
type Design = Record<string, unknown>;
const away = (design: object, box: string) => ({
  ...design,
  partsAway: [
    {
      partId: 'made.up:part.x',
      label: 'X',
      boxes: [{ fieldId: visitField(box), entityId: VISIT }],
      choices: [],
    },
  ],
});
const arranged = fillFormApplication((authored) => {
  const target = layoutOf(authored, FORM, 'create');
  const fields = target.body.sections[0]!.fields.map(({ id }) => id);
  assert.ok(fields.includes(visitField('notes')));
  return [
    layoutCommand(target, {
      action: 'move',
      member: visitField('notes'),
      destination: target.body.sections[0]!.id,
    }),
  ];
}).authored as unknown as Design;
const order = (design: object) =>
  layoutOf(design as never, FORM, 'create').body.sections[0]!.fields.map(
    ({ id }) => id,
  );

test('a company that put nothing away has the very same design', () => {
  assert.equal(designInUse(arranged), arranged);
  assert.deepEqual(stillNamed(arranged), []);
});

test('an arranged form loses the box, and has it at its old place again', () => {
  const before = J(arranged);
  const without = away(arranged, 'notes');
  assert.deepEqual(stillNamed(without), []);
  const used = designInUse(without) as unknown as Design;
  assert.ok(
    !J({ ...used, partsAway: null }).includes(`"${visitField('notes')}"`),
  );
  assert.deepEqual(
    order(used),
    order(arranged).filter((id) => id !== visitField('notes')),
  );
  // What the page is checked by takes it, and the whole is compiled with it.
  for (const surface of (used as { surfaces: Record<string, unknown>[] })
    .surfaces)
    for (const layout of (surface.layouts ?? []) as SurfaceLayout[]) {
      const { mode } = layout.body;
      assert.equal(
        layoutProblem(layout, baseLayout(used as never, surface, mode)),
        null,
      );
    }
  rentalApplication(without as never, customPermissionBindings(without));
  const { partsAway: _gone, ...back } = without;
  void _gone;
  assert.equal(J(back), before);
});
