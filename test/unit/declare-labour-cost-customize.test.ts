/**
 * LABOUR-COST-2: "Pay rates and labour cost" in Customize. The member writes
 * two permissions given by name only, the Add a pay rate operation (the time
 * capability's `setRate`) and its Task on the record page; it is refused off
 * a cost object with time entries; the compiler refuses a rate permission
 * any role with all permissions would hold; and the builder form and the
 * scripted AI drafter propose the same member through one schema.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  timeClockDeclarationProblem,
  labourRateRead,
  payRatePermissionIds,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { labourCostKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  costObjectMember,
  labourCostAuthored,
  labourCostChain,
  labourCostMember,
  PARTY,
  RATE_ADD,
  RATE_READ,
  readApp,
  SET_RATE,
} from '../helpers/labour-cost-fixture.js';
import {
  deliveryId,
  repairOrderId,
  timeClockChain,
} from '../helpers/time-clock-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = readApp();
const apply = (chain: readonly customization.CustomizationPatch[]) =>
  customization.applyCustomizationPatches(base, chain);
const refusedWith = (chain: readonly customization.CustomizationPatch[]) => {
  const result = apply(chain);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return result as { code: string; message?: string };
};
const rows = (a: Json, key: string) => (a[key] ?? []) as Json[];

test('declareLabourCost writes two by-name permissions, the rate operation and its Task', () => {
  const authored = labourCostAuthored(base);
  const permissions = rows(authored, 'permissions');
  for (const [id, label, action] of [
    [RATE_READ, 'See Repair order pay rates', 'read'],
    [RATE_ADD, 'Add Repair order pay rates', 'update'],
  ] as const) {
    const p = permissions.find((row) => row.permissionId === id);
    assert.equal(p?.label, label);
    assert.equal(p?.action, action);
    assert.equal(p?.byNameOnly, true, id + ' is given by name only');
  }
  const op = rows(authored, 'operations').find(
    (row) => row.operationId === SET_RATE,
  )!;
  assert.deepEqual(op.timeClock, {
    bindingVersion: 'time.entry/v1',
    operation: 'setRate',
    blockId: 'northstar.app:time.custom_repair_order',
    entityId: repairOrderId,
    recordReadPermission: 'northstar.app:permission.custom_repair_order_read',
    rateReadPermission: RATE_READ,
    workerEntityId: PARTY,
  });
  assert.equal((op.permission as Json).targetId, RATE_ADD);
  const definition = normalizeApplicationPackage(authored);
  assert.equal(timeClockDeclarationProblem(definition as never), null);
  assert.deepEqual(labourRateRead(definition as never, repairOrderId), {
    blockId: 'northstar.app:time.custom_repair_order',
    operationId: SET_RATE,
    rateReadPermission: RATE_READ,
    workerEntityId: PARTY,
  });
  assert.equal(labourRateRead(definition as never, deliveryId), null);
  assert.deepEqual([...payRatePermissionIds(definition)].sort(), [
    RATE_READ,
    RATE_ADD,
  ]);
});

test('no role with all permissions holds a pay-rate permission', async () => {
  const model =
    await import('../../packages/canonical-model/src/permission-by-name.js');
  const authored = labourCostAuthored(base);
  const marked = model.byNameOnlyPermissions(authored);
  for (const id of [RATE_READ, RATE_ADD]) {
    assert.ok(marked.has(id), id);
    assert.equal(
      model.selectionHolds('all', id, marked),
      false,
      'a role with all permissions holds ' + id,
    );
    assert.equal(model.selectionHolds([id], id, marked), true, id);
  }
});

test('pay rates leave the record type as it was, and marking it leaves them by name', () => {
  const authored = labourCostAuthored(base);
  const others = rows(authored, 'permissions').filter(
    (p) =>
      (p.resource as Json | undefined)?.targetId === repairOrderId &&
      p.permissionId !== RATE_READ &&
      p.permissionId !== RATE_ADD,
  );
  assert.ok(others.length >= 4);
  for (const p of others)
    assert.equal(p.byNameOnly, undefined, String(p.permissionId));
  const read = 'northstar.app:permission.custom_repair_order_read';
  const mark = (m: 'byName' | 'all') =>
    customization.CustomizationPatchSchema.parse({
      kind: 'declarePermissionByName',
      permission: read,
      mark: m,
    });
  for (const chain of [[mark('byName')]]) {
    const after = labourCostAuthored(base, [
      ...labourCostChain(base),
      ...chain,
    ]);
    for (const id of [RATE_READ, RATE_ADD])
      assert.equal(
        rows(after, 'permissions').find((p) => p.permissionId === id)
          ?.byNameOnly,
        true,
        id,
      );
    assert.equal(
      timeClockDeclarationProblem(normalizeApplicationPackage(after) as never),
      null,
    );
  }
});

test('the compiler refuses pay rates whose read any full role would hold', () => {
  const authored = labourCostAuthored(base);
  for (const id of [RATE_READ, RATE_ADD]) {
    const copy = structuredClone(authored);
    delete rows(copy, 'permissions').find((p) => p.permissionId === id)!
      .byNameOnly;
    const problem = timeClockDeclarationProblem(
      normalizeApplicationPackage(copy) as never,
    );
    assert.equal(
      problem?.rule,
      'Pay rates need one Add a pay rate on a record type with time entries, under add and read permissions given by name only.',
      'the compiler refuses a pay-rate permission a full role would hold: ' +
        id,
    );
  }
});

test('declareLabourCost is refused off a cost object with time entries, and twice', () => {
  const clock = timeClockChain(base);
  // Time entries but not a cost object.
  assert.equal(
    refusedWith([...clock, labourCostMember()]).code,
    'CUSTOMIZE_LABOUR_COST_INVALID',
  );
  // A cost object without time entries (Delivery has time; a fresh type has none).
  const plain = customization.CustomizationPatchSchema.parse({
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  assert.equal(
    refusedWith([
      plain,
      customization.CustomizationPatchSchema.parse({
        kind: 'declareLabourCost',
        entity: 'northstar.app:entity.custom_visit',
        worker: PARTY,
      }),
    ]).code,
    'CUSTOMIZE_LABOUR_COST_INVALID',
  );
  // Declared twice.
  assert.equal(
    refusedWith([...labourCostChain(base), labourCostMember()]).code,
    'CUSTOMIZE_LABOUR_COST_INVALID',
  );
  // A record type no sign-in is linked to: its rates would match no entry.
  assert.equal(
    refusedWith([
      ...clock,
      costObjectMember(),
      labourCostMember('northstar.app:entity.item'),
    ]).message,
    'Choose the record type sign-ins are linked to as workers. (northstar.app:entity.item)',
  );
  // A person type that is not a record type.
  assert.equal(
    refusedWith([
      ...clock,
      costObjectMember(),
      labourCostMember('northstar.app:entity.no_such_type'),
    ]).code,
    'CUSTOMIZE_LABOUR_COST_INVALID',
  );
});

test('declareLabourCost: the builder form and the AI drafter propose the same member', async () => {
  const prior = [...timeClockChain(base), costObjectMember()];
  const before = apply(prior);
  assert.equal(before.status, 'applied');
  const definition = normalizeApplicationPackage(
    (before as { authored: Json }).authored,
  );
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(labourCostKind, targets);
  const offer = offers.find(
    (o) => (o as { entityId: string }).entityId === repairOrderId,
  );
  assert.ok(offer, 'the builder offers Repair order');
  assert.deepEqual(
    (offer as { people: { entityId: string }[] }).people.map((p) => p.entityId),
    [PARTY],
    'people are the record type sign-ins are linked to',
  );
  assert.ok(
    !offers.some((o) => (o as { entityId: string }).entityId === deliveryId),
    'Delivery is not a cost object, so it is not offered',
  );
  const input = customization.changeKindFormInput(labourCostKind, offer, {
    worker: PARTY,
  });
  assert.deepEqual(input, {
    kind: 'declareLabourCost',
    entity: repairOrderId,
    worker: PARTY,
    // MADE-COST-1: nothing ticked, so every rate names a person, as before.
    by: [],
  });
  const [built] = customization.changeKindMembers(
    labourCostKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareLabourCost'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-labour-cost',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Value the time on repair orders at pay rates only some people may see',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.equal(
    apply([...prior, built as customization.CustomizationPatch]).status,
    'applied',
  );
});
