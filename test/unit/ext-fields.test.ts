/**
 * EXT-FIELDS-1: an owner adds decimal, quantity, currency, money and
 * long-text fields to the built-in item, location, party, purchase order and
 * sales order, as to a record type they built. The fields are optional and
 * the owner's own: no built-in field changes meaning, and posting records and
 * built-in lines stay refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { compileLogicalFields } from '../../packages/compiler/src/logical-fields.js';
import {
  CustomizationPatchSchema,
  applyCustomizationPatches,
  customizationTargets,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  builtins,
  extensionFields,
  extensionPatches,
} from '../helpers/builtin-extension-kinds.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const apply = (on: Row, ...members: unknown[]) =>
  applyCustomizationPatches(
    on as never,
    members.map((member) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(member)),
    ),
  );
function applied(on: Row, ...members: unknown[]) {
  const outcome = apply(on, ...members);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return outcome as Extract<typeof outcome, { status: 'applied' }>;
}
const every = () =>
  builtins.map((local) => ({
    kind: 'changeSet',
    patches: extensionPatches(local),
  }));

test('the five built-in records an owner may extend take every logical field kind, optional, and compile', () => {
  assert.deepEqual([...CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS], [...builtins]);
  const outcome = applied(base, ...every());
  const added = (outcome.authored.fields as Row[]).filter((f) =>
    builtins.some((local) =>
      String(f.fieldId).startsWith(`${NS}:field.custom_${local}_`),
    ),
  );
  assert.equal(added.length, builtins.length * extensionFields.length);
  assert.ok(
    added.every(
      (f) => f.presence === 'optional' && f.defaultSemantics === 'nullable',
    ),
  );
  // Nothing built in changed: only fields the owner added are declared.
  const own = new Set(added.map((f) => f.fieldId));
  for (const f of base.fields as Row[])
    assert.deepEqual(
      (outcome.authored.fields as Row[]).find((g) => g.fieldId === f.fieldId),
      f,
    );
  const declared = (outcome.authored.logicalFields as Row[]).filter((d) =>
    builtins.some((local) => d.entityId === entity(local)),
  );
  assert.equal(declared.length, own.size);
  assert.ok(declared.every((d) => own.has(d.fieldId)));
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as { status: string };
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
});

test('a field marked required on a built-in record is still optional, so the built-in forms and engines keep creating it', () => {
  const [thickness] = extensionPatches('item');
  const outcome = applied(base, {
    ...thickness,
    field: { ...thickness!.field, required: true },
  });
  const field = (outcome.authored.fields as Row[]).find(
    (f) => f.fieldId === `${NS}:field.custom_item_thickness`,
  )!;
  assert.equal(field.presence, 'optional');
});

test('posting records and built-in lines stay refused, for every field kind', () => {
  const targets = customizationTargets(base as never).recordTypes.map(
    (t) => t.entityId,
  );
  for (const local of [
    'inventory_movement',
    'inventory_transaction',
    'reservation',
    'customer_invoice',
    'goods_receipt',
    'goods_receipt_line',
    'shipment',
    'shipment_line',
    'purchase_order_line',
    'sales_order_line',
  ]) {
    if (!(base.entities as Row[]).some((e) => e.entityId === entity(local)))
      continue;
    assert.ok(!targets.includes(entity(local)), local);
    for (const field of extensionFields) {
      const outcome = apply(base, {
        kind: 'addField',
        entity: entity(local),
        field,
      });
      assert.equal(
        outcome.status === 'refused' && outcome.code,
        'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
        `a posting record took a field: ${local} ${field.label}`,
      );
    }
  }
});

test('the compiler refuses a forged declaration on a posting record, on a built-in field, or on a required field', () => {
  const outcome = applied(base, ...extensionPatches('item'));
  const forge = (change: (def: Row) => void) => {
    const def = structuredClone(
      normalizeApplicationPackage(outcome.authored),
    ) as Row;
    change(def);
    const result = compileLogicalFields(def as never);
    assert.ok(
      result && 'message' in result,
      'a forged logical field was admitted',
    );
    return result.message;
  };
  const thickness = `${NS}:field.custom_item_thickness`;
  const own = (def: Row, id = thickness) =>
    (def.logicalFields as Row[]).find((d) => d.fieldId === id)!;
  const only =
    /only when Customize may extend it and the field is an optional one the owner added/u;
  assert.match(
    forge((def) => {
      own(def).entityId = entity('customer_invoice');
    }),
    only,
  );
  assert.match(
    forge((def) => {
      own(def).fieldId = `${NS}:field.item_name`;
    }),
    only,
  );
  assert.match(
    forge((def) => {
      (def.fields as Row[]).find((f) => f.fieldId === thickness)!.presence =
        'required';
    }),
    only,
  );
  // Stored money never reads a built-in currency an engine writes.
  assert.match(
    forge((def) => {
      def.logicalFields = (def.logicalFields as Row[]).filter(
        (d) => d.fieldId !== `${NS}:field.custom_item_quote_currency`,
      );
    }),
    /reads a currency field the owner added to that record/u,
  );
});
