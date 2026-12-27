/** BUTTON-ACTS-2: a design with one more change, as Save writes that change:
 * with the buttons of the acts it turns on. */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  withEngineButtons,
} from '../../packages/customization/src/index.js';

type Design = Record<string, unknown>;

export function asSaved(authored: Design, change: unknown): Design {
  const applied = (member: unknown): Design => {
    const done = applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(member),
    ]);
    assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
    return done.authored as Design;
  };
  return applied(
    withEngineButtons(
      CustomizationPatchSchema.parse(change),
      authored,
      applied(change),
    ),
  );
}
