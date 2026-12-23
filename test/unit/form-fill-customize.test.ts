// FILL-FROM-FILE-2: hiding and showing "Fill from file" is one more edit of the
// existing layout change; the screen and the drafter build it with one command.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LAYOUT_FILL_SURFACE_READER,
  layoutDigest,
} from '../../packages/canonical-model/src/index.js';
import {
  CustomizationPatchSchema,
  draftLayoutRevision,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  fillFormApplication,
  layoutOf,
  NOTE_FORM,
} from '../helpers/fill-form-fixture.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';

const plain = fillFormApplication(() => []);
const hidden = fillFormApplication();
const manifest = (built: typeof hidden) => {
  // The shipped Tasks ask for lots and serials, a later reader (154).
  const authored = withoutNumberInputs(built.authored);
  const { compiled } = parseCompiledApplication(
    rentalApplication(authored, customPermissionBindings(authored)),
  ).application;
  const family = 'northstar.compiler:projection-family.surface-manifest';
  return {
    minimumVersion: compiled.bundle.releaseManifest.projections.find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability.minimumVersion,
    payload: { surfaces: built.authored.surfaces as readonly unknown[] },
  };
};

test('hiding and showing the button round-trips to the same layout', () => {
  const before = layoutOf(plain.authored, NOTE_FORM, 'create');
  const now = layoutOf(hidden.authored, NOTE_FORM, 'create');
  assert.equal(now.body.fillFromFile, false);
  const shown = layoutCommand(now, { action: 'showFill' });
  assert.equal(shown.resultLayoutDigest, layoutDigest(before.body));
  assert.throws(
    () => layoutCommand(now, { action: 'hideFill' }),
    /already hidden/u,
  );
  assert.throws(
    () =>
      layoutCommand(
        layoutOf(
          plain.authored,
          'northstar.app:surface.custom_call_note_detail',
          'detail',
        ),
        { action: 'hideFill' },
      ),
    /Only a form/u,
  );
});

test('the drafter may ask for exactly what the screen offers', () => {
  for (const action of ['hideFill', 'showFill'])
    assert.ok(
      DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
        kind: 'addLayoutRevision',
        surface: NOTE_FORM,
        mode: 'create',
        layoutEdit: { action },
      }).success,
    );
});

test('a stale edit is refused', () => {
  const target = layoutOf(plain.authored, NOTE_FORM, 'create');
  const patch = draftLayoutRevision(target, [
    {
      kind: 'fillFromFile',
      schemaVersion: 'v6',
      id: target.body.slotId,
      parent: target.body.slotId,
      shown: false,
    },
  ]);
  assert.ok(CustomizationPatchSchema.safeParse(patch).success);
  assert.throws(
    () =>
      fillFormApplication(() => [
        patch,
        { ...patch, revisionId: '3c02d328-d170-471c-923d-9606f802a5f9' },
      ]),
    /predecessor/u,
  );
});

test('only a reader that knows the choice may serve a form that hides the button', () => {
  const { minimumVersion, payload } = manifest(hidden);
  assert.equal(minimumVersion, LAYOUT_FILL_SURFACE_READER);
  assert.ok(manifest(plain).minimumVersion < LAYOUT_FILL_SURFACE_READER);
  assert.match(
    layoutBindingsProblem(payload, minimumVersion - 1, {}, {})!,
    /reader floor/u,
    'a reader that would show the hidden button may serve the release',
  );
});
