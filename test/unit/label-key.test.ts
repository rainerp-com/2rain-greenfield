// FIELD-ID-CHOICE-1: an owner may use the same label again with another type.
// The change carries an optional key; without one it means byte for byte what
// it meant before. The authoring rule (`chooseLabelKeys`) fills the key only
// when the label's identity is taken by storage of another shape that no live
// item holds, and never chooses anything that exists physically.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  addedFieldId,
  applyCustomizationPatches,
  chooseLabelKeys,
  parseCustomizationPatch,
  type CustomizationPatch,
  type LabelKeyInput,
} from '../../packages/customization/src/index.js';

const ns = 'northstar.app';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;

type Json = Record<string, unknown>;
const list = (authored: Json, family: string) => authored[family] as Json[];

function parsed(input: unknown): CustomizationPatch {
  const outcome = parseCustomizationPatch(input);
  assert.equal(outcome.status, 'parsed', JSON.stringify(outcome));
  return (outcome as { patch: CustomizationPatch }).patch;
}

function applied(...changes: unknown[]): Json {
  const outcome = applyCustomizationPatches(base, changes.map(parsed));
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as { authored: Json }).authored;
}

const asset = {
  kind: 'addRecordType',
  label: 'Asset',
  fields: [
    { label: 'Name', type: 'text' },
    { label: 'Amount', type: 'text' },
  ],
};
const assetId = `${ns}:entity.custom_asset`;
const decimalAmount = {
  kind: 'addField',
  entity: assetId,
  field: { label: 'Amount', type: 'decimal', scale: 2 },
};

test('a change without a key means byte for byte what it meant before', () => {
  const input = {
    kind: 'addField',
    entity: `${ns}:entity.item`,
    field: { label: 'Amount', type: 'text' },
    screens: 'record',
  };
  assert.equal(canonicalize(parsed(input) as never), canonicalize(input));
  const fields = list(applied(input), 'fields');
  assert.ok(
    fields.some((f) => f.fieldId === `${ns}:field.custom_item_amount`),
    "without a key the field's identity is its label's",
  );
  assert.equal(
    addedFieldId(ns, `${ns}:entity.item`, 'amount'),
    `${ns}:field.custom_item_amount`,
  );
});

