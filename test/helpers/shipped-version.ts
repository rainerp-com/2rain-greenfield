import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { platformLabelVariant } from './customization-upgrade-suite.js';

/**
 * UPGRADE-REPAIR-1: versions of our own application, made up for a test. A
 * field of ours is added as Customize adds one and then given an ID of ours, so
 * that it is no field a company made.
 */
type Json = Record<string, unknown>;
export const ITEM = 'northstar.app:entity.item';
export const oursOnItem = (name: string) => `northstar.app:field.item_${name}`;

/** Our application with these text fields of ours on the item, in this order. */
export function withOurs(
  names: readonly { readonly label: string; readonly gone?: true }[],
  version: string,
  start: Json = firstPartyAuthored,
): Json {
  let design = structuredClone(start);
  const shipped = design.package as Json;
  for (const { label, gone } of names) {
    const parsed = parseCustomizationPatch({
      kind: 'addField',
      entity: ITEM,
      screens: 'record',
      field: { type: 'text', label },
    });
    assert.ok(parsed.status === 'parsed');
    const made = applyCustomizationPatches(design, [parsed.patch]);
    assert.ok(made.status === 'applied', JSON.stringify(made));
    const local = label.toLowerCase().replaceAll(' ', '_');
    const added = JSON.parse(
      JSON.stringify(made.authored).replaceAll(
        `custom_item_${local}`,
        `item_${local}`,
      ),
    ) as Json;
    if (gone) {
      // Taken away by us: it stands nowhere any more, its column stays.
      const field = (added.fields as Json[]).find(
        (one) => one.fieldId === oursOnItem(local),
      );
      assert.ok(field, label);
      design = {
        ...design,
        fields: [
          ...(design.fields as Json[]),
          { ...field, lifecycle: 'retired' },
        ],
      };
    } else design = added;
  }
  return { ...design, package: { ...shipped, version } };
}

/** The same, compiled as the version that follows `previous`. */
export function shippedVersion(
  authored: Json,
  previous?: { readonly envelope: unknown },
) {
  return platformLabelVariant(
    'Stock code',
    false,
    undefined,
    previous?.envelope,
    false,
    false,
    authored,
  );
}
