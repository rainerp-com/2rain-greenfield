/**
 * PARTS-1: each place where a box, a link or an answer may be named, one by one;
 * what may be written for a box that is away; and the closed lists of who stores a
 * record past the one wall and of who reads the design of a stored release.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { checkedSetUp } from '../../packages/canonical-model/src/config-told.js';
import {
  engineParts,
  registerEnginePart,
} from '../../packages/canonical-model/src/engine-parts.js';
import type { FieldValueContract } from '../../packages/canonical-model/src/field-value.js';
import {
  designInUse,
  partsAwayProblem,
  stillNamed,
} from '../../packages/canonical-model/src/parts-away.js';
import {
  HELD_TO_IT,
  ROW_WRITERS,
  writersOf,
  type RowWriterKey,
} from '../../packages/canonical-model/src/row-writers.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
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

type Row = Record<string, unknown>;
const J = JSON.stringify;
const GONE = 'made.up:thing.gone';
const STAYS = 'made.up:thing.stays';

/** A design with one thing at this place, and beside it in the list nearest to it
 * the same row about another thing. */
function at(path: string, id: string): Row {
  const keys = path.split('.');
  const build = (index: number, thing: string): unknown => {
    if (index === keys.length) return thing;
    const key = keys[index]!;
    const name = key.replace(/(?:\[\])+$/u, '');
    const inner = build(index + 1, thing);
    const last = !keys.slice(index + 1).some((one) => one.endsWith('[]'));
    return {
      [name]: key.endsWith('[]')
        ? last && thing === id
          ? [inner, build(index + 1, STAYS)]
          : [inner]
        : inner,
    };
  };
  // `build` wraps from the inside: a list holds rows, or the thing itself.
  const unwrap = (value: unknown): unknown => {
    if (Array.isArray(value))
      return value.map((one) =>
        typeof one === 'object' && one !== null && !Array.isArray(one)
          ? unwrap(one)
          : one,
      );
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [key, unwrap(one)]),
    );
  };
  return {
    label: 'A kite shop',
    ...(unwrap(build(0, id)) as Row),
    partsAway: [
      {
        partId: 'made.up:part.x',
        label: 'X',
        boxes: [{ fieldId: GONE, entityId: STAND }],
        choices: [],
      },
    ],
  };
}

for (const path of [
  'fields[].fieldId',
  'relations[].relationId',
  'fields[].fieldType.options[].optionId',
  'dateTimeFields[].fieldId',
  'logicalFields[].fieldId',
  'createOnlyFields[].fieldId',
  'entities[].reportSource.amounts[].fieldId',
  'entities[].reportSource.dates[].fieldId',
  'queries[].selections[].field.targetId',
  'surfaces[].list.columns[].field',
  'surfaces[].list.columns[].statusRoles[].value',
  'surfaces[].list.filters[].field',
  'surfaces[].list.filters[].options[].value',
  'surfaces[].list.views[].filters[].field',
  'surfaces[].list.views[].filters[].value',
  'surfaces[].list.views[].linked[].relation',
  'surfaces[].list.views[].linked[].values[]',
  'surfaces[].list.views[].before.field',
  'surfaces[].list.views[].conditions.where.terms[].left.fieldId',
  'surfaces[].list.views[].totals[]',
  'surfaces[].form.fields[].fieldId',
  'surfaces[].form.references[].field',
  'surfaces[].form.omit[]',
  'surfaces[].composition.fields[].field',
  'surfaces[].composition.children[].columns[].field',
  'surfaces[].composition.children[].sort[].fieldId',
  'surfaces[].composition.actions[].navigate.record.field',
  'surfaces[].documentEditor.headerFields[].fieldId',
  'surfaces[].documentEditor.lineFields[].fieldId',
  'surfaces[].documentEditor.lineRelations[].fieldId',
  'surfaces[].documentEditor.lineFields[].reference.detailFieldIds[]',
  'catalogPricing.item.detailFieldIds[]',
  'recordCopies[].along[]',
  'surfaces[].layouts[].body.sections[].fields[].id',
])
  test(`it goes with ${path}`, () => {
    const design = at(path, GONE);
    assert.ok(J(design).includes(STAYS), 'the row beside it');
    assert.deepEqual(stillNamed(design), []);
    const used = { ...designInUse(design), partsAway: null };
    assert.ok(!J(used).includes(GONE), J(used));
    // A read of two boxes loses one, a saved list narrowed by two goes whole.
    if (!/views\[\]\.(?:filters|linked|conditions)/u.test(path))
      assert.ok(J(used).includes(STAYS), J(used));
  });

