/**
 * PARTS-1, slice 2: the wall, without a database. What becomes of a value for a box,
 * a link or an answer that is away: of whoever sends a record (`parseMutationInput`),
 * and of a row that an engine stores by itself (`absent-row.ts`). On record types
 * that no line of the program names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { absentValueFromForm } from '../../apps/web/src/address-field.js';

import {
  absentAnswer,
  absentNamed,
  judgeAbsent,
  plainNumber,
  sameValue,
} from '../../packages/canonical-model/src/absent-values.js';
import { absentInputs } from '../../packages/canonical-model/src/parts-away.js';
import {
  profileCsv,
  readRows,
} from '../../packages/runtime/src/import-profile/plan.js';
import type { AbsentInput } from '../../packages/canonical-model/src/parts-away-schema.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { absentColumns } from '../../packages/postgres-provider/src/absent-row.js';
import { parseMutationInput } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { projectionPayload } from '../compiler/helpers.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  answer,
  box,
  fixed,
  kiteDesign,
  kitePart,
  LINK,
  MAKER,
  N,
  PARTS,
  STAND,
  without,
} from '../helpers/parts-away-world.js';

type Definition = Parameters<typeof parseMutationInput>[0];
const COMPANY = randomUUID();
const FILLED = {
  height: kitePart('Sizes', {
    boxes: () => [{ fieldId: box('weight'), fill: fixed('1') }],
  }),
  currency: kitePart('Currencies', {
    boxes: () => [{ fieldId: box('paid_in'), fill: fixed('CAD') }],
  }),
};
const design = without(
  kiteDesign(),
  PARTS.care,
  PARTS.maker,
  PARTS.gale,
  PARTS.dry,
  FILLED.height,
  FILLED.currency,
);
const compiled = compileRental(
  design as never,
  customPermissionBindings(design),
);
assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
const catalog = projectionPayload<{ operations: Definition[] }>(
  compiled,
  'northstar.compiler:projection-family.operation-catalog',
);
const storage = projectionPayload<StorageTargetPayloadV1>(
  compiled,
  'northstar.compiler:projection-family.storage-target',
);
const act = (name: string) =>
  catalog.operations.find(
    ({ operationId }) => String(operationId) === `${N}operation.${name}`,
  )!;
const create = (
  values: Record<string, unknown>,
  relations: Record<string, string> = {},
) =>
  parseMutationInput(act('custom_kite_stand_create'), {
    recordId: randomUUID(),
    legalEntityId: COMPANY,
    relations,
    values: {
      [box('name')]: 'Stand',
      [box('ground')]: answer('ground_sand'),
      ...values,
    },
  } as never);
const edit = (patch: Record<string, unknown>) =>
  parseMutationInput(act('custom_kite_stand_update'), {
    recordId: randomUUID(),
    expectedRevision: 1,
    patch,
  } as never);
const told = (name: string, part: string) => (error: Error) => {
  assert.equal(
    error.message,
    `“${name}” belongs to “${part}”, which this company does not have.`,
  );
  assert.equal(
    (error as unknown as { code: string }).code,
    'MODULE_FIELD_VALUE_NOT_ALLOWED',
  );
  return true;
};

test('a new record: what is away is filled in, and what has no filler stays empty', () => {
  const { patch, relations } = create({});
  assert.equal(patch[box('dry')], true);
  assert.equal(patch[box('weight')], '1');
  assert.equal(patch[box('paid_in')], 'CAD');
  assert.ok(!Object.hasOwn(patch, box('care')));
  assert.deepEqual(relations, {});
});

test('a new record: the filler itself is taken, in any spelling, and an empty one says nothing', () => {
  for (const values of [
    { [box('dry')]: true, [box('weight')]: '1' },
    { [box('weight')]: '1.00', [box('paid_in')]: '' },
    { [box('dry')]: null, [box('care')]: null, [box('weight')]: null },
  ]) {
    const { patch } = create(values);
    assert.equal(patch[box('dry')], true);
    assert.equal(patch[box('weight')], '1');
    assert.equal(patch[box('paid_in')], 'CAD');
    assert.ok(!Object.hasOwn(patch, box('care')));
  }
});

test('a new record: another value, a link and an answer are refused by name', () => {
  for (const [values, name, part] of [
    [{ [box('dry')]: false }, 'Dry', 'Shelter'],
    [{ [box('weight')]: '2' }, 'Weight', 'Sizes'],
    [{ [box('weight')]: '-1' }, 'Weight', 'Sizes'],
    [{ [box('paid_in')]: 'USD' }, 'Paid in', 'Currencies'],
    [{ [box('care')]: 'Keep dry' }, 'Care', 'Care'],
    [{ [box('wind')]: answer('wind_gale') }, 'Gale', 'Gales'],
  ] as const)
    assert.throws(() => create(values), told(name, part));
  assert.throws(
    () => create({}, { [LINK]: randomUUID() }),
    told('Maker', 'Makers'),
  );
  // What is there goes on as it was.
  assert.equal(
    create({ [box('wind')]: answer('wind_calm') }).patch[box('wind')],
    answer('wind_calm'),
  );
  assert.throws(
    () => create({ [`${N}field.custom_kite_stand_sail`]: 'Red' }),
    /outside its writable set/u,
  );
});

test('an edit: every value of a box that is away is refused, the filler and an empty one too', () => {
  for (const [name, value, label, part] of [
    ['dry', true, 'Dry', 'Shelter'],
    ['dry', null, 'Dry', 'Shelter'],
    ['weight', '1', 'Weight', 'Sizes'],
    ['care', '', 'Care', 'Care'],
    ['care', null, 'Care', 'Care'],
    ['wind', answer('wind_gale'), 'Gale', 'Gales'],
  ] as const)
    assert.throws(() => edit({ [box(name)]: value }), told(label, part));
  const { patch } = edit({ [box('notes')]: 'By the sea', [box('wind')]: null });
  assert.deepEqual(patch, {
    [box('notes')]: 'By the sea',
    [box('wind')]: null,
  });
});

test('without a part away nothing is added, and nothing is asked', () => {
  const whole = kiteDesign();
  const done = compileRental(whole as never, customPermissionBindings(whole));
  assert.ok(done.status === 'compiled');
  const all = projectionPayload<{ operations: Definition[] }>(
    done,
    'northstar.compiler:projection-family.operation-catalog',
  );
  const definition = all.operations.find(({ operationId }) =>
    String(operationId).endsWith(':operation.custom_kite_stand_create'),
  )!;
  const values = {
    [box('name')]: 'Stand',
    [box('dry')]: false,
    [box('ground')]: answer('ground_sand'),
    [box('wind')]: answer('wind_gale'),
  };
  const { patch } = parseMutationInput(definition, {
    recordId: randomUUID(),
    legalEntityId: COMPANY,
    relations: {},
    values,
  } as never);
  assert.deepEqual(patch, values);
  const row = { a: '8', b: null };
  const absent = absentColumns(storage, all, STAND);
  assert.equal(absent.row(row), row);
  assert.deepEqual(absent.edit([['"a"', 'USD']]), [['"a"', 'USD']]);
});

const columnOf = (name: string) =>
  storage.entities
    .find(({ entityId }) => entityId === STAND)!
    .columns.find(({ canonicalFieldId }) => canonicalFieldId === box(name))!
    .physicalName;
const held = absentColumns(storage, catalog, STAND);

test('a direct engine change refuses each absent assignment, including the fixed value', () => {
  const notes = `"${columnOf('notes')}"`;
  const weight = `"${columnOf('weight')}"`;
  assert.equal(held.changeProblem([[notes, 'By the sea']]), null);
  for (const value of ['1', '3', null]) {
    const problem = held.changeProblem([
      [notes, 'By the sea'],
      [weight, value],
    ]);
    assert.ok(problem);
    told('Weight', 'Sizes')(problem);
  }
});

test('a row of an engine: what it leaves empty is filled in, and its own spelling stays', () => {
  const [weight, paid, care, name] = [
    columnOf('weight'),
    columnOf('paid_in'),
    columnOf('care'),
    columnOf('name'),
  ];
  const made = held.row<string | null>({
    [name]: 'Stand',
    [weight]: '1.00',
    [paid]: null,
    [care]: null,
  });
  assert.deepEqual(made, {
    [name]: 'Stand',
    [weight]: '1.00',
    [paid]: 'CAD',
    [care]: null,
    [columnOf('dry')]: true,
  });
  // Whoever proves what was written asks the same of what it expects.
  assert.deepEqual(held.row(made), made);
  assert.deepEqual(
    held.cells<string | null>([
      [`"${name}"`, 'Stand'],
      [`"${paid}"`, null],
    ]),
    [
      [`"${name}"`, 'Stand'],
      [`"${paid}"`, 'CAD'],
      [`"${columnOf('dry')}"`, true],
      [`"${weight}"`, '1'],
    ],
  );
});

test('a row of an engine: another value, a link and an answer are refused by name', () => {
  for (const [name, value, label, part] of [
    ['weight', '8', 'Weight', 'Sizes'],
    ['paid_in', 'USD', 'Paid in', 'Currencies'],
    ['care', 'Keep dry', 'Care', 'Care'],
    ['dry', false, 'Dry', 'Shelter'],
    ['wind', answer('wind_gale'), 'Gale', 'Gales'],
  ] as const) {
    const column = columnOf(name);
    assert.throws(() => held.row({ [column]: value }), told(label, part));
    assert.throws(
      () => held.cells([[`"${column}"`, value]]),
      told(label, part),
    );
    assert.throws(() => held.edit([[`"${column}"`, value]]), told(label, part));
  }
  const link = storage.relations.find(({ relationId }) => relationId === LINK)!
    .relationColumn.physicalName;
  assert.throws(
    () => held.row({ [link]: randomUUID() }),
    told('Maker', 'Makers'),
  );
});

test('an engine never writes over what stands in a box that is away, the filler neither', () => {
  const notes = `"${columnOf('notes')}"`;
  assert.deepEqual(
    held.edit<string | null>([
      [notes, 'By the sea'],
      [`"${columnOf('paid_in')}"`, 'CAD'],
      [`"${columnOf('weight')}"`, null],
      [`"${columnOf('wind')}"`, answer('wind_calm')],
    ]),
    [
      [notes, 'By the sea'],
      [`"${columnOf('wind')}"`, answer('wind_calm')],
    ],
  );
});

test('an engine that does not know its release writes nothing', () => {
  for (const nothing of [undefined, null, {}, { operations: 'none' }])
    assert.throws(
      () => absentColumns(storage, nothing, STAND),
      /without the operations of its release/u,
    );
  // Nothing of this type is away.
  const row = { a: 1 };
  assert.equal(absentColumns(storage, catalog, MAKER).row(row), row);
});

test('numbers are one number in any spelling, and words are not', () => {
  assert.equal(plainNumber('1.00'), '1');
  assert.equal(plainNumber('-0.0'), '0');
  assert.equal(plainNumber('10'), '10');
  assert.equal(plainNumber('0.50'), '0.5');
  assert.equal(plainNumber('01'), '01');
  const statements = absentInputs(
    without(
      kiteDesign(),
      FILLED.height,
      kitePart('Advice', {
        boxes: () => [{ fieldId: box('care'), fill: fixed('1') }],
      }),
    ),
    STAND,
  );
  const weight = absentNamed(statements, 'Weight')!;
  const care = absentNamed(statements, 'Care')!;
  assert.ok(sameValue(weight, '1.00', '1'));
  assert.ok(!sameValue(weight, 'kg', 'piece'));
  assert.ok(!sameValue(weight, 'true', true));
  assert.ok(!sameValue(weight, 1, '1'));
  assert.deepEqual(judgeAbsent(weight, '1.00', 'new'), { write: '1' });
  assert.deepEqual(judgeAbsent(care, '1', 'new'), { write: '1' });
  assert.deepEqual(
    judgeAbsent(care, '1.00', 'new'),
    {
      refused: '“Care” belongs to “Advice”, which this company does not have.',
    },
    'text was compared as a number',
  );
  const headers = ['Care', 'Weight'];
  const read = (given: string) => {
    const rows = [[given, '1.00']];
    return readRows(
      headers,
      rows,
      profileCsv(headers, rows, 'CAD'),
      [null, null],
      [],
      new Set(),
      statements,
    ).stops;
  };
  assert.deepEqual(read('1'), []);
  assert.deepEqual(
    read('1.00'),
    [
      'Row 2 says "1.00" under "Care". “Care” belongs to “Advice”, which this company does not have. Take that column out of the file.',
    ],
    'a file compared text as a number',
  );
});

test('a form and both rows of an old editor keep every address component for the refusal', () => {
  const id = box('address');
  const one: AbsentInput = {
    fieldId: id,
    label: 'Site address',
    classification: 'INTERNAL',
    part: 'Places',
  };
  for (const prefix of ['value', 'draft:header', 'draft:line']) {
    const name = `${prefix}:${id}`;
    assert.equal(
      absentValueFromForm(one, name, { [name]: '', [`${name}.city`]: ' ' }),
      undefined,
    );
    for (const part of [
      'lines',
      'city',
      'region',
      'postalCode',
      'country',
      'latitude',
      'longitude',
    ]) {
      const sent = absentValueFromForm(one, name, {
        [name]: '',
        [`${name}.${part}`]: 'Bath',
      });
      for (const kind of ['new', 'edit'] as const)
        assert.deepEqual(
          judgeAbsent(one, sent, kind),
          {
            refused:
              '“Site address” belongs to “Places”, which this company does not have.',
          },
          'a stale page passed over an address component',
        );
    }
  }
});

test('what a file or a button calls by a name is found, a box and an answer', () => {
  const absent: readonly AbsentInput[] = [
    {
      fieldId: box('care'),
      label: 'Care',
      part: 'Tips',
      classification: 'INTERNAL',
    },
    { relationId: LINK, label: 'Maker', part: 'Makers' },
    {
      fieldId: box('wind'),
      label: 'Wind',
      part: 'Gales',
      classification: 'INTERNAL',
      options: [{ optionId: answer('wind_gale'), label: 'Gale' }],
    },
  ];
  assert.equal(absentNamed(absent, ' care ')?.part, 'Tips');
  assert.equal(absentNamed(absent, LINK)?.part, 'Makers');
  assert.equal(absentNamed(absent, 'Wind'), undefined);
  assert.equal(
    absentAnswer(absent, box('wind'), 'gale'),
    '“Gale” belongs to “Gales”, which this company does not have.',
  );
  assert.equal(absentAnswer(absent, box('wind'), 'Calm'), undefined);
  assert.equal(absentAnswer(absent, box('ground'), 'Gale'), undefined);
});
