/**
 * G13-FILTERED-AGGREGATES: count, sum, min and max over a record's lines or
 * the records that link to it, filtered and windowed, read on a page, by a
 * derived total and by a validation. Each discriminating test names the
 * check whose removal reds it (test/evidence/G13-FILTERED-AGGREGATES.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  FILTERED_AGGREGATE_OPERATION_READER,
  FILTERED_AGGREGATE_QUERY_READER,
  lineTotalsReaderFloors,
  parseCompiledRollups,
  type CompiledRollup,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  bindLiteralValidation,
  type BoundFormulaValidation,
} from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { parseFormulaValidationBindings } from '../../packages/canonical-model/src/formula-validation-projection.js';
import { aggregateReadQuery } from '../../packages/canonical-model/src/filtered-aggregates.js';
import {
  MALFORMED_AGGREGATE_VALUE,
  observeValidationRefusals,
  type ValidationAggregateValue,
} from '../../packages/runtime/src/formula-validation.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import * as customization from '../../packages/customization/src/index.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  compileWorkOrders,
  hoursRule,
  LINK,
  LONGEST_VISIT,
  o,
  OPEN_VISITS,
  ORDER,
  ORDER_GET,
  ORDER_UPDATE,
  RECENT_HOURS,
  v,
  VISIT,
  VISIT_LIST,
  workOrderAuthored,
  type Authored,
} from '../helpers/filtered-aggregates-fixture.js';

const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
function bound(authored: Authored) {
  const result = bind(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
}
function refuses(authored: Authored, message: string, reason: string) {
  const result = bind(authored);
  assert.equal(result.status, 'refused', reason);
  assert.equal(result.status === 'refused' && result.message, message, reason);
}
const rollupOf = (authored: Authored, fieldId: string) =>
  bound(authored)
    .rollups.get(ORDER)!
    .find((entry) => entry.fieldId === fieldId)!;
const declaration = (authored: Authored, fieldId: string) =>
  (authored.rollups as Authored[]).find((entry) => entry.fieldId === fieldId)!;

test('G13 binder: a count over a reverse link, filtered, binds with the link, the operator and the filter pinned', () => {
  const rollup = rollupOf(workOrderAuthored(), OPEN_VISITS);
  assert.equal(rollup.source, 'link', 'the reverse link is not pinned');
  assert.equal(rollup.operator, 'count');
  assert.equal(rollup.aggregandFieldId, undefined);
  assert.equal(rollup.lineEntityId, VISIT);
  assert.equal(rollup.relationId, LINK);
  assert.equal(rollup.lineQueryId, VISIT_LIST);
  assert.equal(rollup.precision, 4, 'a count holds digits of its maximum');
  assert.deepEqual(rollup.filter?.fields, {
    [v('status')]: { kind: 'text' },
  });
});

test('G13 binder: a windowed sum pins both ends with their shift and inclusion; a max keeps the aggregand precision', () => {
  const recent = rollupOf(workOrderAuthored(), RECENT_HOURS);
  assert.deepEqual(recent.window, {
    fieldId: v('visit_date'),
    valueType: 'date',
    from: {
      fieldId: o('start'),
      shift: { unit: 'days', amount: -7 },
      inclusive: true,
    },
    to: { fieldId: o('start'), inclusive: false },
  });
  assert.equal(recent.operator, undefined, 'a sum is spelled by omission');
  const longest = rollupOf(workOrderAuthored(), LONGEST_VISIT);
  assert.equal(longest.operator, 'max');
  assert.equal(longest.precision, 18);
});

test('G13 floors: a widened aggregate takes query reader 10 and operation reader 20, above X12 and X7', () => {
  assert.equal(FILTERED_AGGREGATE_QUERY_READER, 10);
  assert.equal(FILTERED_AGGREGATE_OPERATION_READER, 20);
  const floors = lineTotalsReaderFloors(
    normalizeApplicationPackage(workOrderAuthored()),
  );
  assert.equal(floors?.filteredAggregates, true);
  assert.equal(floors?.aggregateGates, true);
});

test('G13 binder refusals: count with a field, a window on an optional date, ends of another kind, a related filter, an unselected filter field', () => {
  const counted = workOrderAuthored();
  declaration(counted, OPEN_VISITS).aggregandFieldId = v('hours');
  refuses(counted, 'A count counts lines; it names no field to sum.', 'count');

  const optional = workOrderAuthored();
  const date = (optional.fields as Authored[]).find(
    (field) => field.fieldId === v('visit_date'),
  )!;
  date.presence = 'optional';
  refuses(
    optional,
    'A window reads a required date or date-time field of the lines it counts.',
    'a window over an optional date would silently drop undated children',
  );

  const kinds = workOrderAuthored();
  declaration(kinds, RECENT_HOURS).window.to = {
    fieldId: o('hour_limit'),
    inclusive: true,
  };
  refuses(
    kinds,
    'A window on a date runs between date fields of this record.',
    'a window end of another kind',
  );

  const related = workOrderAuthored();
  declaration(related, OPEN_VISITS).filter = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: v('status'),
      select: 'value',
    },
    right: {
      kind: 'path',
      schemaVersion: 'v6',
      fieldId: o('name'),
      relationIds: [LINK],
    },
  };
  refuses(
    related,
    'A filter reads the lines it counts, not a related record.',
    'a related filter',
  );

  // The authorizing list must select every field the aggregate reads: one
  // that hides the filter's field is not an authorizing query.
  const revision = normalizeApplicationPackage(
    workOrderAuthored(),
  ) as never as {
    queries: Authored[];
  };
  const list = revision.queries.find((query) => query.queryId === VISIT_LIST)!;
  const hiding = {
    queries: [
      {
        ...list,
        selections: (list.selections as Authored[]).filter(
          (selection) => selection.field.targetId !== v('status'),
        ),
      },
    ],
  };
  assert.equal(
    'status' in
      aggregateReadQuery(hiding as never, VISIT, [v('status'), v('hours')]),
    true,
    'a count would disclose a field its query hides',
  );
  assert.equal(
    (aggregateReadQuery(revision as never, VISIT, [v('status')]) as Authored)
      .queryId,
    VISIT_LIST,
  );
});

test('G13 binder: a filter over another record type, a text ordered comparison and a date-time literal are refused', () => {
  const foreign = workOrderAuthored();
  declaration(foreign, OPEN_VISITS).filter.left.fieldId = o('name');
  refuses(
    foreign,
    'A filter compares a field of the lines it counts with a typed value or another of their fields.',
    'a filter over the record itself',
  );
  const ordered = workOrderAuthored();
  declaration(ordered, OPEN_VISITS).filter.operator = 'lessThan';
  refuses(
    ordered,
    'Use a number, date or text length for an ordered comparison in a filter.',
    'text ordered comparison',
  );
});

test('G13 fix round B4: a filter literal outside its declared scale is refused at binding (hours < 1.001 at scale 2)', () => {
  const malformed = workOrderAuthored();
  declaration(malformed, OPEN_VISITS).filter = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'lessThan',
    left: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: v('hours'),
      select: 'value',
    },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: {
        kind: 'decimal',
        value: '1.001',
        precision: 18,
        scale: 2,
        currency: null,
        unit: null,
      },
    },
  };
  refuses(
    malformed,
    'A filter compares with a well-formed value: its digits fit its declared precision and scale.',
    'the SQL filter would count a child against a literal the language refuses',
  );
  // The same comparison with a literal that fits its scale binds.
  const fits = workOrderAuthored();
  declaration(fits, OPEN_VISITS).filter = structuredClone(
    declaration(malformed, OPEN_VISITS).filter,
  );
  declaration(fits, OPEN_VISITS).filter.right.scalar.value = '1.25';
  assert.equal(bind(fits).status, 'bound');
});

test('G13 fix round B6: a total over records a server writer inserts itself (inventory movements) is refused at binding', () => {
  const NS = 'northstar.app';
  const posted = workOrderAuthored();
  (posted.rollups as Authored[]).push({
    schemaVersion: 'v6',
    fieldId: `${NS}:field.inventory_transaction_line_movement_count`,
    entityId: `${NS}:entity.inventory_transaction_line`,
    label: 'Movements',
    relationId: `${NS}:relation.inventory_movement_transaction_line`,
    operator: 'count',
    maximumLines: 1,
    materialize: 'onRead',
  });
  refuses(
    posted,
    'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. “inventory transaction post” does not say which records it makes, so Inventory movement counts as made by it. Total records that people add themselves, or take that action off first.',
    'the posting writer inserts movements without holding the line maximum',
  );
});

test('G13 reader: a compiled aggregate round-trips; an unknown key, a sum spelled out, a count with an aggregand are malformed', () => {
  const rollups = [...bound(workOrderAuthored()).rollups.get(ORDER)!];
  const text = JSON.parse(JSON.stringify(rollups)) as Record<string, unknown>[];
  assert.deepEqual(parseCompiledRollups(text), rollups);
  const malformed = (mutate: (entry: Record<string, unknown>) => void) => {
    const copy = structuredClone(text);
    mutate(copy[0]!);
    return parseCompiledRollups(copy);
  };
  assert.equal(
    malformed((e) => (e.extra = 1)),
    null,
  );
  assert.equal(
    malformed((e) => (e.operator = 'sum')),
    null,
  );
  assert.equal(
    malformed((e) => {
      e.operator = 'count';
    }),
    null,
    'a count that names an aggregand',
  );
  assert.equal(
    malformed((e) => (e.source = 'lines')),
    null,
  );
});

const rule = (authored: Authored) => {
  const result = bindLiteralValidation(
    authored.formulaRules.find(
      (entry: Authored) => entry.ruleId === hoursRule.ruleId,
    ),
    normalizeApplicationPackage(authored) as never,
  );
  return result;
};

test("G13 validation: a rule reads a total of its record, typed by its precision; the total is never a watched field, its window's ends are (fix round B1)", () => {
  const result = rule(workOrderAuthored({ rule: true }));
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const [aggregate] = result.binding.aggregates ?? [];
  assert.equal(aggregate?.fieldId, RECENT_HOURS);
  assert.equal(aggregate?.readQueryId, VISIT_LIST);
  assert.equal(aggregate?.source, 'link');
  assert.deepEqual(aggregate?.valueType, {
    kind: 'decimal',
    precision: 22,
    scale: 2,
    currency: null,
    unit: null,
  });
  // B1: moving the window's end (the start) moves the total, so it runs the
  // rule; the total itself is never watched.
  assert.deepEqual(Object.keys(result.binding.watchedFields), [
    o('hour_limit'),
    o('start'),
  ]);
  // The pinned projection reads it back exactly.
  const [parsed] = parseFormulaValidationBindings({
    kind: 'formulaRulePayload',
    schemaVersion: 'northstar.formula-rule-payload/v1',
    bindings: [JSON.parse(JSON.stringify(result.binding))],
    verificationBusinessDate: '2026-01-01',
  });
  assert.deepEqual(parsed?.aggregates, result.binding.aggregates);
});

test('G13 validation: a rule over totals alone is refused (it would never run on an update)', () => {
  const authored = workOrderAuthored({ rule: true });
  const entry = authored.formulaRules.find(
    (candidate: Authored) => candidate.ruleId === hoursRule.ruleId,
  );
  entry.predicate.left = {
    kind: 'field',
    schemaVersion: 'v6',
    fieldId: LONGEST_VISIT,
    select: 'value',
  };
  entry.predicate.right = {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: {
      kind: 'decimal',
      value: '8',
      precision: 18,
      scale: 2,
      currency: null,
      unit: null,
    },
  };
  assert.throws(
    () => normalizeApplicationPackage(authored),
    (error: Error) =>
      JSON.stringify(error).includes(
        'A rule that reads a total also checks a field of this record, so it runs when that field changes.',
      ),
  );
});

function runtime(
  binding: BoundFormulaValidation,
  aggregateValues: Record<string, ValidationAggregateValue> | undefined,
) {
  return observeValidationRefusals([binding], {
    operationId: ORDER_UPDATE,
    businessDate: null,
    values: { [o('hour_limit')]: '10' },
    previousValues: { [o('hour_limit')]: '20' },
    updatedFieldIds: [o('hour_limit')],
    ...(aggregateValues ? { aggregateValues } : {}),
  });
}

test('G13 runtime: a rule decides on the total; a total the writer may not read refuses as unreadable, never as a partial value', () => {
  const result = rule(workOrderAuthored({ rule: true }));
  assert.ok(result.status === 'bound');
  assert.deepEqual(runtime(result.binding, { [RECENT_HOURS]: '9.50' }), []);
  assert.equal(
    runtime(result.binding, { [RECENT_HOURS]: '10.25' })[0]?.code,
    'MODULE_VALIDATION_REFUSED',
  );
  assert.deepEqual(
    runtime(result.binding, { [RECENT_HOURS]: null }),
    [],
    'an absent total is unknown, so the rule passes',
  );
  assert.equal(
    runtime(result.binding, undefined)[0]?.code,
    'MODULE_VALIDATION_OPERAND_UNREADABLE',
    'an unreadable total must refuse as unreadable',
  );
});

test('G13 fix round B5: a total over a child outside the evaluator bound refuses as malformed, never as a count', () => {
  const result = rule(workOrderAuthored({ rule: true }));
  assert.ok(result.status === 'bound');
  assert.equal(
    runtime(result.binding, { [RECENT_HOURS]: MALFORMED_AGGREGATE_VALUE })[0]
      ?.code,
    'MODULE_VALIDATION_OPERAND_MALFORMED',
    'a malformed total must refuse as malformed',
  );
});

type Compiled = Extract<
  ReturnType<typeof compileWorkOrders>,
  { status: 'compiled' }
>;
function compiled(authored: Authored): Compiled {
  // Isolate the aggregate query floor from the Books inquiry reader.
  const result = compileWorkOrders(withoutBooks(authored));
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  return result;
}
const floor = (release: Compiled, familyId: string) =>
  release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!.requiredRuntimeCapability.minimumVersion;
function parts(release: Compiled, familyId: string, key: string) {
  const reference = release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!;
  const decode = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        release.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as Record<string, unknown>;
  const manifest = decode(reference.artifactRoot);
  const chunks =
    (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
  const decoded = chunks.length
    ? chunks.map(({ contentHash }) => decode(contentHash))
    : [manifest];
  return decoded.flatMap(
    (part) => (part[key] as Record<string, unknown>[] | undefined) ?? [],
  );
}

test('G13 compiler: the get carries the aggregates, the floors rise, a visit write locks its work order, and the rule is proved', () => {
  const release = compiled(workOrderAuthored({ rule: true }));
  assert.equal(
    floor(release, PROJECTION_FAMILY_IDS.queryCatalog),
    FILTERED_AGGREGATE_QUERY_READER,
  );
  assert.equal(
    floor(release, PROJECTION_FAMILY_IDS.operationCatalog),
    FILTERED_AGGREGATE_OPERATION_READER,
  );
  const get = parts(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
    'queries',
  ).find(({ queryId }) => queryId === ORDER_GET)!;
  assert.deepEqual(
    (get.rollups as CompiledRollup[]).map(({ fieldId }) => fieldId),
    [LONGEST_VISIT, OPEN_VISITS, RECENT_HOURS],
  );
  const operations = parts(
    release,
    PROJECTION_FAMILY_IDS.operationCatalog,
    'operations',
  );
  for (const local of ['create', 'update', 'archive', 'restore']) {
    const operation = operations.find(
      ({ operationId }) =>
        operationId === `northstar.app:operation.custom_visit_${local}`,
    )!;
    assert.deepEqual(
      (operation.inputContract as Record<string, unknown>).totalledRelations,
      [{ relationId: LINK, maximumLines: 1000 }],
      `a visit ${local} does not lock its work order`,
    );
  }
});

test('G13 compiler: a release without aggregates keeps its floors and emits no G13 key', () => {
  const release = compiled(workOrderAuthored({ aggregates: false }));
  assert.ok(
    floor(release, PROJECTION_FAMILY_IDS.queryCatalog) <
      FILTERED_AGGREGATE_QUERY_READER,
  );
  const operations = parts(
    release,
    PROJECTION_FAMILY_IDS.operationCatalog,
    'operations',
  );
  assert.ok(
    operations.every(
      (operation) =>
        !Object.hasOwn(
          (operation.inputContract as Record<string, unknown> | undefined) ??
            {},
          'totalledRelations',
        ),
    ),
  );
});

test('G13 member: addDerivedValue places a count, a windowed sum and a max; a count naming a field is refused', () => {
  const authored = workOrderAuthored();
  const [open, recent, longest] = authored.rollups as Authored[];
  assert.equal(open!.operator, 'count');
  assert.equal(open!.aggregandFieldId, undefined);
  assert.deepEqual(open!.filter.right.scalar, { kind: 'text', value: 'Done' });
  assert.deepEqual(recent!.window.from, {
    fieldId: o('start'),
    shift: { unit: 'days', amount: -7 },
    inclusive: true,
  });
  assert.equal(longest!.operator, 'max');
  const refused = customization.applyCustomizationPatches(
    workOrderAuthored({ aggregates: false }),
    [
      customization.CustomizationPatchSchema.parse({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: ORDER,
        value: {
          kind: 'total',
          label: 'Visits',
          relationId: LINK,
          operator: 'count',
          aggregandFieldId: v('hours'),
        },
      }),
    ],
  );
  assert.equal(refused.status, 'refused');
});