for (const path of [
  // What limits something else by the box, or is worked out from it.
  'roleReads[].ownRelationId',
  'fields[].tellsFieldId',
  'recordTrees[].links[]',
  'stateMachines[].transitions[].conditions[].fieldId',
  'stateMachines[].transitions[].approval.steps[].relationId',
  'operations[].precondition.field.targetId',
  'operations[].effect.relationId',
  'operations[].openItem.amountFieldId',
  'resolvedValues[].fieldId',
  'resolvedValues[].sourceFieldId',
  'derivedDecimals[].fieldId',
  'calculatedDisplayFields[].expression.fieldId',
  // What is kept of it, or shown to people outside.
  'erasings[].parts[].fieldId',
  'outsideViews[].parts[].fieldId',
  'outsideForms[].fields[].fieldId',
  'documentTemplateRevisions[].layout[].fieldId',
  'logicBlocks[].looksUp.reads[].columns[].of',
  'workflows[].trigger.fieldId',
  'surfaces[].report.body.dimensions[].fieldId',
  'surfaces[].popupActions[].inputs[].binding',
  'surfaces[].list.defaultSort[].field',
  // What nobody has ruled on.
  'somethingNew[].fieldId',
])
  test(`it is still needed by ${path}`, () => {
    const design = at(path, GONE);
    const [still, ...more] = stillNamed(design);
    assert.equal(still?.id, GONE);
    assert.deepEqual(more, []);
    assert.ok(still.where.length > 0);
  });

test('a page that shows a column of it by the column own name loses that too, and no other page', () => {
  const page = (field: string) => ({
    label: 'Kite stand',
    composition: {
      fields: [
        { columnId: 'made.up:column.a', field },
        { columnId: 'made.up:column.b', field: STAYS },
      ],
      presentation: {
        header: {
          title: 'made.up:column.b',
          subtitle: [],
          facts: ['made.up:column.a'],
        },
        blocks: [{ label: 'Where', columns: ['made.up:column.a'] }],
      },
    },
  });
  const { surfaces } = designInUse({
    ...at('fields[].fieldId', GONE),
    surfaces: [page(GONE), page(STAYS)],
  }) as unknown as { surfaces: ReturnType<typeof page>[] };
  const [gone, other] = surfaces;
  assert.deepEqual(gone!.composition.presentation.header.facts, []);
  assert.deepEqual(gone!.composition.presentation.blocks, []);
  // Another page calls another column the same.
  assert.deepEqual(other, page(STAYS));
  const titled = page(GONE);
  titled.composition.presentation.header.title = 'made.up:column.a';
  assert.equal(
    stillNamed({ ...at('fields[].fieldId', GONE), surfaces: [titled] })[0]
      ?.where,
    'Kite stand',
  );
});

test('a read that finds a record by it is retired, and what asks that read is looked at', () => {
  const read = {
    queryId: 'made.up:query.by_care',
    lifecycle: 'active',
    selections: [{ field: { targetId: STAYS } }, { field: { targetId: GONE } }],
    resolveMatchKeys: [{ field: { targetId: GONE } }],
  };
  const design = { ...at('fields[].fieldId', GONE), queries: [read] };
  const [used] = (designInUse(design) as unknown as { queries: Row[] }).queries;
  assert.equal(used!.lifecycle, 'retired');
  assert.deepEqual(used!.selections, [{ field: { targetId: STAYS } }]);
  assert.deepEqual(stillNamed(design), []);
  const [still] = stillNamed({
    ...design,
    surfaces: [
      { label: 'Finder', dataSource: { targetId: 'made.up:query.by_care' } },
    ],
  });
  assert.equal(still?.where, 'Finder');
});

