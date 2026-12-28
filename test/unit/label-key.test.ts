// FIELD-ID-CHOICE-1: an owner may use the same label again with another type.
// The change carries an optional key; without one it means byte for byte what
// it meant before. The authoring rule (`chooseLabelKeys`) fills the key only
// when the label's identity is taken by storage of another shape that no live
// item holds, and never chooses anything that exists physically.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { mainLinesOf } from '../../packages/canonical-model/src/main-lines.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  addedFieldId,
  applyCustomizationPatches,
  chooseLabelKeys,
  parseCustomizationPatch,
  returnedAmountProblem,
  returnedNameProblem,
  returningNames,
  storedReturning,
  withReturning,
  withReturningSentence,
  type CustomizationPatch,
  type LabelKeyInput,
} from '../../packages/customization/src/index.js';

import { pricedVisitPatch } from '../helpers/price-source-fixture.js';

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

test('nothing of another type is chosen: a numbered identity taken by another type is skipped', () => {
  const second = `${amountId}_2`;
  const outcome = chooseLabelKeys(
    input(decimalAmount, {
      [table]: {
        [column(amountId)]: 'text',
        [column(second)]: 'character varying(240)',
      },
    }),
  );
  assert.equal(outcome.status, 'keyed');
  assert.equal(
    (outcome as { change: { key?: string } }).change.key,
    'amount_3',
    'a numbered column of another type is never chosen as an identity',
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

// Review F2: a numbered column of the same type is the same identity, as the
// unnumbered one is: a lapse and a redraft, a replay after prepare and a
// second company all get the same number.
test('a numbered column of the same type is taken, as the unnumbered one is', () => {
  const physical = {
    [table]: {
      [column(amountId)]: 'text',
      [column(`${amountId}_2`)]: 'numeric(18,2)',
    },
  };
  const outcome = chooseLabelKeys(input(decimalAmount, physical));
  assert.equal(outcome.status, 'keyed');
  assert.equal(
    (outcome as { change: { key?: string } }).change.key,
    'amount_2',
    'a numbered column of the same type is shared, never skipped',
  );
  assert.deepEqual(
    chooseLabelKeys(input(decimalAmount, physical)),
    outcome,
    'the same catalog gives the same number again (replay after prepare)',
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

test('a record type whose table is taken by another shape gets a numbered identity', () => {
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
  const keyed = chooseLabelKeys(
    input(
      addVehicle,
      { [vehicle.physicalTableName]: { [column(plateId)]: 'text' } },
      { candidate: [candidateAsset, vehicle] as never },
    ),
  );
  assert.equal(keyed.status, 'keyed');
  assert.equal(
    canonicalize((keyed as { change: CustomizationPatch }).change as never),
    canonicalize({ ...addVehicle, key: 'vehicle_2' }),
  );
  assert.deepEqual(
    chooseLabelKeys(
      input(
        addVehicle,
        { [vehicle.physicalTableName]: { [column(plateId)]: 'bigint' } },
        { candidate: [candidateAsset, vehicle] as never },
      ),
    ),
    { status: 'unchanged' },
    'a never-live table of the same shape keeps its identity (it is converged)',
  );
  // A numbered table that exists is compared with the record type compiled
  // under that number (review F2).
  const secondId = `${vehicleId}_2`;
  const secondPlate = `${ns}:field.custom_vehicle_2_plate`;
  const secondTable = physicalNameFor('table', secondId);
  const physical = (secondType: string) => ({
    [vehicle.physicalTableName]: { [column(plateId)]: 'text' },
    [secondTable]: { tenant_id: 'uuid', [column(secondPlate)]: secondType },
  });
  const compiledSecond = {
    entityId: secondId,
    physicalTableName: secondTable,
    columns: [
      {
        canonicalFieldId: secondPlate,
        physicalName: column(secondPlate),
        postgresqlType: 'bigint',
      },
    ],
  };
  const ask = chooseLabelKeys(
    input(addVehicle, physical('text'), {
      candidate: [candidateAsset, vehicle] as never,
    }),
  );
  assert.equal(ask.status, 'compile', 'an existing numbered table is compiled');
  assert.equal(
    canonicalize((ask as { change: CustomizationPatch }).change as never),
    canonicalize({ ...addVehicle, key: 'vehicle_2' }),
  );
  assert.equal((ask as { entityId: string }).entityId, secondId);
  const third = chooseLabelKeys(
    input(addVehicle, physical('text'), {
      candidate: [candidateAsset, vehicle] as never,
      numbered: new Map([[secondId, compiledSecond]]) as never,
    }),
  );
  assert.equal(
    (third as { change: { key?: string } }).change.key,
    'vehicle_3',
    'a numbered table with a column of another type is never chosen',
  );
  const shared = chooseLabelKeys(
    input(addVehicle, physical('bigint'), {
      candidate: [candidateAsset, vehicle] as never,
      numbered: new Map([[secondId, compiledSecond]]) as never,
    }),
  );
  assert.equal(
    (shared as { change: { key?: string } }).change.key,
    'vehicle_2',
    'a numbered table of the same shape is taken, as the unnumbered one is',
  );
});

// Review F4: a member that needs a fresh identity in a change whose other
// members name it by its label's identity is refused with one sentence.
test('a keyed member with other members in the same change asks for two steps', () => {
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
  const taken = { [vehicle.physicalTableName]: { [column(plateId)]: 'text' } };
  const withSet = (...others: unknown[]) =>
    chooseLabelKeys(
      input({ kind: 'changeSet', patches: [addVehicle, ...others] }, taken, {
        candidate: [candidateAsset, vehicle] as never,
      }),
    );
  for (const [what, other] of [
    [
      'a field on the record type (shared by another member)',
      {
        kind: 'addField',
        entity: vehicleId,
        field: { label: 'Colour', type: 'text' },
      },
    ],
    ['another field elsewhere', decimalAmount],
  ] as const)
    assert.deepEqual(
      withSet(other),
      { status: 'twoSteps', label: 'Vehicle' },
      what,
    );
  // A keyed field in a set is refused the same way.
  assert.deepEqual(
    chooseLabelKeys(
      input(
        {
          kind: 'changeSet',
          patches: [
            decimalAmount,
            { ...decimalAmount, field: { label: 'Price', type: 'text' } },
          ],
        },
        { [table]: { [column(amountId)]: 'text' } },
      ),
    ),
    { status: 'twoSteps', label: 'Amount' },
  );
  // Nothing to key: a set is unchanged, whatever its size.
  assert.deepEqual(
    chooseLabelKeys(
      input(
        { kind: 'changeSet', patches: [addVehicle, decimalAmount] },
        {},
        {
          candidate: [candidateAsset, vehicle] as never,
        },
      ),
    ),
    { status: 'unchanged' },
  );
});

// Review F4: a priced record type with a key builds its line table and price
// rule on the key, as every other record type does.
test('a keyed priced record type builds its line table on the key', () => {
  const authored = applied({ ...pricedVisitPatch(), key: 'site_visit_2' });
  const entities = list(authored, 'entities').map((e) => String(e.entityId));
  assert.ok(
    entities.includes(`${ns}:entity.custom_site_visit_2`),
    'the priced record type follows the key',
  );
  assert.ok(
    entities.includes(`${ns}:entity.custom_site_visit_2_lines`),
    'the line table follows the key',
  );
  assert.ok(
    !JSON.stringify(authored).includes('custom_site_visit_lines'),
    'nothing is built on the unkeyed identity',
  );
});

test('EXT-FIELDS-1: an amount never comes back as another currency, wherever the owner added it', () => {
  const CAD = { kind: 'fixed', code: 'CAD' };
  const USD = { kind: 'fixed', code: 'USD' };
  const own = { kind: 'stored', fieldLabel: 'Currency' };
  const money = (label: string, currency: unknown) => ({
    label,
    type: 'money',
    currency,
  });
  const release = (...changes: unknown[]) =>
    normalizeApplicationPackage(applied(...changes));
  const live = release();
  const onCustomer = (field: unknown) => ({
    kind: 'addField',
    entity: `${ns}:entity.party`,
    field,
  });
  const onType = (currency: unknown) => ({
    kind: 'addRecordType',
    label: 'Asset',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Currency', type: 'currency' },
      money('Fee', currency),
    ],
  });
  const onLines = (currency: unknown) => ({
    kind: 'changeSet',
    patches: [
      asset,
      {
        kind: 'addLineTable',
        entity: assetId,
        label: 'Parts',
        fields: [{ label: 'Part', type: 'text' }, money('Fee', currency)],
      },
    ],
  });
  for (const made of [
    (currency: unknown) => onCustomer(money('Fee', currency)),
    onType,
    onLines,
  ]) {
    const before = [live, release(made(CAD))];
    assert.equal(
      returnedAmountProblem(live, release(made(USD)), before),
      '"Fee" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.',
      'amounts typed in CAD come back in USD',
    );
    // The same measure returns, as it always did; a new name never asks.
    assert.equal(returnedAmountProblem(live, release(made(CAD)), before), null);
    assert.equal(returnedAmountProblem(live, release(made(USD)), [live]), null);
    // A field that is live is not coming back.
    const now = release(made(CAD));
    assert.equal(returnedAmountProblem(now, now, before), null);
  }
  assert.match(
    returnedAmountProblem(live, release(onType(own)), [release(onType(CAD))]) ??
      '',
    /held amounts in CAD .* come back as amounts in the currency each record names/u,
  );
  // A plain number reads as an amount in the record's currency when billed.
  const plain = release(
    onCustomer({ label: 'Fee', type: 'decimal', scale: 2 }),
  );
  const cad = release(onCustomer(money('Fee', CAD)));
  assert.match(
    returnedAmountProblem(live, plain, [cad]) ?? '',
    /plain numbers/u,
  );
  assert.match(
    returnedAmountProblem(live, cad, [plain]) ?? '',
    /plain numbers/u,
  );
  // BATCH-265: a quantity is stored in the same column type: 85.00 h never
  // comes back as CAD 85.00, nor 85.00 kg as hours.
  const quantity = (unit: string) =>
    release(onCustomer({ label: 'Fee', type: 'quantity', scale: 2, unit }));
  assert.equal(
    returnedAmountProblem(live, cad, [quantity('h')]),
    '"Fee" held quantities in h before it was taken away, and they would come back as amounts in CAD. Choose another name.',
    'hours come back as money',
  );
  assert.equal(
    returnedAmountProblem(live, quantity('h'), [quantity('kg')]),
    '"Fee" held quantities in kg before it was taken away, and they would come back as quantities in h. Choose another name.',
    'kilograms come back as hours',
  );
  assert.equal(
    returnedAmountProblem(live, quantity('h'), [live, quantity('h')]),
    null,
  );
});

// ROLLBACK-DRIFT-2 slice 4: an ID is the letters and digits of a name, so two
// names can share one; what was kept under the first never reads as the second.
test('what comes back with old values is named once and stored beside the change', () => {
  const release = (...changes: unknown[]) =>
    normalizeApplicationPackage(applied(...changes));
  const field = (label: string, more: object = { type: 'text' }) => ({
    kind: 'addField',
    entity: `${ns}:entity.party`,
    field: { label, ...more },
  });
  const grade = (...options: string[]) =>
    field('Grade', { type: 'choice', options });
  const type = {
    kind: 'addRecordType',
    label: 'Plate',
    fields: [{ label: 'Name', type: 'text' }],
  };
  const live = release();
  assert.deepEqual(
    returningNames(live, release(type, field('Memo'), field('New')), [
      live,
      release(type, field('Memo')),
    ]),
    ['“Plate”', '“Memo” on Party'],
  );
  assert.deepEqual(
    returningNames(release(grade('A')), release(grade('A', 'B', 'C')), [
      release(grade('A', 'B')),
    ]),
    ['“B” in “Grade”'],
  );
  // What is live is not coming back, and a new name never was here.
  const now = release(field('Memo'));
  assert.deepEqual(returningNames(now, now, [now]), []);
  assert.deepEqual(returningNames(live, now, [live]), []);

  // Stored beside the change; the change itself reads as it was sent.
  const change = field('Memo');
  const stored = withReturning(change, ['“Memo” on Party']);
  assert.deepEqual(storedReturning(stored), ['“Memo” on Party']);
  assert.equal(withReturning(change, []), change);
  assert.deepEqual(
    parseCustomizationPatch(stored),
    parseCustomizationPatch(change),
  );
  assert.equal(
    withReturningSentence('Text', storedReturning(stored)),
    'Text\n\nWhat was typed before comes back, because this was here and was taken away: “Memo” on Party.',
  );
});

test('a field, a choice or a stage never comes back under another name', () => {
  const release = (...changes: unknown[]) =>
    normalizeApplicationPackage(applied(...changes));
  const grade = (...options: string[]) => ({
    kind: 'addField',
    entity: `${ns}:entity.party`,
    field: { label: 'Grade', type: 'choice', options },
  });
  const text = (label: string) => ({
    kind: 'addField',
    entity: `${ns}:entity.party`,
    field: { label, type: 'text' },
  });
  const plate = (...states: string[]) => ({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Plate',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'declareLifecycle',
        entity: `${ns}:entity.custom_plate`,
        initial: 'Open',
        states: ['Open', ...states].map((label) => ({ label })),
        transitions: states.map((label) => ({
          label: `To ${label.replaceAll(/[^A-Z0-9]/giu, '')}`,
          from: 'Open',
          to: label,
        })),
      },
    ],
  });
  const live = release();
  const asked = (now: unknown, ...before: unknown[]) =>
    returnedNameProblem(
      live,
      release(now),
      before.map((one) => release(one)),
    );
  assert.equal(
    asked(grade('A+', 'B'), grade('A-', 'B')),
    'Records kept with "A-" in "Grade", from before that was taken away, would read "A+". Choose another name for it.',
    'a choice kept as A- reads A+',
  );
  assert.equal(
    asked(text('Weight +'), text('Weight -')),
    '"Weight +" would show what was typed in "Weight -" before that was taken away. Choose another name.',
    'what was typed in one field shows under another name',
  );
  assert.match(
    asked(plate('Held!'), plate('Held?')) ?? '',
    /^Records kept with "Held\?" .* would read "Held!"/u,
  );
  // A choice added to a list that is live.
  assert.match(
    returnedNameProblem(release(grade('B')), release(grade('B', 'A+')), [
      release(grade('B', 'A-')),
    ]) ?? '',
    /would read "A\+"/u,
  );
  // The same name returns, however its words are joined; a new one never asks.
  assert.equal(asked(grade('On hold', 'B'), grade('on-hold', 'B')), null);
  assert.equal(asked(text('Weight +'), text('Weight +')), null);
  assert.equal(asked(text('Weight +')), null);
  // A word of ours that we changed since (the ID stays) is no other field.
  const reworded = structuredClone(release(text('Weight'))) as {
    fields: { label: string }[];
  };
  reworded.fields.find((field) => field.label === 'Weight')!.label = 'Mass';
  assert.equal(
    returnedNameProblem(live, release(text('Weight')), [reworded]),
    null,
  );
  // Renamed while it was live: either name returns.
  assert.equal(
    asked(grade('A+', 'B'), grade('A+', 'B'), grade('A-', 'B')),
    null,
  );
});

// ROLLBACK-DRIFT-2 (code review): the first lines of a record type have the ID
// <type>_lines whatever their name. Lines taken back never return as others,
// and never keep others from going live.
const part = { label: 'Description', type: 'text' };
const linesOf = (label: string, fields: object[] = [part]) => ({
  kind: 'addLineTable',
  entity: assetId,
  label,
  fields,
});
const lineIds = (authored: Json) =>
  list(authored, 'relations')
    .filter((r) => r.ownership === 'parentScopedChild')
    .map((r) => String((r.sourceEntity as Json).targetId))
    .filter((id) => id.startsWith(`${assetId}_`));

test('lines without a key keep their ID; a stored key is their ID, on every base', () => {
  const plain = linesOf('Parts');
  assert.equal(canonicalize(parsed(plain) as never), canonicalize(plain));
  assert.deepEqual(lineIds(applied(asset, plain)), [`${assetId}_lines`]);
  assert.deepEqual(lineIds(applied(asset, plain, linesOf('Labour'))), [
    `${assetId}_lines`,
    `${assetId}_labour`,
  ]);
  const keyed = { ...linesOf('Labour'), key: 'labour' };
  const authored = applied(asset, keyed);
  assert.deepEqual(lineIds(authored), [`${assetId}_labour`]);
  assert.equal(mainLinesOf(authored, assetId), `${assetId}_labour`);
  const text = JSON.stringify(authored);
  assert.match(text, /field\.custom_asset_labour_description"/u);
  assert.match(text, /operation\.custom_asset_labour_create"/u);
  assert.doesNotMatch(text, /custom_asset_lines/u);
  // Lines added after them are further lines, and a link can start at a line.
  const more = applied(asset, keyed, linesOf('Parts'), {
    kind: 'addLink',
    entity: `${assetId}_labour`,
    label: 'Item',
    target: `${ns}:entity.item`,
  });
  assert.deepEqual(lineIds(more), [`${assetId}_labour`, `${assetId}_parts`]);
  assert.equal(mainLinesOf(more, assetId), `${assetId}_labour`);
  assert.equal(
    mainLinesOf(applied(asset, plain, linesOf('Labour')), assetId),
    `${assetId}_lines`,
  );
  // Later lines that are given the usual ID do not take the first ones' place.
  const later = applied(asset, keyed, linesOf('Lines'));
  assert.deepEqual(lineIds(later), [`${assetId}_labour`, `${assetId}_lines`]);
  assert.equal(mainLinesOf(later, assetId), `${assetId}_labour`);
  for (const key of ['parts', 'labour_1', 'labour_100', 'lines', 'Labour'])
    assert.equal(
      parseCustomizationPatch({ ...linesOf('Labour'), key }).status,
      'invalid',
      key,
    );
  assert.equal(
    parseCustomizationPatch({ ...linesOf('Labour'), key: 'labour_2' }).status,
    'parsed',
  );
});

test('new lines get an ID of their own name when other lines had <type>_lines', () => {
  const usual = `${assetId}_lines`;
  const own = (key: string) => `${assetId}_${key}`;
  const tableOf = (id: string) => physicalNameFor('table', id);
  const columns = (...names: string[]) =>
    names.map((name) => ({
      name,
      postgresqlType: 'text',
      nullable: name !== 'id',
    }));
  const wanted = columns('id', 'description');
  const compiled = (id: string) => ({
    entityId: id,
    physicalTableName: tableOf(id),
    columns: [],
  });
  const ask = (
    change: unknown,
    tables: Record<string, string[]>,
    facts: {
      earlier?: Record<string, string[]>;
      used?: string[];
      required?: Record<string, string[]>;
      expected?: string[];
      headers?: string[];
    } = {},
    candidates = [usual],
  ) =>
    chooseLabelKeys(
      input(
        change,
        Object.fromEntries(
          Object.entries(tables).map(([id, names]) => [
            tableOf(id),
            Object.fromEntries(names.map((name) => [name, 'text'])),
          ]),
        ),
        {
          candidate: candidates.map(compiled) as never,
          live: [liveAsset] as never,
          lines: {
            headers: new Set(facts.headers),
            expected: new Map(
              [usual, ...(facts.expected ?? [])].map((id) => [id, wanted]),
            ),
            required: new Map(
              Object.entries(facts.required ?? {}).map(([id, names]) => [
                tableOf(id),
                new Set(names),
              ]),
            ),
            used: new Set((facts.used ?? []).map(tableOf)),
            earlier: new Map(Object.entries(facts.earlier ?? {})),
          },
        },
      ),
    );
  const keyOf = (outcome: unknown) =>
    (outcome as { change?: { key?: string } }).change?.key;
  const same = { [usual]: ['id', 'description'] };
  const labour = linesOf('Labour');

  assert.deepEqual(ask(labour, {}), { status: 'unchanged' });
  assert.deepEqual(
    ask(labour, same),
    { status: 'unchanged' },
    'lines of the same shape in another company are the same table',
  );
  assert.deepEqual(
    ask(labour, same, { earlier: { [usual]: ['labour'] } }),
    { status: 'unchanged' },
    'the same lines return',
  );
  assert.equal(
    keyOf(ask(labour, same, { earlier: { [usual]: ['Parts'] } })),
    'labour',
    'lines typed as Parts come back as Labour',
  );
  assert.equal(
    keyOf(ask(labour, { [usual]: ['id', 'price'] })),
    'labour',
    'lines of another shape can never go live',
  );
  const taller = { [usual]: ['id', 'description', 'price'] };
  assert.deepEqual(ask(labour, taller, { required: { [usual]: ['id'] } }), {
    status: 'unchanged',
  });
  assert.equal(
    keyOf(ask(labour, taller, { required: { [usual]: ['id', 'price'] } })),
    'labour',
    'a column that may not be empty would refuse every new line',
  );

  // Its own name was taken too: by others, or by lines of another shape.
  const parts = {
    earlier: { [usual]: ['Parts'], [own('labour')]: ['Labour'] },
  };
  const twice = { ...same, [own('labour')]: ['id', 'task'] };
  const compile = ask(labour, twice, parts);
  assert.equal(compile.status, 'compile');
  assert.equal((compile as { entityId: string }).entityId, own('labour'));
  assert.equal(
    keyOf(ask(labour, twice, { ...parts, expected: [own('labour')] })),
    'labour_2',
  );
  assert.equal(
    keyOf(
      ask(
        labour,
        { ...same, [own('labour')]: ['id', 'description'] },
        { ...parts, expected: [own('labour')] },
      ),
    ),
    'labour',
    'the same lines return under the ID they got',
  );
  // The name "Lines" gives the taken ID again; a script without Latin letters
  // gives one ID to every name.
  assert.equal(
    keyOf(ask(linesOf('Lines'), same, { earlier: { [usual]: ['Parts'] } })),
    'lines_2',
  );
  assert.equal(
    keyOf(
      ask(
        linesOf('\u0420\u0430\u0431\u043e\u0442\u0430'),
        { ...same, [own('field')]: ['id', 'description'] },
        {
          earlier: {
            [usual]: ['Parts'],
            [own('field')]: ['\u0414\u0435\u0442\u0430\u043b\u0438'],
          },
        },
      ),
    ),
    'field_2',
  );

  // Only the first lines of a type have that ID.
  assert.deepEqual(
    ask(labour, same, { headers: [assetId], earlier: { [usual]: ['Parts'] } }, [
      own('labour'),
    ]),
    { status: 'unchanged' },
  );
  const both = {
    kind: 'changeSet',
    patches: [labour, linesOf('Parts')],
  };
  assert.deepEqual(
    (
      ask(both, same, { earlier: { [usual]: ['Old'] } }) as {
        change: { patches: { key?: string }[] };
      }
    ).change.patches.map((one) => one.key),
    ['labour', undefined],
  );

  // Another part of the change names the lines: refused in words that help.
  const named = {
    kind: 'changeSet',
    patches: [
      labour,
      {
        kind: 'addLink',
        entity: usual,
        label: 'Item',
        target: `${ns}:entity.item`,
      },
    ],
  };
  const refused = { status: 'linesTwoSteps', label: 'Labour' };
  assert.deepEqual(
    ask(named, same, { earlier: { [usual]: ['Parts'] } }),
    refused,
  );
  assert.deepEqual(ask(named, { [usual]: ['id'] }, { used: [usual] }), refused);
  assert.deepEqual(
    ask(named, { [usual]: ['id'] }),
    { status: 'unchanged' },
    'empty lines that were never live are brought up to date, as before',
  );
});

test('a record type or its lines never come back under another name', () => {
  const release = (...changes: unknown[]) =>
    normalizeApplicationPackage(applied(...changes));
  const type = (label: string) => ({ ...asset, label });
  assert.equal(
    returnedNameProblem(release(), release(type('Grade A+')), [
      release(type('Grade A-')),
    ]),
    '"Grade A+" would show the records of "Grade A-" from before that was taken away. Choose another name.',
    'records of one type are listed in another',
  );
  assert.equal(
    returnedNameProblem(release(), release(type('Grade A+')), [
      release(type('grade a+')),
    ]),
    null,
  );
  const live = release(asset);
  const lines = (...changes: object[]) => release(asset, ...changes);
  // A change saved before the other lines were live carries no key.
  assert.equal(
    returnedNameProblem(live, lines(linesOf('Labour')), [
      lines(linesOf('Parts')),
    ]),
    '"Labour" would show the lines of "Parts" from before those were taken away. Make this change again: the new lines are then kept apart.',
    'lines typed as Parts read Labour',
  );
  assert.equal(
    returnedNameProblem(live, lines({ ...linesOf('Labour'), key: 'labour' }), [
      lines(linesOf('Parts')),
    ]),
    null,
  );
  assert.equal(
    returnedNameProblem(release(), release(asset, linesOf('Labour')), [
      release(asset, linesOf('Parts')),
    ]),
    '"Labour" would show the lines of "Parts" from before those were taken away. Give "Asset" another name.',
  );
  const further = lines(linesOf('Parts'));
  assert.equal(
    returnedNameProblem(further, lines(linesOf('Parts'), linesOf('Class A+')), [
      lines(linesOf('Parts'), linesOf('Class A-')),
    ]),
    '"Class A+" would show the lines of "Class A-" from before those were taken away. Choose another name.',
  );
});
