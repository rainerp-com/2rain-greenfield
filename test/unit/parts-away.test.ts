/**
 * PARTS-1: the one statement of what a company put away, without a database. Every
 * record type here was made up by the test; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { parseMutationInput } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  partBoxesAway,
  keepPartBoxes,
  requireBoxesCurrent,
} from '../../packages/postgres-provider/src/part-write-boxes.js';
import { bindParts } from '../../packages/runtime/src/part-reads.js';
import {
  duringAct,
  PartBusyError,
} from '../../packages/runtime/src/part-press.js';
import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/logic-block.js';
import { aloneActs } from '../../packages/canonical-model/src/app-alone.js';

import { layoutCommand } from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  baseLayout,
  layoutProblem,
  showWhenCondition,
  type SurfaceLayout,
} from '../../packages/canonical-model/src/layout.js';
import {
  absentFills,
  absentInputs,
  designInUse,
  PARTS_AWAY_OPERATION_READER,
  PART_STATEMENT_OPERATION_READER,
  partsAwayProblem,
  parseAbsentInputs,
  stillNamed,
  usedOf,
} from '../../packages/canonical-model/src/parts-away.js';
import {
  fillFormApplication,
  layoutOf,
  visitField,
} from '../helpers/fill-form-fixture.js';
import { applyChain, baseAuthored } from '../helpers/change-history-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  answer,
  back,
  fixed,
  box,
  HELPER,
  helpedDesign,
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
const design = kiteDesign();
const others = (used: object) => J({ ...used, partsAway: null });
const compiled = (one: Row) => {
  const done = compileRental(one as never, customPermissionBindings(one));
  assert.equal(
    done.status,
    'compiled',
    done.status === 'compiled' ? '' : J(done.diagnostics).slice(0, 1500),
  );
  assert.ok(done.status === 'compiled');
  return done;
};
const said = (one: Row): string => {
  const done = compileRental(one as never, customPermissionBindings(one));
  assert.ok(done.status !== 'compiled', 'it compiled');
  return done.diagnostics.map(({ rule }) => rule).join(' ');
};
type Compiled = ReturnType<typeof compiled>;
const familyOf = (done: Compiled, name: string) =>
  done.bundle.releaseManifest.projections.find(({ familyId }) =>
    familyId.endsWith(`.${name}`),
  )!;
const FAMILIES = [
  'agent-discovery',
  'operation-catalog',
  'policy-references',
  'query-catalog',
  'reporting',
  'semantic-model',
  'surface-manifest',
  'verification-plan',
];
/** What the release says in one of its catalogues. */
const catalogue = (done: Compiled, name: string) =>
  projectionPayload<Row>(done, familyOf(done, name).familyId);
const whole = compiled(design);

test('a company that put nothing away has the very same design', () => {
  assert.equal(designInUse(design), design);
  const empty = { ...design, partsAway: [] };
  assert.equal(designInUse(empty), empty);
  assert.deepEqual(stillNamed(design), []);
  assert.deepEqual(absentInputs(design, STAND), []);
  // An empty key is no key: what is stored is the same to the byte.
  assert.equal(compiled(empty).releaseRoot, whole.releaseRoot);
});