test('a list that must have something in it still needs the last of it', () => {
  const only = (rows: Row) =>
    stillNamed({ ...at('fields[].fieldId', GONE), ...rows });
  assert.deepEqual(
    only({
      surfaces: [{ label: 'Stands', list: { columns: [{ field: GONE }] } }],
    }).map(({ where }) => where),
    ['Stands'],
  );
  assert.equal(
    only({ recordCopies: [{ label: 'Another stand', along: [GONE] }] }).length,
    1,
  );
});

const design = kiteDesign();
const compiled = compileRental(
  design as never,
  customPermissionBindings(design),
);
assert.ok(compiled.status === 'compiled');
const contracts = new Map(
  projectionPayload<{ operations: { inputContract?: { fields: Row[] } }[] }>(
    compiled,
    'northstar.compiler:projection-family.operation-catalog',
  ).operations.flatMap(({ inputContract }) =>
    (inputContract?.fields ?? []).map((one) => [String(one.fieldId), one]),
  ),
);
const problem = (one: unknown) =>
  partsAwayProblem(
    one,
    (id) => contracts.get(id) as FieldValueContract | undefined,
  )?.rule ?? null;
const filled = (name: string, value: string | boolean, from: Row = design) =>
  problem(
    without(
      from,
      kitePart('Extras', {
        boxes: () => [{ fieldId: box(name), fill: fixed(value) }],
      }),
    ),
  );

for (const [name, right, wrong] of [
  ['care', ['Not asked', '1.00'], ['x'.repeat(241), true]],
  ['notes', ['Anything at all'], [false]],
  ['dry', [true, false], ['false', 'true', '1']],
  ['height', ['0', '-12'], ['heavy', '1.5', '01', '+1', true]],
  ['weight', ['1', '1.25', '-0.5'], ['1.00', '1.255', 'heavy', '1e3']],
  ['price', ['9.95'], ['9.950', '9.955', 'CAD 9']],
  [
    'opened',
    ['2026-12-31'],
    ['2026-02-30', '31 December', '2026-12-31T00:00:00Z'],
  ],
  ['paid_in', ['CAD'], ['cad', 'Euro']],
  ['wind', [answer('wind_calm')], ['Calm', answer('ground_sand')]],
] as const)
  test(`what is written for “${name}” is a value it can have`, () => {
    for (const value of right)
      assert.equal(filled(name, value), null, String(value));
    for (const value of wrong)
      assert.match(
        filled(name, value) ?? 'it was taken',
        /which would be written for it, is no value it can have\.$/u,
        String(value),
      );
  });

test('the compiler asks it, in words', () => {
  const wrong = without(
    design,
    kitePart('Shelter', {
      boxes: () => [{ fieldId: box('dry'), fill: fixed('false') }],
    }),
  );
  const done = compileRental(wrong as never, customPermissionBindings(wrong));
  assert.ok(done.status !== 'compiled');
  assert.deepEqual(
    done.diagnostics.map(({ rule, path }) => [path, rule]),
    [
      [
        '$.partsAway',
        '“Dry” cannot be put away with “Shelter”: “false”, which would be written for it, is no value it can have.',
      ],
    ],
  );
});

