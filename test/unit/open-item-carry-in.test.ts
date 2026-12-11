/**
 * OO-2a (OPENING-OPEN-ITEMS note §2, design read amendment 11): the declared
 * carry-in on the tenant-named fixture (fee notes; no first-party name). The
 * declaration half only: schema, binding, compile refusals, the Customize
 * member and the older-reader refusal. The executor is OO-2b's, so until then
 * nothing executes the binding.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindOpenItems,
  CARRY_IN_OPERATION_READER,
  normalizeApplicationPackage,
  OPEN_ITEM_CARRY_IN_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import { engineTransitionMoves } from '../../packages/canonical-model/src/engine-transition-moves.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { unsupportedRuntimeCapability } from '../../packages/runtime/src/request-runtime-view.js';
import {
  CARRY_IN_NOTE,
  compileOpenItems,
  ISSUE_NOTE,
  NOTE,
  NOTE_ORIGINAL_GROSS,
  note,
  operation,
  openItemAuthored,
  openItemCustomized,
  type Authored,
} from '../helpers/open-item-fixture.js';

const bound = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'bound', JSON.stringify(result));
  return result.status === 'bound' ? result.binding : undefined!;
};
const refusal = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'refused', 'the binder accepted it');
  return result.status === 'refused' ? result : undefined!;
};
const compiled = (authored: Authored, bindings: readonly unknown[]) => {
  const result = compileOpenItems(authored, bindings);
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
  );
  return result.status === 'compiled' ? result : undefined!;
};
const operationFloor = (authored: Authored, bindings: readonly unknown[]) =>
  compiled(authored, bindings).bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!.requiredRuntimeCapability;
const catalogOperations = (
  authored: Authored,
  bindings: readonly unknown[],
): Authored[] => {
  const bundle = compiled(authored, bindings).bundle as unknown as {
    artifacts: { canonicalBytes: Uint8Array }[];
  };
  const catalog = bundle.artifacts
    .map(
      (artifact) =>
        JSON.parse(
          new TextDecoder().decode(artifact.canonicalBytes),
        ) as Authored,
    )
    .find((payload) => payload.kind === 'operationCatalogPayload')!;
  return catalog.operations as Authored[];
};

test('a declared carry-in binds openItem.carryIn/v1 on the type’s own item binding', () => {
  const { authored } = openItemAuthored({
    posting: true,
    carryIn: 'originalGross',
  });
  const binding = bound(authored);
  const carry = binding.operations.get(CARRY_IN_NOTE);
  const issue = binding.operations.get(ISSUE_NOTE);
  const voiding = binding.operations.get(operation('fee_note_action_void'));
  assert.equal(carry?.bindingVersion, 'openItem.carryIn/v1');
  if (carry?.bindingVersion !== 'openItem.carryIn/v1') return;
  assert.ok(issue && 'item' in issue);
  assert.deepEqual(carry.item, issue.item);
  assert.ok(carry.item.posting, 'the carry-in carries its posting rule');
  assert.ok(voiding?.bindingVersion === 'openItem.void/v1');
  assert.deepEqual(carry.ledger, voiding.ledger);
  assert.equal(carry.documentDateFieldId, note('document_date'));
  assert.equal(carry.legacyGrossFieldId, NOTE_ORIGINAL_GROSS);
  assert.ok(!('tax' in carry), 'a carry-in never carries a tax block');
  // The original gross is core-written: out of every create and update.
  assert.ok(
    binding.protectedFields.get(NOTE)?.has(NOTE_ORIGINAL_GROSS),
    'the original gross is writable outside the carry-in',
  );
});

test('the original gross leaves the fee note’s create and update', () => {
  const writes = (carryIn: boolean) => {
    const { authored, bindings } = openItemAuthored({
      posting: true,
      carryIn: 'originalGross',
    });
    if (!carryIn) {
      const fee = authored.openItems.find(
        (item: Authored) => item.entityId === NOTE,
      );
      delete fee.carryIn;
      authored.operations = authored.operations.filter(
        (entry: Authored) => entry.operationId !== CARRY_IN_NOTE,
      );
    }
    return catalogOperations(authored, bindings)
      .filter((entry) =>
        [operation('fee_note_create'), operation('fee_note_update')].includes(
          entry.operationId,
        ),
      )
      .map((entry) => JSON.stringify(entry).includes(NOTE_ORIGINAL_GROSS));
  };
  assert.deepEqual(writes(false), [true, true]);
  assert.deepEqual(
    writes(true),
    [false, false],
    'a generic write offers the original gross',
  );
});

test('a release without a carry-in keeps its bindings and reader floor; one with it floors at 110', () => {
  const plain = openItemAuthored({ posting: true });
  const carried = openItemAuthored({ posting: true, carryIn: true });
  const before = bound(plain.authored);
  const after = bound(carried.authored);
  for (const [operationId, binding] of before.operations)
    assert.deepEqual(after.operations.get(operationId), binding, operationId);
  assert.deepEqual(
    [...after.operations.keys()].filter((id) => !before.operations.has(id)),
    [CARRY_IN_NOTE],
  );
  assert.ok(
    operationFloor(plain.authored, plain.bindings).minimumVersion <
      CARRY_IN_OPERATION_READER,
  );
  assert.equal(
    operationFloor(carried.authored, carried.bindings).minimumVersion,
    CARRY_IN_OPERATION_READER,
    'the carry-in release does not floor at its reader',
  );
});

test('a runtime below reader 110 refuses the carry-in release by name', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  const requirement = operationFloor(authored, bindings);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const reader = (maximumSupportedVersion: number) => ({
    [family]: {
      capabilityId: requirement.capabilityId,
      maximumSupportedVersion,
    },
  });
  assert.match(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(CARRY_IN_OPERATION_READER - 1),
    ) ?? '',
    new RegExp(
      `requires version ${String(CARRY_IN_OPERATION_READER)} and this runtime supports ${String(CARRY_IN_OPERATION_READER - 1)}`,
      'u',
    ),
    'an older runtime admits the carry-in release',
  );
  assert.equal(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(CARRY_IN_OPERATION_READER),
    ),
    null,
  );
});

test('compile refuses a carry-in without the type’s posting rule', () => {
  const { authored, bindings } = openItemAuthored({
    posting: ['receipt', 'credit_note'],
    carryIn: true,
  });
  const fee = authored.openItems.find(
    (item: Authored) => item.entityId === NOTE,
  );
  fee.documentDateFieldId = note('document_date');
  const refused = refusal(authored);
  assert.equal(refused.subjectId, CARRY_IN_NOTE);
  assert.match(refused.message, /^openItem\.carryInWithoutPosting/u);
  const result = compileOpenItems(authored, bindings);
  assert.equal(result.status, 'failed');
  assert.match(
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
    /openItem\.carryInWithoutPosting/u,
  );
});

test('the carry-in is its own active, person-confirmed operation on the carry-in capability', () => {
  const reuse = openItemAuthored({ posting: true, carryIn: true }).authored;
  reuse.openItems.find((item: Authored) => item.entityId === NOTE).carryIn = {
    operationId: ISSUE_NOTE,
  };
  assert.match(refusal(reuse).message, /^Carry-in is its own/u);
  const unconfirmed = openItemAuthored({ posting: true, carryIn: true });
  unconfirmed.authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  ).confirmation = 'none';
  assert.equal(refusal(unconfirmed.authored).subjectId, CARRY_IN_NOTE);
  const wrongCapability = openItemAuthored({ posting: true, carryIn: true });
  wrongCapability.authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  ).effect.capability.targetId =
    'northstar.openitem:capability.open_item_issue';
  assert.equal(refusal(wrongCapability.authored).subjectId, CARRY_IN_NOTE);
});

test('a carry-in operation no declaration names is refused', () => {
  const { authored } = openItemAuthored({ posting: true, carryIn: true });
  delete authored.openItems.find((item: Authored) => item.entityId === NOTE)
    .carryIn;
  const refused = refusal(authored);
  assert.equal(refused.subjectId, CARRY_IN_NOTE);
  assert.match(refused.message, /named by an open-item declaration/u);
});

test('the original gross is its own optional money field at the item’s scale', () => {
  for (const [label, fieldId] of [
    ['a role field', note('total')],
    ['a text field', note('name')],
    ['another type’s field', 'northstar.app:field.custom_receipt_amount'],
  ] as const) {
    const { authored } = openItemAuthored({
      posting: true,
      carryIn: 'originalGross',
    });
    authored.openItems.find(
      (item: Authored) => item.entityId === NOTE,
    ).carryIn.legacyGrossFieldId = fieldId;
    assert.match(refusal(authored).message, /original gross/u, label);
  }
  const required = openItemAuthored({
    posting: true,
    carryIn: 'originalGross',
  }).authored;
  required.fields.find(
    (entry: Authored) => entry.fieldId === NOTE_ORIGINAL_GROSS,
  ).presence = 'required';
  assert.equal(refusal(required).subjectId, NOTE_ORIGINAL_GROSS);
});

test('a carry-in moves no state across a transition', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  const moves = engineTransitionMoves({
    operations: catalogOperations(authored, bindings),
  });
  assert.ok(moves.some((move) => move.operationId === ISSUE_NOTE));
  assert.ok(!moves.some((move) => move.operationId === CARRY_IN_NOTE));
});

test('Customize declares the same carry-in after the posting rule, once', () => {
  const posting = {
    kind: 'declareOpenItemPosting',
    entity: NOTE,
    defaultRoleId: 'northstar.ledger:role.revenue',
    allowedRoleIds: ['northstar.ledger:role.revenue'],
  };
  const withDate = (authored: Authored) => {
    authored.openItems.find(
      (item: Authored) => item.entityId === NOTE,
    ).documentDateFieldId = note('document_date');
    return authored;
  };
  const apply = (base: Authored, patches: readonly unknown[]) =>
    customization.applyCustomizationPatches(
      base,
      patches.map((patch) =>
        customization.CustomizationPatchSchema.parse(patch),
      ),
    );
  const declared = withDate(openItemCustomized().authored);
  const gross = {
    kind: 'addField',
    entity: NOTE,
    field: {
      label: 'Original gross',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  };
  const carryIn = {
    kind: 'declareOpenItemCarryIn',
    entity: NOTE,
    legacyGrossField: NOTE_ORIGINAL_GROSS,
  };
  const result = apply(declared, [gross, posting, carryIn]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  const carryOperation = authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  );
  assert.equal(
    carryOperation.effect.capability.targetId,
    OPEN_ITEM_CARRY_IN_CAPABILITY,
  );
  assert.equal(carryOperation.confirmation, 'humanRequired');
  const binding = bound(authored).operations.get(CARRY_IN_NOTE);
  assert.equal(binding?.bindingVersion, 'openItem.carryIn/v1');
  assert.ok(
    binding?.bindingVersion === 'openItem.carryIn/v1' &&
      binding.legacyGrossFieldId === NOTE_ORIGINAL_GROSS,
  );
  for (const surface of authored.surfaces)
    assert.ok(
      !JSON.stringify(surface.documentEditor ?? {}).includes(
        NOTE_ORIGINAL_GROSS,
      ),
      'no editor offers the original gross',
    );
  // Before the posting rule: refused by name, nothing applied.
  const early = apply(withDate(openItemCustomized().authored), [carryIn]);
  assert.equal(early.status, 'refused');
  assert.match(JSON.stringify(early), /openItem\.carryInWithoutPosting/u);
  // Twice: the second is a collision.
  const twice = apply(declared, [
    posting,
    { kind: carryIn.kind, entity: NOTE },
    { kind: carryIn.kind, entity: NOTE },
  ]);
  assert.equal(twice.status, 'refused');
  assert.match(JSON.stringify(twice), /already has its carry-in/u);
});
