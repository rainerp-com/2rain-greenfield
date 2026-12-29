// ROLE-SHARED-2: "is this name there already?" is one more edit of a form's
// layout, made and taken off by the screen and the drafter with one command.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LAYOUT_SAME_NAME_SURFACE_READER,
  layoutDigest,
} from '../../packages/canonical-model/src/index.js';
import {
  customPermissionBindings,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import {
  fillFormApplication,
  layoutOf,
  NOTE_FORM,
} from '../helpers/fill-form-fixture.js';
import { openItemAuthored } from '../helpers/open-item-fixture.js';
import { sharedDesign } from '../helpers/role-shared-design.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';

const plain = fillFormApplication(() => []);
const asks = fillFormApplication((authored) => [
  layoutCommand(layoutOf(authored, NOTE_FORM, 'create'), {
    action: 'askSameName',
  }),
]);

test('asking and not asking round-trips to the same form', () => {
  const before = layoutOf(plain.authored, NOTE_FORM, 'create');
  const now = layoutOf(asks.authored, NOTE_FORM, 'create');
  assert.equal(now.body.sameName, true);
  const off = layoutCommand(now, { action: 'skipSameName' });
  assert.equal(off.resultLayoutDigest, layoutDigest(before.body));
  assert.throws(
    () => layoutCommand(now, { action: 'askSameName' }),
    /asked on this form already/u,
  );
  assert.throws(
    () =>
      layoutCommand(
        layoutOf(
          plain.authored,
          'northstar.app:surface.custom_call_note_detail',
          'detail',
        ),
        { action: 'askSameName' },
      ),
    /Only a form/u,
  );
});

test('it is offered only where a name can be asked about', () => {
  const { authored } = openItemAuthored({ extraPatches: sharedDesign });
  const formOf = (type: string) =>
    layoutOf(authored, `northstar.app:surface.${type}_form`, 'create');
  assert.equal(formOf('custom_insurer').asksName, true);
  assert.equal(formOf('party').asksName, true);
  // Saved step by step with its lines: that form is not asked when it is saved.
  const withLines = formOf('custom_underwriter');
  assert.equal(withLines.asksName, undefined);
  assert.throws(
    () => layoutCommand(withLines, { action: 'askSameName' }),
    /nothing to ask/u,
  );
});

test('the drafter may ask for exactly what the screen offers', () => {
  for (const action of ['askSameName', 'skipSameName'])
    assert.ok(
      DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
        kind: 'addLayoutRevision',
        surface: NOTE_FORM,
        mode: 'create',
        layoutEdit: { action },
      }).success,
    );
});

test('only a reader that knows the question serves a form that asks it', () => {
  const floorOf = (built: typeof plain) => {
    const authored = withoutNumberInputs(built.authored);
    return parseCompiledApplication(
      rentalApplication(authored, customPermissionBindings(authored)),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) =>
        familyId === 'northstar.compiler:projection-family.surface-manifest',
    )!.requiredRuntimeCapability.minimumVersion;
  };
  assert.equal(floorOf(asks), LAYOUT_SAME_NAME_SURFACE_READER);
  assert.ok(floorOf(plain) < LAYOUT_SAME_NAME_SURFACE_READER);
  assert.match(
    layoutBindingsProblem(
      { surfaces: asks.authored.surfaces },
      LAYOUT_SAME_NAME_SURFACE_READER - 1,
      {},
      {},
    )!,
    /reader floor/u,
  );
});