const changed = (section: string, key: string, id: string, more: Row): Row => ({
  ...design,
  [section]: (design[section] as Row[]).map((one) =>
    one[key] === id ? { ...one, ...more } : one,
  ),
});
test('a must, a value that stands once and a number of the program are said by name', () => {
  const dry = kitePart('Shelter', { boxes: () => [{ fieldId: box('dry') }] });
  assert.match(
    problem(without(design, dry))!,
    /“Dry”.*does not say with what/u,
  );
  assert.equal(problem(without(design, PARTS.dry)), null);
  assert.match(
    problem(
      without(
        changed('relations', 'relationId', LINK, { required: true }),
        PARTS.maker,
      ),
    )!,
    /“Maker”.*a record nobody chose/u,
  );
  assert.match(
    problem(
      without(
        changed('relations', 'relationId', LINK, {
          ownership: 'parentScopedChild',
        }),
        PARTS.maker,
      ),
    )!,
    /which record a line stands under/u,
  );
  assert.match(
    filled(
      'care',
      'Dry',
      changed('fields', 'fieldId', box('care'), {
        businessKey: 'tenantEnvironmentCaseInsensitiveUnique',
      }),
    )!,
    /may stand only once/u,
  );
  assert.match(
    filled(
      'care',
      'Dry',
      changed('fields', 'fieldId', box('care'), { numbering: {} }),
    )!,
    /numbers it by itself/u,
  );
});

test('a live map lookup still needs its address', () => {
  const fieldId = box('address');
  const withAddress = kiteDesign([
    {
      kind: 'addAddressField',
      schemaVersion: 'v6',
      entity: STAND,
      fieldId,
      label: 'Site address',
      required: false,
    },
  ]);
  const places = kitePart('Places', { boxes: () => [{ fieldId }] });
  assert.match(
    problem(without(withAddress, places))!,
    /“an address looked up on a map” still needs something of it .*connectorBindings\[\]\.fieldId/u,
  );
});

test('answers: one that is away is written nowhere, and a must keeps one', () => {
  const calm = kitePart('Winds', {
    boxes: () => [{ fieldId: box('wind'), fill: fixed(answer('wind_gale')) }],
  });
  assert.equal(problem(without(design, calm)), null);
  assert.match(
    problem(without(design, calm, PARTS.gale))!,
    /no value it can have/u,
  );
  const ground = (...names: string[]) =>
    kitePart('Grounds', {
      choices: () =>
        names.map((name) => ({
          fieldId: box('ground'),
          optionId: answer(`ground_${name}`),
        })),
    });
  assert.equal(problem(without(design, ground('sand'))), null);
  assert.match(
    problem(without(design, ground('sand', 'grass')))!,
    /“Ground” must be answered, and no answer would be left/u,
  );
});

test('a box is of one part, and one of this design', () => {
  const twice = kitePart('Advice', {
    boxes: () => [{ fieldId: box('care') }],
  });
  assert.match(
    problem(without(design, twice, PARTS.care))!,
    /“Care” cannot be put away with “Care”: it is of “Advice” already/u,
  );
  const away = without(design, PARTS.care);
  assert.match(
    problem({
      ...away,
      partsAway: [
        {
          ...away.partsAway[0]!,
          boxes: [{ fieldId: box('sail'), entityId: STAND }],
        },
      ],
    })!,
    /no such box/u,
  );
});