test('a key gives the field its identity; the label stays what the owner typed', () => {
  const authored = applied(
    { ...asset, fields: [{ label: 'Name', type: 'text' }] },
    {
      kind: 'changeSet',
      patches: [
        { ...decimalAmount, key: 'amount_2' },
        {
          kind: 'addField',
          entity: assetId,
          key: 'state_2',
          field: {
            label: 'State',
            type: 'choice',
            options: ['Open', 'On hold'],
          },
        },
      ],
    },
  );
  const amount = list(authored, 'fields').find(
    (f) => f.fieldId === `${ns}:field.custom_asset_amount_2`,
  );
  assert.ok(amount, 'the key gives the field its identity');
  assert.equal(amount.label, 'Amount');
  assert.equal(
    addedFieldId(ns, assetId, 'amount_2'),
    amount.fieldId,
    'the authoring rule and the apply derive the same identity',
  );
  assert.ok(
    !list(authored, 'fields').some(
      (f) => f.fieldId === `${ns}:field.custom_asset_amount`,
    ),
  );
  // Generated names follow the identity: the list column and the options.
  const text = JSON.stringify(authored);
  assert.match(text, /list_column\.custom_asset_list_amount_2"/u);
  assert.match(text, /option\.custom_asset_state_2_on_hold"/u);
  assert.doesNotMatch(text, /custom_asset_state_on_hold/u);
});

test('a key gives a record type its identity and every name generated from it', () => {
  const authored = applied({
    kind: 'addRecordType',
    label: 'Vehicle',
    key: 'vehicle_2',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Plate', type: 'number' },
    ],
  });
  const entity = list(authored, 'entities').find(
    (e) => e.entityId === `${ns}:entity.custom_vehicle_2`,
  );
  assert.ok(entity, 'the key gives the record type its identity');
  assert.ok(
    list(authored, 'fields').some(
      (f) => f.fieldId === `${ns}:field.custom_vehicle_2_plate`,
    ),
  );
  const text = JSON.stringify(authored);
  assert.match(text, /operation\.custom_vehicle_2_create"/u);
  assert.match(text, /permission\.custom_vehicle_2_/u);
  assert.doesNotMatch(text, /[.:]custom_vehicle_(?!2)/u);
  assert.equal(
    list(authored, 'modules').find((m) =>
      String(m.moduleId).endsWith('custom_vehicle_2'),
    )?.label,
    'Vehicle',
  );
});

test("a key is only the label's own identity with a number from 2 to 99", () => {
  for (const key of [
    'price_2',
    'amount_1',
    'amount_100',
    'amount',
    'amount_02',
  ])
    assert.equal(
      parseCustomizationPatch({ ...decimalAmount, key }).status,
      'invalid',
      key,
    );
  assert.equal(
    parseCustomizationPatch({ ...asset, key: 'asset_99' }).status,
    'parsed',
  );
  assert.equal(
    parseCustomizationPatch({ ...asset, key: 'vehicle_2' }).status,
    'invalid',
  );
});

test('a live field with the same label on the same record is still refused, with or without a key', () => {
  for (const change of [decimalAmount, { ...decimalAmount, key: 'amount_2' }]) {
    const outcome = applyCustomizationPatches(base, [
      parsed(asset),
      parsed(change),
    ]);
    assert.equal(outcome.status, 'refused', JSON.stringify(change));
    assert.equal(
      (outcome as { message: string }).message,
      'Asset already has a field called "Amount".',
    );
  }
});

test('the same key replays to the same identity on another base (an upgrade)', () => {
  const stored = canonicalize(parsed({ ...decimalAmount, key: 'amount_2' }));
  const upgraded = structuredClone(base);
  // A later platform release with one more first-party field.
  (upgraded.fields as Json[]).push({
    ...(upgraded.fields as Json[])[0]!,
    fieldId: `${ns}:field.platform_added_later`,
    label: 'Added later',
    orderKey: 99_999,
  });
  const ids = [base, upgraded].map((root) => {
    const outcome = applyCustomizationPatches(root, [
      parsed({ ...asset, fields: [{ label: 'Name', type: 'text' }] }),
      parsed(JSON.parse(stored)),
    ]);
    assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return list((outcome as { authored: Json }).authored, 'fields')
      .filter(
        (f) => f.label === 'Amount' && (f.entity as Json).targetId === assetId,
      )
      .map((f) => f.fieldId);
  });
  assert.deepEqual(ids[0], [`${ns}:field.custom_asset_amount_2`]);
  assert.deepEqual(ids[1], ids[0]);
});

// The rule itself, over a stated physical catalog.
const table = physicalNameFor('table', assetId);
const column = (id: string) => physicalNameFor('column', id);
const amountId = `${ns}:field.custom_asset_amount`;
const candidateAsset = {
  entityId: assetId,
  physicalTableName: table,
  columns: [
    {
      canonicalFieldId: amountId,
      physicalName: column(amountId),
      postgresqlType: 'numeric(18,2)',
    },
  ],
};
const liveAsset = { ...candidateAsset, columns: [] };
function input(
  change: unknown,
  physical: Record<string, Record<string, string>>,
  overrides: Partial<LabelKeyInput> = {},
): LabelKeyInput {
  return {
    change: parsed(change),
    namespace: ns,
    candidate: [candidateAsset] as never,
    live: [liveAsset] as never,
    declaredIds: new Set(),
    physical: new Map(
      Object.entries(physical).map(([name, columns]) => [
        name,
        new Map(Object.entries(columns)),
      ]),
    ),
    ...overrides,
  };
}

test('a label whose identity is taken by abandoned storage of another type gets the next free number', () => {
  const outcome = chooseLabelKeys(
    input(decimalAmount, { [table]: { [column(amountId)]: 'text' } }),
  );
  assert.equal(outcome.status, 'keyed');
  assert.equal(
    canonicalize((outcome as { change: CustomizationPatch }).change as never),
    canonicalize({ ...decimalAmount, key: 'amount_2' }),
  );
});

test('an abandoned item of the same shape keeps its identity', () => {
  assert.deepEqual(
    chooseLabelKeys(
      input(decimalAmount, {
        [table]: { [column(amountId)]: 'numeric(18,2)' },
      }),
    ),
    { status: 'unchanged' },
  );
});

test('a column the live release holds is never re-keyed', () => {
  assert.deepEqual(
    chooseLabelKeys(
      input(
        decimalAmount,
        { [table]: { [column(amountId)]: 'text' } },
        { live: [candidateAsset] as never },
      ),
    ),
    { status: 'unchanged' },
  );
});

test('nothing that exists physically is chosen: a numbered identity also taken is skipped', () => {
  const second = `${amountId}_2`;
  const outcome = chooseLabelKeys(
    input(decimalAmount, {
      [table]: {
        [column(amountId)]: 'text',
        [column(second)]: 'numeric(18,2)',
      },
    }),
  );
  assert.equal(outcome.status, 'keyed');
  assert.equal(
    (outcome as { change: { key?: string } }).change.key,
    'amount_3',
    'a column that exists, of any type, is never chosen as a fresh identity',
  );
  const declared = chooseLabelKeys(
    input(
      decimalAmount,
      { [table]: { [column(amountId)]: 'text' } },
      { declaredIds: new Set([second]) },
    ),
  );
  assert.equal(
    (declared as { change: { key?: string } }).change.key,
    'amount_3',
    'an identity the definition declares is never chosen',
  );
});

test('when every number is taken the owner is asked for another name', () => {
  const columns: Record<string, string> = { [column(amountId)]: 'text' };
  for (let n = 2; n <= 99; n += 1) columns[column(`${amountId}_${n}`)] = 'text';
  assert.deepEqual(
    chooseLabelKeys(input(decimalAmount, { [table]: columns })),
    {
      status: 'exhausted',
      label: 'Amount',
    },
  );
});

test('a record type whose table is taken by another shape gets a numbered identity; other members are unchanged', () => {
  const vehicleId = `${ns}:entity.custom_vehicle`;
  const plateId = `${ns}:field.custom_vehicle_plate`;
  const vehicle = {
    entityId: vehicleId,
    physicalTableName: physicalNameFor('table', vehicleId),
    columns: [
      {
        canonicalFieldId: plateId,
        physicalName: column(plateId),
        postgresqlType: 'bigint',
      },
    ],
  };
  const addVehicle = {
    kind: 'addRecordType',
    label: 'Vehicle',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Plate', type: 'number' },
    ],
  };
  const set = {
    kind: 'changeSet',
    patches: [
      addVehicle,
      { ...decimalAmount, field: { ...decimalAmount.field, label: 'Price' } },
    ],
  };
  const keyed = chooseLabelKeys(
    input(
      set,
      { [vehicle.physicalTableName]: { [column(plateId)]: 'text' } },
      { candidate: [candidateAsset, vehicle] as never },
    ),
  );
  assert.equal(keyed.status, 'keyed');
  assert.equal(
    canonicalize((keyed as { change: CustomizationPatch }).change as never),
    canonicalize({
      ...set,
      patches: [{ ...addVehicle, key: 'vehicle_2' }, set.patches[1]],
    }),
  );
  assert.deepEqual(
    chooseLabelKeys(
      input(
        set,
        { [vehicle.physicalTableName]: { [column(plateId)]: 'bigint' } },
        { candidate: [candidateAsset, vehicle] as never },
      ),
    ),
    { status: 'unchanged' },
    'a never-live table of the same shape keeps its identity (it is converged)',
  );
  const third = chooseLabelKeys(
    input(
      set,
      {
        [vehicle.physicalTableName]: { [column(plateId)]: 'text' },
        [physicalNameFor('table', `${vehicleId}_2`)]: { tenant_id: 'uuid' },
      },
      { candidate: [candidateAsset, vehicle] as never },
    ),
  );
  assert.equal(
    (third as { change: { patches: { key?: string }[] } }).change.patches[0]!
      .key,
    'vehicle_3',
    'a table that exists is never chosen as a fresh identity',
  );
});
