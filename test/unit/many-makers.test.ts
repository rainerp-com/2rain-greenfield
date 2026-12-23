/**
 * MANY-MAKERS-1 (a) through Customize, without PostgreSQL: a second button
 * between the same two record types has a name, a right and lines of its own;
 * the first keeps its IDs to the byte; one that reads the same lines, or none,
 * is refused in words. What the presses do is `test/postgres/many-makers*`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';
import {
  COSTS,
  billCosts,
  costsTable,
} from '../helpers/many-makers-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const b = DOCGEN_BILL;

/** Recorded as the service records it: against the definition it changes. */
function apply(member: Json, on: Json) {
  return customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
      on as never,
    ),
  ]);
}
function applied(on: Json, ...members: Json[]): Json {
  let authored = on;
  for (const member of members) {
    const outcome = apply(member, authored);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    authored = outcome.authored as Json;
  }
  return authored;
}
const refusal = (member: Json, on: Json) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
};
const types = applied(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json,
  {
    kind: 'changeSet',
    patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
  },
  costsTable(),
);
const buttons = (authored: Json) =>
  (authored.documentGenerations as { operationId: string }[]).map(
    ({ operationId }) => operationId,
  );

test('a record bills two of its tables onto one type of invoice, each button with its own right', () => {
  const first = applied(types, billWorkOrder());
  const both = applied(first, billCosts());
  assert.deepEqual(buttons(both).sort(), [COSTS.operation, b.operation].sort());
  const rows = (key: string, id: string) =>
    (both[key] as Json[]).filter((row) =>
      String(row[id]).includes('work_order_invoice'),
    );
  assert.deepEqual(
    rows('permissions', 'permissionId')
      .map((p) => p.permissionId)
      .sort(),
    [
      b.permission,
      COSTS.operation.replace(':operation.', ':permission.'),
    ].sort(),
  );
  // The first button keeps its bytes.
  const own = (authored: Json, key: string, id: string, value: string) =>
    canonicalize(
      (authored[key] as Json[]).find((row) => row[id] === value) as never,
    );
  for (const [key, id, value] of [
    ['documentGenerations', 'operationId', b.operation],
    ['operations', 'operationId', b.operation],
    ['permissions', 'permissionId', b.permission],
  ] as const)
    assert.equal(own(both, key, id, value), own(first, key, id, value));
  const outcome = apply(billCosts(), first);
  assert.ok(outcome.status === 'applied');
  const compiled = compileOpenItems(both as never, outcome.permissionBindings);
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});

test('both buttons in one change, in either order', () => {
  for (const [one, two] of [
    [billWorkOrder(), billCosts()],
    [billCosts(), billWorkOrder()],
  ] as const) {
    const authored = applied(types, {
      kind: 'changeSet',
      patches: [one, two],
    });
    assert.equal(new Set(buttons(authored)).size, 2);
    normalizeApplicationPackage(authored);
  }
});

test('the same lines, or the name of the first button, are refused in words', () => {
  const first = applied(types, billWorkOrder());
  assert.match(
    refusal(billWorkOrder({ label: 'Bill it again' }), first),
    /^CUSTOMIZE_DUPLICATE_LABEL: .* already exists\. Work order already has a button that creates a Invoice\.$/u,
  );
  assert.equal(
    refusal(billCosts({ label: ' bill WORK order ' }), first),
    'CUSTOMIZE_DUPLICATE_LABEL: Work order already has a button called Bill work order that creates a Invoice. Give this one a name of its own, so people can tell them apart.',
  );
  const both = applied(first, billCosts());
  assert.match(
    refusal(billCosts({ label: 'Bill costs again' }), both),
    /already has a button that creates a Invoice\.$/u,
  );
});

test('a recorded change replays to the same IDs; the first ID alone is as before', () => {
  const alone = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(billCosts()),
    types as never,
  ) as unknown as { ids: { operationId: string } };
  assert.equal(alone.ids.operationId, b.operation);
  const first = applied(types, billWorkOrder());
  const recorded = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(billCosts()),
    first as never,
  );
  assert.equal(
    canonicalize(
      customization.preparePatchForRecording(recorded, types as never) as never,
    ),
    canonicalize(recorded as never),
  );
});

test('a long name keeps its difference in the ID', () => {
  const long = 'a'.repeat(40);
  const at = (table: string) =>
    customization.deriveGenerationIds(
      customization.DeclareDocumentGenerationSchema.parse(
        billCosts(
          { source: `northstar.app:entity.custom_${long}` },
          { relation: `northstar.app:relation.custom_${table}_parent` },
        ),
      ),
      () => true,
    );
  const [one, two] = [at(`${long}_one`), at(`${long}_two`)];
  assert.notEqual(one.operationId, two.operationId);
  assert.ok(one.stem.length <= 64 && two.stem.length <= 64);
});