test('what an engine writes past the wall stays until that engine asks', () => {
  // The unit of an item and of the lines of slips and counts: their engines hold
  // what they write to the filler, so it may go.
  const units = (value: string) =>
    kitePart('Units', {
      boxes: () =>
        [
          'item_base_unit',
          'inventory_transaction_line_unit_id',
          'stock_count_line_unit_id',
        ].map((name) => ({ fieldId: `${N}field.${name}`, fill: fixed(value) })),
    });
  assert.equal(problem(without(design, units('piece'))), null);
  // Hide the dependent units too so their required source stays out of this check.
  assert.match(
    problem(without(design, units('   '))) ?? 'accepted blank unit',
    /“Base unit”.*is no value it can have/u,
  );
  const baseAlone = kitePart('Units', {
    boxes: () => [
      { fieldId: `${N}field.item_base_unit`, fill: fixed('piece') },
    ],
  });
  assert.match(
    problem(without(design, baseAlone))!,
    /“Unit” still needs something of it .*presentation\.sourceFieldId/u,
  );
  assert.deepEqual(writersOf(design, STAND), []);
  assert.deepEqual(writersOf(design, MAKER), []);
  assert.deepEqual(writersOf(design, `${N}entity.item`), []);
  // What the program alone writes, and the company.
  for (const name of [
    'posted_stock_balance',
    'inventory_movement',
    'legal_entity',
  ])
    assert.ok(
      writersOf(design, `${N}entity.${name}`).includes('The program itself'),
      name,
    );
  // An engine nobody ruled on is held to write what it acts on; one that is known
  // to pass the wall, as the clock does, is not.
  const acts = (capability: string) => ({
    ...design,
    operations: [
      ...(design.operations as Row[]),
      {
        effect: {
          kind: 'registeredCapabilityEffect',
          capability: { targetId: capability },
        },
        readBack: { targetId: `${N}query.custom_kite_stand_get` },
      },
    ],
  });
  assert.deepEqual(writersOf(acts('made.up:capability.fly'), STAND), [
    'An engine that nobody has ruled on',
  ]);
  assert.match(
    problem(without(acts('made.up:capability.fly'), PARTS.care)) ?? 'accepted',
    /An engine that nobody has ruled on also writes such records, and does not leave a box out yet/u,
  );
  assert.deepEqual(
    writersOf(acts('northstar.inventory:capability.posting'), STAND),
    [],
  );
  assert.equal(
    writersOf(acts('northstar.time:capability.entries'), STAND).length,
    0,
  );
  // An engine that works with a company's own type writes that type.
  const own = {
    ...design,
    openItems: [{ entityId: STAND }],
    relations: [
      ...(design.relations as Row[]),
      {
        ownership: 'parentScopedChild',
        sourceEntity: { targetId: MAKER },
        targetEntity: { targetId: STAND },
      },
    ],
  };
  const bills = ROW_WRITERS.openAmounts.types(own);
  assert.ok(bills.has(STAND) && bills.has(MAKER));
  assert.deepEqual([...writersOf(own, STAND), ...writersOf(own, MAKER)], []);
  assert.equal(problem(without(own, PARTS.care)), null);
});

test('no part with a box or an answer is registered, and one with nothing is refused', () => {
  assert.deepEqual(
    engineParts().filter(({ boxes, choices }) => boxes ?? choices),
    [],
  );
  assert.throws(
    () => registerEnginePart(kitePart('Nothing', {})),
    /has nothing in it/u,
  );
});

