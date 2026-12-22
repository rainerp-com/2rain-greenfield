/**
 * ROLLUPS-S1 (docs/design-notes/ROLLUPS.md §4): a total may add a total of
 * the records that link to it, one level deep, on read. The binder admits
 * the project shape and refuses the rest by name; the compiled catalog pins
 * the inner total and raises the query floor; the approval text names it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  bindLineTotals,
  type CompiledRollup,
  lineTotalsReaderFloors,
  parseCompiledRollups,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  NESTED_AGGREGATE_QUERY_READER,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { bindValidationAggregate } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import {
  compileWorkOrders,
  LINK,
  ORDER,
  ORDER_GET,
  v,
  VISIT,
  type Authored,
} from '../helpers/filtered-aggregates-fixture.js';
import {
  m,
  MATERIALS,
  MATERIALS_PARENT,
  nestedPatches,
  ORDER_MATERIAL_COST,
  ORDER_PLANNED_HOURS,
  ORDER_SUB_HOURS,
  projectAuthored,
  selfLinkPatches,
  VISIT_MATERIAL_COST,
  VISIT_SUB_HOURS,
} from '../helpers/rollups-nested-fixture.js';

const bound = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const apply = (authored: Authored, patches: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    authored,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
};
const outer = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: ORDER,
  value: { kind: 'total', label: 'Outer', relationId: LINK, ...value },
});
const refusal = (authored: Authored) => {
  const result = bound(authored);
  assert.equal(result.status, 'refused', 'the binder admitted it');
  return (result as { message: string }).message;
};

test('ROLLUPS-S1: a work order adds its visits’ material totals; the inner total is pinned and the floor rises', () => {
  const result = bound(projectAuthored());
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const totals = result.binding.rollups.get(ORDER)!;
  const nested = totals.find((entry) => entry.fieldId === ORDER_MATERIAL_COST)!;
  assert.equal(nested.aggregandFieldId, undefined);
  assert.equal(nested.source, 'link');
  assert.equal(nested.aggregandTotal?.fieldId, VISIT_MATERIAL_COST);
  assert.equal(nested.aggregandTotal?.lineEntityId, MATERIALS);
  assert.equal(nested.aggregandTotal?.relationId, MATERIALS_PARENT);
  assert.equal(nested.aggregandTotal?.aggregandFieldId, m('cost'));
  // Inner: cost (18 digits) + 4 for 1000 lines; outer: + 4 for 1000 visits.
  assert.equal(nested.aggregandTotal?.precision, 22);
  assert.equal(nested.precision, 26);
  assert.equal(nested.scale, 2);
  assert.equal(result.binding.nestedAggregates, true);
  const floors = lineTotalsReaderFloors(
    normalizeApplicationPackage(projectAuthored()),
  )!;
  assert.equal(floors.nestedAggregates, true);
  assert.equal(
    lineTotalsReaderFloors(
      normalizeApplicationPackage(projectAuthored({ nested: false })),
    )!.nestedAggregates,
    false,
  );
  // The pinned shape round-trips; a twice-nested or field-and-total entry is refused.
  const parsed = parseCompiledRollups(JSON.parse(JSON.stringify(totals)));
  assert.deepEqual(parsed, totals);
  const twice = { ...nested, aggregandTotal: nested };
  assert.equal(parseCompiledRollups([twice]), null);
  assert.equal(
    parseCompiledRollups([{ ...nested, aggregandFieldId: v('hours') }]),
    null,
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
const queryFloor = (release: Compiled) =>
  release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  )!.requiredRuntimeCapability.minimumVersion;
function queries(release: Compiled) {
  const reference = release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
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
  return (
    chunks.length
      ? chunks.map(({ contentHash }) => decode(contentHash))
      : [manifest]
  ).flatMap(
    (part) => (part.queries as Record<string, unknown>[] | undefined) ?? [],
  );
}

test('ROLLUPS-S1: the compiled get pins the total of totals and takes the nested query reader', () => {
  const release = compiled(projectAuthored());
  assert.equal(
    queryFloor(release),
    NESTED_AGGREGATE_QUERY_READER,
    'a total of totals did not raise the query floor',
  );
  const get = queries(release).find(({ queryId }) => queryId === ORDER_GET)!;
  const pinned = (get.rollups as CompiledRollup[]).find(
    ({ fieldId }) => fieldId === ORDER_MATERIAL_COST,
  );
  assert.equal(pinned?.aggregandTotal?.fieldId, VISIT_MATERIAL_COST);
  // Without the total of totals the floor stays below the nested rung.
  assert.ok(
    queryFloor(compiled(projectAuthored({ nested: false }))) <
      NESTED_AGGREGATE_QUERY_READER,
  );
});

test('ROLLUPS-S1: refusals by name', () => {
  const base = projectAuthored({ nested: false });
  // A total of the record's OWN total, not of the records it counts.
  const own = apply(base, [nestedPatches[1]]);
  assert.equal(
    refusal(apply(own, [outer({ aggregandFieldId: ORDER_PLANNED_HOURS })])),
    'A total of totals reads a total of the records it counts.',
  );
  // A windowed inner total: its ends are the visit's own dates, which no
  // list authorizing the order's total selects.
  const windowed = apply(base, [
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: VISIT,
      value: {
        kind: 'total',
        label: 'Recent material',
        relationId: MATERIALS_PARENT,
        aggregandFieldId: m('cost'),
        window: {
          fieldId: m('used_on'),
          from: { fieldId: v('visit_date'), inclusive: true },
        },
      },
    },
  ]);
  assert.equal(
    refusal(
      apply(windowed, [outer({ aggregandFieldId: v('recent_material') })]),
    ),
    'A total of totals reads an inner total without a date window.',
    'a total of windowed totals was admitted',
  );
  // A validation cannot read a total of totals.
  const nested = projectAuthored();
  const message = bindValidationAggregate(
    normalizeApplicationPackage(nested) as never,
    ORDER,
    ORDER_MATERIAL_COST,
  );
  assert.equal(
    message,
    'A rule cannot read a total of totals yet: compare it on the page instead.',
    'a rule read a total of totals',
  );
  // A line table on a line table is refused in words.
  const lineOnLine = applyCustomizationPatches(base, [
    CustomizationPatchSchema.parse({
      kind: 'addLineTable',
      entity: MATERIALS,
      label: 'Pieces',
      fields: [{ label: 'Piece', type: 'text', required: true }],
    }),
  ]);
  assert.match(
    JSON.stringify(lineOnLine),
    /A line table cannot have its own line table: make it a record type that links here/u,
  );
});

test('ROLLUPS-S1: the total of totals binds whatever order its IDs sort in', () => {
  const normalized = normalizeApplicationPackage(projectAuthored());
  const rollups = (normalized as { rollups?: readonly { fieldId: string }[] })
    .rollups!;
  for (const order of [rollups, [...rollups].reverse()]) {
    const result = bindLineTotals({ ...normalized, rollups: order } as never);
    assert.equal(
      result.status,
      'bound',
      `the binder depended on the declaration order: ${JSON.stringify(result)}`,
    );
  }
});

test('ROLLUPS-S1: the approver reads the total of totals in words', () => {
  const from = projectAuthored({ nested: false });
  const to = projectAuthored();
  const text = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: from as never,
      storage: [],
      to: to as never,
    }),
  );
  assert.ok(
    text.includes(
      'as the sum of “Material cost” over the live Visit records that link to it',
    ),
    text.slice(0, 2000),
  );
});

test('ROLLUPS-S1 fix 1: a total of totals over a self-link binds, compiles, and the reader parses what the binder wrote', () => {
  const authored = projectAuthored({
    nested: false,
    extra: selfLinkPatches(),
  });
  const result = bound(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const totals = result.binding.rollups.get(ORDER)!;
  const nested = totals.find((entry) => entry.fieldId === ORDER_SUB_HOURS)!;
  assert.equal(nested.aggregandTotal?.fieldId, VISIT_SUB_HOURS);
  assert.equal(nested.aggregandTotal?.lineEntityId, nested.lineEntityId);
  // Binder -> reader: the pinned shape parses whole.
  const parsed = parseCompiledRollups(JSON.parse(JSON.stringify(totals)));
  assert.deepEqual(parsed, totals, 'the reader refused what the binder bound');
  // Compile -> catalog: the pinned get carries it, and it parses.
  const get = queries(compiled(authored)).find(
    ({ queryId }) => queryId === ORDER_GET,
  )!;
  const pinned = get.rollups as CompiledRollup[];
  assert.ok(parseCompiledRollups(pinned) !== null, 'the catalog is refused');
  assert.equal(
    pinned.find(({ fieldId }) => fieldId === ORDER_SUB_HOURS)?.aggregandTotal
      ?.fieldId,
    VISIT_SUB_HOURS,
  );
});

test('ROLLUPS-S1 fix 1: a total of totals past the line ceiling is refused in words', () => {
  const message = refusal(
    projectAuthored({
      nested: false,
      extra: selfLinkPatches(100_000),
    }),
  );
  assert.match(
    message,
    /A total of totals may read at most 1000000 lines in all/u,
  );
});