for (const [name, part, ids] of [
  ['a box', PARTS.care, [box('care')]],
  ['a link', PARTS.maker, [LINK]],
  ['an answer', PARTS.gale, [answer('wind_gale')]],
  ['a must with a filler', PARTS.dry, [box('dry')]],
] as const)
  test(`${name} goes from everything a company uses, and comes back`, () => {
    const away = without(design, part);
    const { design: used, still } = usedOf(away);
    assert.deepEqual(still, []);
    for (const id of ids) assert.ok(!others(used).includes(`"${id}"`), id);
    // Twice is once, and what is left is a whole design by every check.
    assert.equal(J(designInUse(used)), J(used));
    compiled(back(used) as Row);
    // Whoever reads a stored release takes it as a design.
    parseNormalizedApplicationPackageJson(
      canonicalize(designInUse(normalizeApplicationPackage(away as never))),
    );
    const release = compiled(away);
    // No column and no right goes with it.
    for (const family of ['storage-target', 'policy-references'])
      assert.equal(
        familyOf(release, family).semanticDigest,
        familyOf(whole, family).semanticDigest,
        family,
      );
    // A runtime of before the parts refuses it, and no other release.
    assert.equal(
      familyOf(release, 'operation-catalog').requiredRuntimeCapability
        .minimumVersion,
      PARTS_AWAY_OPERATION_READER,
    );
    assert.ok(
      familyOf(whole, 'operation-catalog').requiredRuntimeCapability
        .minimumVersion < PARTS_AWAY_OPERATION_READER,
    );
    // Nobody is told of it but the writer of a record.
    const writers = catalogue(release, 'operation-catalog').operations as Row[];
    const told = parseAbsentInputs(absentInputs(away, STAND));
    let writes = 0;
    for (const one of writers) {
      const { absentInputs: absent, ...contract } = (one.inputContract ??
        {}) as Row;
      if (absent) {
        writes += 1;
        assert.equal(canonicalize(absent), canonicalize(told));
      }
      for (const id of ids)
        assert.ok(
          !J({ ...one, inputContract: contract }).includes(`"${id}"`),
          `${String(one.operationId)}: ${id}`,
        );
    }
    assert.equal(writes, 2);
    for (const family of FAMILIES)
      if (family !== 'operation-catalog')
        for (const id of ids)
          assert.ok(
            !J(catalogue(release, family)).includes(`"${id}"`),
            `${family}: ${id}`,
          );
    assert.equal(told?.length, 1);
    assert.equal(told[0]!.part, part.label);
    assert.ok(ids.every((id) => J(told).includes(`"${id}"`)));
    // Back again it is the design it was, and the release it was.
    assert.equal(J(back(away)), J(design));
    assert.equal(compiled(back(away)).releaseRoot, whole.releaseRoot);
  });

test('a box that a read finds records by leaves a design that whoever reads it takes', () => {
  // The read stays by its ID, for the storage names it, and nobody can ask it.
  const roped = kiteDesign([
    {
      kind: 'addLineTable',
      entity: STAND,
      label: 'Ropes',
      fields: [
        { label: 'Colour', type: 'text' },
        { label: 'Length', type: 'number' },
      ],
    },
  ]);
  const away = without(
    roped,
    kitePart('Colours', {
      boxes: () => [{ fieldId: `${N}field.custom_kite_stand_lines_colour` }],
    }),
  );
  assert.deepEqual(stillNamed(away), []);
  compiled(away);
  const used = designInUse(
    normalizeApplicationPackage(away as never),
  ) as unknown as { queries: Row[] };
  const read = used.queries.find(({ queryId }) =>
    String(queryId).endsWith('custom_kite_stand_lines_resolve'),
  );
  assert.equal(read?.lifecycle, 'retired');
  assert.deepEqual(read.resolveMatchKeys, []);
  parseNormalizedApplicationPackageJson(canonicalize(used));
});

test('a part that finds a box which is not there is a fault of its engine', () => {
  assert.throws(
    () =>
      without(
        design,
        kitePart('Sails', { boxes: () => [{ fieldId: box('sail') }] }),
      ),
    /names no box of this design/u,
  );
});

test('a link is told by the name people gave it, a box that the design retired is not told', () => {
  const [told] = absentInputs(without(design, PARTS.maker), STAND);
  assert.deepEqual(told, { relationId: LINK, label: 'Maker', part: 'Makers' });
  assert.deepEqual(absentInputs(without(design, PARTS.maker), MAKER), []);
  const retired = {
    ...design,
    fields: (design.fields as Row[]).map((one) =>
      one.fieldId === box('care') ? { ...one, lifecycle: 'retired' } : one,
    ),
  };
  assert.deepEqual(absentInputs(without(retired, PARTS.care), STAND), []);
  assert.deepEqual(absentFills(without(design, PARTS.dry), STAND), [
    box('dry'),
  ]);
  assert.deepEqual(absentFills(without(design, PARTS.dry), MAKER), []);
});

/** The helper of the shop, kept from what this says. */
const helped = (entry: Row): Row => {
  const shop = helpedDesign(design);
  return {
    ...shop,
    roleReads: (shop.roleReads as Row[]).map((one) => {
      const rest = { ...one };
      delete rest.hiddenFieldIds;
      return { ...rest, ...entry };
    }),
  };
};