const PROVIDER = 'packages/postgres-provider/src';
const sources = (folder: string) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => [name, readFileSync(join(folder, name), 'utf8')] as const);
/** A row of a record type is stored in a table the release names. */
const STORES =
  /INSERT INTO (?:\$\{(?!PREPARATION_ROW_TABLES)|north_star_module\.|%s AS balance)|(?<!function )\bwriteRows\(\n?\s*client,/gu;
/** Every such statement, by who makes it. Those that a person could be asked for
 * hold each row to what is not there. */
const STATEMENTS: Readonly<
  Record<RowWriterKey, Readonly<Record<string, number>>>
> = {
  engineActs: {
    // The slip beside a document, with its lines.
    'inventory-posting-service.ts': 2,
    'line-stock-hold.ts': 1,
    'settlement-capability-executor.ts': 1,
    'stock-count-route.ts': 1,
  },
  // A slip and a return, each with its lines.
  madeFromARecord: { 'line-stock-draft.ts': 4 },
  openAmounts: { 'open-item-capability-executor.ts': 3 },
  anotherEngine: {},
  // Movements, balances and sums; the first company, and up to when its stock is
  // closed.
  theProgram: {
    'fulfillment-lifecycle.ts': 1,
    'fulfillment-projections.ts': 1,
    'goods-receipt.ts': 1,
    'inventory-posting-service.ts': 2,
    'module-storage-materializer.ts': 4,
    'received-quantity-projection.ts': 1,
  },
};
test('whoever stores a record by an INSERT of its own stands on the closed list', () => {
  const found = new Map(
    sources(PROVIDER).flatMap(([name, text]) => {
      const count = [...text.matchAll(STORES)].length;
      return count ? [[name, count] as const] : [];
    }),
  );
  // The one wall itself, and the statement the engines share.
  assert.equal(found.get('module-runtime-interpreter.ts'), 1);
  assert.equal(found.get('posting-rows.ts'), 1);
  found.delete('module-runtime-interpreter.ts');
  found.delete('posting-rows.ts');
  const listed = new Map<string, number>();
  // Each of these holds its rows; a new engine is looked at before it stands here.
  assert.deepEqual([...HELD_TO_IT].sort(), [
    'northstar.inventory',
    'northstar.openitem',
    'northstar.purchasing',
    'northstar.returns',
    'northstar.sales',
    'northstar.settlement',
  ]);
  const text = new Map(sources(PROVIDER));
  for (const [key, files] of Object.entries(STATEMENTS)) {
    const { asks } = ROW_WRITERS[key as RowWriterKey];
    assert.equal(asks, key !== 'theProgram' && key !== 'anotherEngine', key);
    for (const [name, count] of Object.entries(files)) {
      listed.set(name, (listed.get(name) ?? 0) + count);
      // A row is held once for each statement that stores one.
      if (asks)
        assert.ok(
          [
            ...text
              .get(name)!
              .matchAll(
                /(?:[aA]bsent(?:On\(|\()?[^;]*?|\)\s*)\.(?:cells|row)\b/gu,
              ),
          ].length >= count,
          name,
        );
    }
  }
  assert.deepEqual([...found].sort(), [...listed].sort());
  // In the database: the outside program's writer, which is asked after the wall,
  // what laid the first tables of companies, and two whose types the list above
  // covers: who holds a thing (0108) and a payment by card (0117).
  assert.deepEqual(
    readdirSync('db/migrations')
      .filter((name) =>
        /INSERT INTO (?:%s|north_star_module\.%)/u.test(
          readFileSync(join('db/migrations', name), 'utf8'),
        ),
      )
      .sort(),
    [
      '0015_inventory_storage_foundation.sql',
      '0020_semantic_aggregate_anchors.sql',
      '0033_definer_search_paths.sql',
      '0108_custody_events.sql',
      '0117_hosted_card_collection.sql',
      '0469_program_door.sql',
    ],
  );
});

/** Whoever writes over a stored record, past the wall, and what it writes. */
test('whoever writes over a stored record stands on a list of its own', () => {
  const HELD = 'figures and words of the document: held to what is not there';
  const CHANGED = 'direct changes checked against every absent field';
  const STATE = 'its state, its revision or its end';
  const OWN = 'what the engine alone keeps there, and nobody fills in';
  const WRITES: Readonly<Record<string, readonly [number, string]>> = {
    'billed-line-removal.ts': [1, STATE],
    'document-stock.ts': [1, STATE],
    'fulfillment-lifecycle.ts': [4, CHANGED],
    'fulfillment-projections.ts': [1, STATE],
    'inventory-posting-service.ts': [6, CHANGED],
    'line-stock-draft.ts': [1, STATE],
    'line-stock-hold.ts': [5, CHANGED],
    'line-stock-owed.ts': [1, CHANGED],
    'module-storage-materializer.ts': [2, OWN],
    'open-item-capability-executor.ts': [3, HELD],
    'purchasing-order-lifecycle.ts': [2, CHANGED],
    'received-quantity-projection.ts': [1, STATE],
    'set-parts.ts': [1, STATE],
    'settlement-capability-executor.ts': [1, HELD],
    'stock-count-route.ts': [3, HELD],
  };
  const found = sources(PROVIDER).flatMap(([name, text]) => {
    const count = [
      ...text.matchAll(
        /UPDATE (?:\$\{(?!PREPARATION_ROW_TABLES)|north_star_module\.)/gu,
      ),
    ].length;
    if (WRITES[name]?.[1] === HELD) assert.match(text, /\.edit\(/u, name);
    if (WRITES[name]?.[1] === CHANGED)
      assert.equal(
        [
          ...text.matchAll(
            /(?:\.absent\.changeProblem|\brequireAllowedChange)\(/gu,
          ),
        ].length,
        count,
        name,
      );
    return count ? [[name, count] as const] : [];
  });
  assert.deepEqual(
    found.filter(([name]) => name !== 'module-runtime-interpreter.ts'),
    Object.entries(WRITES).map(([name, [count]]) => [name, count]),
  );
});

/** READ-PARTS-1-S1: outside the folder above. It reads the design whole and closes
 * the more for it: a box that is away stays closed to a program. */
test('the answer to an outside program reads the whole design, and only closes more', () => {
  const text = readFileSync('apps/api/src/program-answer.ts', 'utf8');
  assert.match(text, /function closedFieldsOf\(/u);
  assert.equal(text.match(/normalizedDefinitionBytes/gu)?.length, 1);
});

test('the setup check sees the same boxes as the running company, including when a part comes back', () => {
  const whole = kiteDesign();
  const stored = without(whole, PARTS.care);
  const live = designInUse(stored);
  assert.deepEqual(stillNamed(stored), []);
  const withCare = checkedSetUp(whole);
  const withoutCare = checkedSetUp(live);
  assert.notDeepEqual(withCare, withoutCare);
  assert.deepEqual(checkedSetUp(stored), withoutCare);
  assert.deepEqual(checkedSetUp({ ...stored, partsAway: [] }), withCare);
});

test('whoever runs a stored release reads the design in use; the others are named, with why', () => {
  const WHOLE: Readonly<Record<string, string>> = {
    'credit-limit-zero.ts': 'compares two designs at a switch',
    'derived-value-admission.ts': 'compares what two designs work out',
    'drawings.ts': 'a program of a company still needs what it draws',
    'former-starting-values.ts': 'reads what designs of before said',
    'live-change-numbers.ts': 'counts against the design of before',
    'musts-swap.ts': 'compares two designs at a switch',
    'part-away-count.ts': 'compares two designs at a switch',
    'published-stock-access-read.ts': 'Customize works on the whole design',
    'record-file-import.ts': 'takes labels by the IDs the release names',
    'record-tree-swap.ts': 'compares two designs at a switch',
    'record-with-lines.ts': 'takes labels by the IDs the release names',
    'release-diff-binding.ts': 'compares two designs',
    'request-runtime-view-service.ts': 'hands the bytes to the two admissions',
    'reviewed-additions.ts': 'compares two designs for whoever says yes',
    'reviewed-text.ts': 'compares two designs for whoever says yes',
    'serving-gateways.ts': 'hands the bytes on; what it reads is still needed',
    'setup-findings.ts': 'hands the saved bytes to the worker for checkedSetUp',
    'staff-approval-draft.ts': 'Customize works on the whole design',
    'staff-charge-sources.ts': 'Customize works on the whole design',
    'staff-design-draft.ts': 'Customize works on the whole design',
    'staff-field-preview.ts': 'Customize works on the whole design',
    'staff-import-field.ts': 'Customize works on the whole design',
    'staff-refund-draft.ts': 'Customize works on the whole design',
    'staff-role-draft.ts': 'Customize works on the whole design',
    'staff-roster.ts':
      'hands the saved bytes to checkedPeople and checkedSetUp',
    'stored-charge-preview.ts': 'reads charges, which still need their boxes',
    'workflow-admission.ts': 'says the text that Customize showed its author',
  };
  const readers = sources(PROVIDER).filter(([, text]) =>
    /desired_?state|parseNormalizedApplicationPackageJson\(|normalizedDefinitionBytes\)/iu.test(
      text,
    ),
  );
  assert.deepEqual(
    readers
      .filter(([, text]) => !text.includes('designInUse('))
      .map(([name]) => name)
      .sort(),
    Object.keys(WHOLE).sort(),
  );
});
