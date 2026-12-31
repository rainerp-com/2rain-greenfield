/**
 * PARTS-1: the one statement of what a company put away, without a database. Every
 * record type here was made up by the test; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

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