test('what a role may not see is hidden again when the box is back, and never less in between', () => {
  const hidden = helped({ hiddenFieldIds: [box('care')] });
  const away = without(hidden, PARTS.care);
  assert.deepEqual(stillNamed(away), []);
  // What was written down before (a file, a text of a workflow, a request) asks
  // the live release who may be told: the rule stands while the box is not there.
  const told = (one: Row) =>
    catalogue(compiled(one), 'query-catalog').roleReads as Row[];
  assert.deepEqual(
    told(away).map(({ roleKey, hiddenFieldIds }) => [roleKey, hiddenFieldIds]),
    [[HELPER, [box('care')]]],
  );
  assert.deepEqual(told(away), told(hidden));
  assert.equal(compiled(back(away)).releaseRoot, compiled(hidden).releaseRoot);
});

test('whose records a role sees is no part of a box: the link stays, by name', () => {
  const kept = without(helped({ ownRelationId: LINK }), PARTS.maker);
  assert.deepEqual(
    stillNamed(kept).map(({ id, path }) => [id, path]),
    [[LINK, 'roleReads[]']],
  );
});

const checks = (label: string, field: string, value: string): Row => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${N}rule.custom_kite_${label}`,
    targetId: STAND,
    boundOperationIds: [
      `${N}operation.custom_kite_stand_create`,
      `${N}operation.custom_kite_stand_update`,
    ],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: `A check of ${label}.`,
    fieldAnchors: [field],
    predicate: {
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'notEqual',
      left: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: field,
        select: 'value',
      },
      right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value },
      },
    },
  },
});
test('a check of this box alone goes with it and holds again; one of another box as well keeps it', () => {
  const applied = applyChain([checks('care', box('care'), 'None')], design);
  assert.ok(applied.status === 'applied', J(applied));
  const ruled: Row = {
    ...(applied.authored as Row),
    package: baseAuthored().package,
  };
  assert.equal((ruled.formulaRules as Row[]).length, 1);
  const away = without(ruled, PARTS.care);
  assert.deepEqual(stillNamed(away), []);
  assert.equal(Object.hasOwn(designInUse(away), 'formulaRules'), false);
  compiled(away);
  assert.equal(compiled(back(away)).releaseRoot, compiled(ruled).releaseRoot);
  const [rule] = ruled.formulaRules as Row[];
  const both = without(
    {
      ...ruled,
      formulaRules: [
        {
          ...rule,
          predicate: {
            kind: 'all',
            schemaVersion: 'v6',
            terms: [
              rule!.predicate,
              {
                kind: 'required',
                schemaVersion: 'v6',
                operand: {
                  kind: 'field',
                  schemaVersion: 'v6',
                  fieldId: box('height'),
                  select: 'value',
                },
              },
            ],
          },
        },
      ],
    },
    PARTS.care,
  );
  assert.equal(stillNamed(both)[0]?.where, 'A check of care.');
  assert.match(
    said(both),
    /“Care” cannot be put away: “A check of care\.” still needs something of it/u,
  );
});

const FORM = 'northstar.app:surface.custom_site_visit_form';
const VISIT = 'northstar.app:entity.custom_site_visit';
const visitPart = (name: string) =>
  kitePart('Visits', { boxes: () => [{ fieldId: visitField(name) }] });
test('an arranged form loses the box, and has it at its old place again', () => {
  const arranged = fillFormApplication((authored) => {
    const target = layoutOf(authored, FORM, 'create');
    const fields = target.body.sections[0]!.fields.map(({ id }) => id);
    assert.ok(fields.includes(visitField('notes')));
    return [
      layoutCommand(target, {
        action: 'move',
        member: visitField('notes'),
        destination: target.body.sections[0]!.id,
      }),
    ];
  }).authored as unknown as Row;
  const order = (one: object) =>
    layoutOf(one as never, FORM, 'create').body.sections[0]!.fields.map(
      ({ id }) => id,
    );
  const away = without(arranged, visitPart('notes'));
  assert.equal(away.partsAway[0]!.boxes[0]!.entityId, VISIT);
  assert.deepEqual(stillNamed(away), []);
  const used = designInUse(away) as Row;
  assert.deepEqual(
    order(used),
    order(arranged).filter((id) => id !== visitField('notes')),
  );
  // What the page is checked by takes it, and the whole is compiled with it.
  let seen = 0;
  for (const surface of used.surfaces as Row[])
    for (const layout of (surface.layouts ?? []) as SurfaceLayout[]) {
      seen += 1;
      assert.equal(
        layoutProblem(
          layout,
          baseLayout(used as never, surface, layout.body.mode),
        ),
        null,
      );
    }
  assert.ok(seen > 0);
  compiled(away);
  assert.equal(J(back(away)), J(arranged));
});

test('a field that shows only for an answer follows the filler', () => {
  const surface = (rule: unknown) => ({
    fields: design.fields,
    partsAway: [] as unknown[],
    surfaces: [
      {
        label: 'Kite stand form',
        layouts: [
          { resultLayoutDigest: '', body: { sections: [], showWhen: [rule] } },
        ],
      },
    ],
  });
  const waits = (on: string, ...values: string[]) =>
    surface({
      field: box('notes'),
      when: showWhenCondition(on, values, false),
    });
  const rules = (one: object) =>
    (
      (designInUse(one) as { surfaces: { layouts: { body: Row }[] }[] })
        .surfaces[0]!.layouts[0]!.body.showWhen as unknown[] | undefined
    )?.map((rule) => J(rule));
  const wind = (fill?: string) =>
    kitePart('Winds', {
      boxes: () => [
        {
          fieldId: box('wind'),
          ...(fill && { fill: { kind: 'fixed', value: answer(fill) } }),
        },
      ],
    });
  const asked = waits(box('wind'), answer('wind_gale'));
  // The answer is the one it waits for, or nothing is known: it always shows.
  for (const part of [wind('wind_gale'), wind()]) {
    assert.deepEqual(stillNamed(without(asked, part)), []);
    assert.equal(rules(without(asked, part)), undefined);
  }
  // It would never be asked: the form is named.
  assert.deepEqual(
    stillNamed(without(asked, wind('wind_calm'))).map(({ where }) => where),
    ['Kite stand form'],
  );
  // One of two answers goes: the other still opens it, however it is written.
  const either = [answer('wind_calm'), answer('wind_gale')];
  assert.deepEqual(rules(without(waits(box('wind'), ...either), PARTS.gale)), [
    J({
      field: box('notes'),
      when: showWhenCondition(box('wind'), [answer('wind_calm')], false),
    }),
  ]);
  assert.deepEqual(
    rules(
      without(
        surface({ field: box('notes'), on: box('wind'), values: either }),
        PARTS.gale,
      ),
    ),
    [J({ field: box('notes'), on: box('wind'), values: [either[0]] })],
  );
  assert.equal(stillNamed(without(asked, PARTS.gale)).length, 1);
  // The field that waits goes itself: so does its rule.
  assert.equal(
    rules(
      without(
        asked,
        kitePart('Notes', { boxes: () => [{ fieldId: box('notes') }] }),
      ),
    ),
    undefined,
  );
});

// STATEMENT: members are registered only in this test process.
test('a part for one company keeps its boxes in the release and its exact finishing acts in the design', () => {
  const create = N + 'operation.custom_kite_stand_create';
  const update = N + 'operation.custom_kite_stand_update';
  const part = registerEnginePart({
    ...kitePart('Kit', {
      boxes: () => [{ fieldId: box('care') }, { relationId: LINK }],
    }),
    width: 'company',
    acts: [create, update],
    finishes: [update],
    stops: ['kit.limit'],
  });
  const placed = without(design, part);
  assert.deepEqual(placed.partsAway[0], {
    partId: part.partId,
    label: 'Kit',
    width: 'company',
    acts: [create, update],
    finishes: [update],
    stops: ['kit.limit'],
    boxes: [
      { fieldId: box('care'), entityId: STAND },
      { relationId: LINK, entityId: STAND },
    ],
    choices: [],
  });
  assert.equal(designInUse(placed), placed);
  assert.deepEqual(absentInputs(placed, STAND), []);
  assert.deepEqual(absentFills(placed, STAND), []);
  const released = compiled(placed);
  assert.equal(
    familyOf(released, 'operation-catalog').requiredRuntimeCapability
      .minimumVersion,
    PART_STATEMENT_OPERATION_READER,
  );
  assert.equal(
    familyOf(released, 'storage-target').semanticDigest,
    familyOf(whole, 'storage-target').semanticDigest,
  );
  assert.ok(J(catalogue(released, 'query-catalog')).includes(box('care')));
  const ordinary = aloneActs(design);
  assert.ok(
    ordinary.get(update)?.fields.includes(box('care')),
    JSON.stringify([ordinary.get(create), ordinary.get(update)]),
  );
  // In a first stage a program may fill ordinary fields on create without
  // asking whether work later depends on them. Exercise that route too.
  const staged = {
    ...placed,
    stateMachines: [
      {
        entity: { targetId: STAND },
        stateField: { fieldId: box('wind') },
        initialState: { targetId: answer('wind_calm') },
      },
    ],
  };
  const draft = aloneActs(staged).get(create);
  assert.ok(draft, JSON.stringify(ordinary.get(create)));
  assert.ok(draft.fields.includes(box('name')));
  assert.ok(
    !draft.fields.includes(box('care')),
    'an outside writer was offered a company field',
  );
  const alone = aloneActs(placed);
  for (const id of [create, update]) {
    assert.ok(
      !alone.get(id)?.fields.includes(box('care')),
      'an outside writer was offered a company field',
    );
    assert.ok(!alone.get(id)?.links.includes(LINK));
  }
  const entry = placed.partsAway[0]!;
  const changed = (more: object) => ({
    ...placed,
    partsAway: [{ ...entry, ...more }],
  });
  const reversed = [...entry.boxes].reverse();
  assert.equal(
    partsAwayProblem(changed({ boxes: reversed }), () => undefined),
    null,
    'the same boxes in release order were refused',
  );
  assert.match(
    partsAwayProblem(
      changed({ boxes: [...reversed, reversed[0]!] }),
      () => undefined,
    )?.rule ?? '',
    /differs from/u,
    'the same box was allowed twice',
  );
  assert.throws(() => said(changed({ stops: [] })), /CANON_SCHEMA_INVALID/u);
  assert.match(
    partsAwayProblem(changed({ finishes: [create] }), () => undefined)?.rule ??
      '',
    /differs from/u,
    'the design promoted a starting act into a finish',
  );
  for (const more of [
    { acts: [create] },
    { finishes: [create] },
    { boxes: [] },
    { stops: ['another.limit'] },
    { width: 'item' },
  ]) {
    assert.match(
      said(changed(more)),
      /differs from what its engine offers|does not offer it at this scope/u,
    );
  }
  assert.match(
    said(changed({ partId: 'made.up:part.unknown' })),
    /its engine does not offer/u,
  );
});

test('a shared box needs both parts or either, as both declared', () => {
  for (const [how, names, field] of [
    ['and', ['Paint', 'Labels'], 'notes'],
    ['or', ['Scales', 'Sizes'], 'height'],
  ] as const) {
    const id = box(field);
    const parts = names.map((name, i) =>
      registerEnginePart(
        kitePart(name, {
          boxes: () => [
            {
              fieldId: id,
              [how]: 'made.up:part.' + names[1 - i]!.toLowerCase(),
            },
          ],
        }),
      ),
    );
    for (const part of parts) {
      const just = without(design, part);
      assert.equal(
        absentInputs(just, STAND).length,
        how === 'and' ? 1 : 0,
        'one part was put away',
      );
      assert.equal(others(designInUse(just)) === others(design), how === 'or');
    }
    const both = without(design, ...parts);
    assert.equal(
      absentInputs(both, STAND).length,
      1,
      'the writer hears of one box once',
    );
    assert.ok(!others(designInUse(both)).includes(id));
    assert.equal(
      partsAwayProblem(both, () => undefined),
      null,
    );
    const stripped = {
      ...both,
      partsAway: [
        { ...both.partsAway[0]!, boxes: [{ fieldId: id, entityId: STAND }] },
      ],
    };
    assert.match(
      partsAwayProblem(stripped, () => undefined)?.rule ?? '',
      /differs from what its engine offers/u,
    );
    const crooked = {
      ...both,
      partsAway: both.partsAway.map((entry, i) =>
        i ? { ...entry, boxes: [] } : entry,
      ),
    };
    assert.match(
      partsAwayProblem(crooked, () => undefined)?.rule ?? '',
      /other part leaves out|differs from/u,
    );
  }
});

test('only a registered item answer is approved, and shared values need a company-aware reader', () => {
  const item = registerEnginePart({
    ...kitePart('Clips', {}),
    width: 'item',
    answers: { question: 'held.by', is: 'clip' },
  });
  const said = without(design, item);
  assert.deepEqual(said.partsAway[0]?.answers, item.answers);
  assert.equal(
    partsAwayProblem(said, () => undefined),
    null,
  );
  assert.match(
    partsAwayProblem(
      {
        ...said,
        partsAway: [
          {
            ...said.partsAway[0]!,
            answers: { question: 'held.by', is: 'rope' },
          },
        ],
      },
      () => undefined,
    )?.rule ?? '',
    /differs from/u,
  );
  const stand = {
    ...design,
    entities: (design.entities as Row[]).map((row) =>
      row.entityId === STAND ? { ...row, companyOwnership: 'shared' } : row,
    ),
  };
  const shared = registerEnginePart({
    ...kitePart('Measure', {
      boxes: () => [{ fieldId: box('weight'), readByEngine: true }],
    }),
    width: 'company',
  });
  assert.equal(
    partsAwayProblem(without(design, shared), () => undefined),
    null,
  );
  assert.match(
    partsAwayProblem(without(stand, shared), () => undefined)?.rule ?? '',
    /shared value is read without asking which company/u,
    'a shared automatic reader escaped the company check',
  );
  const open = registerEnginePart({
    ...kitePart('Returns', {}),
    width: 'company',
    acts: [N + 'operation.custom_kite_maker_create'],
    finishes: [N + 'operation.custom_kite_maker_create'],
    open: 'made.up:source.unavailable',
  });
  assert.match(
    partsAwayProblem(without(design, open), () => undefined)?.rule ?? '',
    /no source lists what is open/u,
  );
});

test('a new record keeps the company filler during an ending and a finishing press can supply its own', async () => {
  const part = registerEnginePart({
    ...kitePart('Material', {
      boxes: () => [
        { fieldId: box('weight'), fill: fixed('1') },
        { relationId: LINK },
      ],
    }),
    width: 'company',
    acts: ['made.up:operation.finish'],
    finishes: ['made.up:operation.finish'],
  });
  type Def = Parameters<typeof parseMutationInput>[0];
  const create = (
    catalogue(whole, 'operation-catalog').operations as Def[]
  ).find(
    ({ operationId }) =>
      operationId === N + 'operation.custom_kite_stand_create',
  )!;
  const first = randomUUID(),
    second = randomUUID(),
    third = randomUUID();
  const view = {
    projections: { surface: { payload: catalogue(whole, 'surface-manifest') } },
  } as never;
  const thing = {
    partId: part.partId,
    label: part.label,
    pages: [],
    reads: [],
    boxes: [box('weight'), LINK],
  };
  keepPartBoxes(
    thing,
    [
      { entityId: STAND, fieldId: box('weight'), fill: fixed('1') },
      { entityId: STAND, relationId: LINK },
    ],
    part.finishes!,
  );
  bindParts(view, {
    seen: '5',
    things: [thing],
    mine: [second],
    rows: [
      { company: first, part: part.partId, state: 'there' },
      { company: second, part: part.partId, state: 'ending' },
    ],
  });
  const write = (
    company: string,
    value?: string,
    finish = false,
    link = false,
  ) =>
    duringAct(
      {
        view,
        acts: finish ? part.finishes! : [create.operationId],
        companies: [company],
      },
      async () =>
        parseMutationInput(create, {
          recordId: randomUUID(),
          legalEntityId: company,
          values: {
            [box('name')]: 'Stand',
            [box('ground')]: answer('ground_sand'),
            [box('dry')]: true,
            ...(value && { [box('weight')]: value }),
          },
          relations: link ? { [LINK]: randomUUID() } : {},
        }),
    );
  assert.equal((await write(first, '3')).patch[box('weight')], '3');
  assert.equal(
    (await write(second)).patch[box('weight')],
    '1',
    'a new record while ending lost its fixed weight',
  );
  assert.equal((await write(third, '1.00')).patch[box('weight')], '1');
  await assert.rejects(write(third, '3'), /Material/u);
  await assert.rejects(write(second, '3'), /Material/u);
  await assert.rejects(write(second, undefined, false, true), /Material/u);
  assert.equal((await write(second, '3', true)).patch[box('weight')], '3');
  await assert.rejects(write(third, '3', true), /Material/u);
  await duringAct({ view, acts: [create.operationId] }, async () => {
    const edit = (company: string | null) =>
      partBoxesAway(STAND, company, create.inputContract!, 'edit');
    assert.equal(edit(first).length, 0);
    assert.equal(edit(second).length, 0);
    assert.equal(edit(null).length, 0);
    assert.equal(edit(third).length, 2);
    assert.equal(
      partBoxesAway(STAND, null, create.inputContract!, 'new').length,
      2,
    );
  });
  const at = (seen: string) =>
    requireBoxesCurrent(
      { query: async () => ({ rows: [{ seen }] }) } as never,
      view,
    );
  await at('5');
  await assert.rejects(
    at('6'),
    PartBusyError,
    'an older picture got past the write fence',
  );
});

test('an owned company box cannot feed or be set by a calculation', () => {
  const part = registerEnginePart({
    ...kitePart('Advice', {
      boxes: () => [{ fieldId: box('care'), fill: fixed('Plain') }],
    }),
    width: 'company',
  });
  const create = (
    catalogue(whole, 'operation-catalog').operations as Parameters<
      typeof parseMutationInput
    >[0][]
  ).find(
    ({ operationId }) =>
      operationId === N + 'operation.custom_kite_stand_create',
  )!;
  const ask = (id: string) =>
    create.inputContract?.fields.find((field) => field.fieldId === id);
  const problem = (from: string, into: string) => {
    const block = LogicBlockDefinitionSchema.parse({
      logicBlockId: 'stand-text',
      label: 'Show the text',
      description: 'Put the text of one box in the other.',
      inputs: [{ key: 'source', label: 'From', type: 'text' }],
      outputs: [{ key: 'target', label: 'To', type: 'text' }],
      body: 'return { target: input.source };',
      examples: [
        {
          label: 'Keep dry',
          input: { source: 'Dry' },
          output: { target: 'Dry' },
        },
      ],
      uses: [
        {
          entityId: STAND,
          inputs: [{ port: 'source', fieldId: box(from) }],
          sets: [{ port: 'target', fieldId: box(into), when: 'always' }],
          guards: [],
        },
      ],
    });
    return partsAwayProblem(
      without({ ...design, logicBlocks: [block] }, part),
      ask,
    )?.rule;
  };
  assert.equal(problem('name', 'notes'), undefined);
  assert.match(
    problem('name', 'care') ?? '',
    /still needs this company box/u,
    'a calculation was allowed to overwrite an absent filler',
  );
  assert.match(
    problem('care', 'notes') ?? '',
    /still needs this company box/u,
    'a calculation could read a hidden value',
  );
  const applied = applyChain([checks('care', box('care'), 'None')], design);
  assert.ok(applied.status === 'applied', J(applied));
  assert.match(
    partsAwayProblem(without(applied.authored as Row, part), ask)?.rule ?? '',
    /still needs this company box/u,
  );
});

test('a release accepts an engine whose boxes were declared in the other order', () => {
  const engine = registerEnginePart({
    ...kitePart('Packing', {
      boxes: () => [
        { fieldId: box('weight'), fill: fixed('1') },
        { fieldId: box('care') },
      ],
    }),
    width: 'company',
  });
  const placed = without(design, engine);
  const entry = placed.partsAway[0]!;
  const reordered = {
    ...placed,
    partsAway: [{ ...entry, boxes: [...entry.boxes].reverse() }],
  };
  assert.equal(compiled(placed).releaseRoot, compiled(reordered).releaseRoot);
  const changed = {
    ...placed,
    partsAway: [
      {
        ...entry,
        boxes: entry.boxes.map((one) =>
          'fieldId' in one && one.fieldId === box('weight')
            ? { ...one, fill: fixed('3') }
            : one,
        ),
      },
    ],
  };
  assert.match(
    said(changed),
    /differs from what its engine offers/u,
    'a reordered declaration changed the fixed value',
  );
});
