/**
 * G16-LINKED-READS-S2: a line's stored value reads a number of its own
 * header, one hop through the line table's parent link, and nothing else.
 * Compile and apply refuse with one sentence from one binder; the header's
 * edit names the lines it re-derives; a release that reads a header takes
 * rung 114. Each discriminating test names the check whose removal reds it
 * (test/evidence/G16-LINKED-READS-S2.expected-red.json).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  declaresHeaderReads,
  HEADER_READ_OPERATION_READER,
} from '../../packages/canonical-model/src/header-reads.js';
import { guardRefusesState } from '../../packages/canonical-model/src/document-posting.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bindLineTotals,
  evaluateDerivedField,
  pathOperandKey,
  parseCompiledDerivedFields,
  parseCompiledHeaderDependents,
} from '../../packages/canonical-model/src/line-totals.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import * as customization from '../../packages/customization/src/index.js';
import { headerReadsStatus } from '../../packages/customization/src/apply/derived-value.js';
import { derivedPinsMismatch } from '../../packages/postgres-provider/src/release-repository.js';
import { progressEditTouchesHeaderRead } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  draftWorkLog,
  SUGGESTED_WORK_LOG_CHOICES,
} from '../../packages/customization/src/work-log.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import { progressFixture } from '../fixtures/progress-quantity.js';
import {
  compileRental,
  h,
  NS,
  op,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import {
  applyMembers,
  CONTRACT,
  COST_RATE,
  derived,
  headerPath,
  LINES,
  linkedReadsAuthored,
  linkedReadsPatched,
  linkedReadsWithApprovedChanges,
  linkedReadsWithWriters,
  MEMBERS,
  PARENT,
  PLANNED,
  PLANNED_REQUIRED,
  QUANTITY,
  QUANTITY_PER,
  REQUIRED,
} from '../helpers/linked-reads-s2-fixture.js';

type Json = Record<string, unknown>;
const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const times = (left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
const f = (fieldId: string) => ({ kind: 'field', fieldId });
const required = (expression: unknown) => derived(LINES, REQUIRED, expression);

/** Apply one more member: its refusal text, or null when it is placed. */
function applyRefusal(
  member: unknown,
  authored: Authored = linkedReadsPatched(),
): string | null {
  const result = applyMembers([member], authored);
  return result.status === 'refused' ? result.message : null;
}
/** The same declaration placed without the member's check: the compile's text. */
function compileRefusal(
  member: { value: { fieldId: string; expression: unknown } },
  authored: Authored = linkedReadsPatched(),
): string | null {
  const candidate = structuredClone(authored) as Json;
  candidate.derivedDecimals = [
    ...((candidate.derivedDecimals as unknown[] | undefined) ?? []),
    {
      schemaVersion: 'v6',
      fieldId: member.value.fieldId,
      entityId: LINES,
      expression: member.value.expression,
      rounding: 'halfAwayFromZero',
    },
  ];
  const result = bind(candidate as Authored);
  return result.status === 'refused' ? result.message : null;
}

/** A second, non-parent link from the lines to the same header type. */
function withReferenceLink(): { authored: Authored; relationId: string } {
  const result = customization.applyCustomizationPatches(
    linkedReadsPatched(),
    [
      {
        kind: 'addLink',
        entity: LINES,
        label: 'Template contract',
        target: CONTRACT,
        required: false,
      },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  const relation = (authored.relations as Json[]).find(
    (entry) =>
      (entry.sourceEntity as Json).targetId === LINES &&
      entry.relationId !== PARENT,
  );
  assert.ok(relation, 'the reference link was not added');
  return { authored, relationId: String(relation.relationId) };
}

test('G16-S2 binder: a line value reads its own header through the parent link; the header edit names its dependents and the line its header lock', () => {
  const result = bind(linkedReadsAuthored());
  assert.ok(result.status === 'bound', JSON.stringify(result));
  assert.deepEqual(result.binding.headerDependents?.get(CONTRACT), [
    {
      lineEntityId: LINES,
      relationId: PARENT,
      fieldIds: [PLANNED, QUANTITY].sort(),
    },
  ]);
  // Amendment 1: the line takes the header lock and the line maximum.
  assert.deepEqual(result.binding.totalled.get(LINES), [
    { relationId: PARENT, maximumLines: 1_000 },
  ]);
  assert.equal(result.binding.headerDependents?.has(LINES), false);
});

test('G16-S2 C4: a path through any link but the parent is refused at apply with the compile sentence', () => {
  // UNIVERSAL-CALCULATIONS-2 (a): a reference link of the line is now read
  // as a linked record (in its company, fixed once created), never as the
  // header: a path through it to a field the linked record does not have is
  // refused with the compile sentence, at apply too.
  const { authored, relationId } = withReferenceLink();
  const member = required(
    times(f(QUANTITY_PER), headerPath(QUANTITY_PER, relationId)),
  );
  const sentence =
    'Quantity per is not a field of the record this link points to.';
  assert.equal(compileRefusal(member, authored), sentence);
  assert.equal(
    applyRefusal(member, authored),
    sentence,
    'a header read through a non-parent link was accepted at save',
  );
  // The same parent path is placed; so is the linked record's own number.
  assert.equal(
    applyRefusal(required(times(f(QUANTITY_PER), headerPath(QUANTITY)))),
    null,
  );
  assert.equal(
    applyRefusal(
      required(times(f(QUANTITY_PER), headerPath(QUANTITY, relationId))),
      authored,
    ),
    null,
  );
});

test('G16-S2 fix round 2, item 1: one member applied alone (the upgrade replay) refuses a header read with the compile sentence', () => {
  // The upgrade replay applies members one by one through applyOne, with no
  // save re-check after them, so the member keeps its own check.
  const { authored, relationId } = withReferenceLink();
  const member = customization.CustomizationPatchSchema.parse(
    required(times(f(QUANTITY_PER), headerPath(QUANTITY_PER, relationId))),
  );
  assert.ok(member.kind === 'addDerivedValue');
  const outcome = customization.applyOne(structuredClone(authored), member, []);
  assert.equal(
    outcome && 'message' in outcome ? outcome.message : null,
    'Quantity per is not a field of the record this link points to.',
    'a header read applied alone was accepted without the compile sentence',
  );
});

test('G16-S2 C5: a header field classified above the stored value is refused (I6)', () => {
  // Custom fields are internal; the stored copy is made public.
  const authored = linkedReadsPatched();
  (authored.fields as Json[]).find(
    (field) => field.fieldId === REQUIRED,
  )!.classification = 'public';
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const sentence =
    'Required would show Quantity, which is internal; classify Required as internal too.';
  assert.equal(compileRefusal(member, authored), sentence);
  assert.equal(
    applyRefusal(member, authored),
    sentence,
    'a public value copying an internal header field was accepted',
  );
});

test('G16-S2 amendment 4: a header total, money or restricted field is never read through the hop', () => {
  // A total of the header's lines: the X12 staleness refusal, across the hop.
  const totalled = applyMembers([
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: CONTRACT,
      value: {
        kind: 'total',
        label: 'Total per',
        relationId: PARENT,
        aggregandFieldId: QUANTITY_PER,
      },
    },
  ]);
  assert.ok(totalled.status === 'applied', JSON.stringify(totalled));
  const total = `${NS}:field.custom_rental_contract_total_per`;
  assert.equal(
    applyRefusal(
      required(times(f(QUANTITY_PER), headerPath(total))),
      totalled.authored as Authored,
    ),
    'A stored derived value cannot read a total; compute it as a derived total of the record instead.',
    'a header total was read through the hop',
  );
  assert.equal(
    applyRefusal(required(times(f(QUANTITY_PER), headerPath(COST_RATE)))),
    'A stored value cannot read money from its header yet; Cost rate is money. Show it as a column instead.',
  );
  const restricted = linkedReadsPatched();
  (restricted.fields as Json[]).find(
    (field) => field.fieldId === QUANTITY,
  )!.classification = 'confidential';
  assert.equal(
    applyRefusal(
      required(times(f(QUANTITY_PER), headerPath(QUANTITY))),
      restricted,
    ),
    'Quantity is restricted, so a stored value cannot read it.',
  );
  // A derived total names no header (its terms read numbers of its record).
  assert.equal(
    customization.CustomizationPatchSchema.safeParse({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: CONTRACT,
      value: {
        kind: 'derivedTotal',
        label: 'Nope',
        scale: 2,
        expression: headerPath(QUANTITY),
      },
    }).success,
    true,
  );
});

// A work log adds entries to its own stream. A Create button, by contrast,
// inserts the target record directly. Exercise both with the same header.
const request = `${NS}:entity.custom_request`;
function contractWithRequest(): Authored {
  const result = applyMembers([
    {
      kind: 'addRecordType',
      label: 'Request',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
      ],
    },
    {
      kind: 'addLink',
      entity: CONTRACT,
      label: 'Request',
      target: request,
      required: false,
    },
  ]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}
const createContract = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Create contract',
  source: request,
  target: {
    kind: 'create',
    entity: CONTRACT,
    backLink: `${NS}:relation.custom_rental_contract_request`,
    header: [
      { from: `${NS}:field.custom_request_name`, to: h('name') },
      { from: `${NS}:field.custom_request_currency`, to: h('currency') },
    ],
  },
};

test('G16-S2 amendment 3: a header inserted by document generation refuses the header read', () => {
  const generated = applyMembers([createContract], contractWithRequest());
  assert.ok(generated.status === 'applied', JSON.stringify(generated));
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const sentence =
    'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.';
  assert.equal(
    compileRefusal(member, generated.authored as Authored),
    sentence,
  );
  assert.equal(
    applyRefusal(member, generated.authored as Authored),
    sentence,
    'a header the server writes directly was admitted as a header read',
  );
});

test('LABOUR-COST-1: an "all" role does not read a header whose read is given by name only, so the stored copy is refused', () => {
  const authored = linkedReadsPatched();
  const header = (authored.permissions as Json[]).find(
    (p) => p.permissionId === `${NS}:permission.custom_rental_contract_read`,
  )!;
  header.byNameOnly = true;
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  assert.equal(
    applyRefusal(member, authored),
    'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.',
    'line-totals assumed "all" holds a read given by name only',
  );
});

test('G16-S2: a work log writes separate entries and preserves a stored header read', () => {
  const placed = withRequired(contractWithRequest());
  const logged = customization.applyCustomizationPatches(placed, [
    draftWorkLog(normalizeApplicationPackage(placed) as never, {
      entityId: CONTRACT,
      ...SUGGESTED_WORK_LOG_CHOICES,
    }),
  ]);
  assert.ok(logged.status === 'applied', JSON.stringify(logged));
  assert.equal(bind(logged.authored as Authored).status, 'bound');
});

test('G16-S2 amendment 6: a role that reads the lines but not the header refuses the stored copy', () => {
  const authored = linkedReadsPatched();
  (authored.staffRoles as Json[]).push({
    roleKey: 'line-reader',
    label: 'Line reader',
    applicationPermissions: [
      `${NS}:permission.custom_rental_contract_lines_read`,
    ],
    manageStaff: false,
  });
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const sentence =
    'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
  assert.equal(compileRefusal(member, authored), sentence);
  assert.equal(applyRefusal(member, authored), sentence);
  // The same role with the header's read is admitted.
  const both = linkedReadsPatched();
  (both.staffRoles as Json[]).push({
    roleKey: 'line-reader',
    label: 'Line reader',
    applicationPermissions: [
      `${NS}:permission.custom_rental_contract_lines_read`,
      `${NS}:permission.custom_rental_contract_read`,
    ],
    manageStaff: false,
  });
  assert.equal(applyRefusal(member, both), null);
});

test('G16-S2 amendment 9: an empty header field leaves the value absent; the header value is read by its link and field ID', () => {
  const field = {
    expression: times(f(QUANTITY_PER), headerPath(QUANTITY)) as never,
    precision: 18,
    scale: 2,
  };
  assert.deepEqual(
    evaluateDerivedField(field, {
      [QUANTITY_PER]: '2.5',
      [pathOperandKey(PARENT, QUANTITY)]: '4',
    }),
    { kind: 'value', value: '10', coefficient: 1000n },
  );
  assert.deepEqual(
    evaluateDerivedField(field, {
      [QUANTITY_PER]: '2.5',
      [pathOperandKey(PARENT, QUANTITY)]: null,
      // UNIVERSAL-CALCULATIONS-2 fix (S1): a line field of the same ID is
      // never read as the header's.
      [QUANTITY]: '4',
    }),
    { kind: 'absent' },
  );
});

test('G16-S2 drafter: a line table is offered the numbers of its own header only; the header is offered none', () => {
  const { authored } = withReferenceLink();
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(authored) as never,
  );
  const line = targets.validationTargets?.find((t) => t.entityId === LINES);
  assert.deepEqual(
    line?.headerFields?.map(({ relationId, fieldId }) => [relationId, fieldId]),
    [
      [PARENT, QUANTITY],
      [PARENT, PLANNED],
    ],
    'the drafter offered a field outside the parent link, money or a total',
  );
  const header = targets.validationTargets?.find(
    (t) => t.entityId === CONTRACT,
  );
  assert.equal(header?.headerFields, undefined);
  assert.match(
    customization.DERIVED_VALUE_DRAFTER_GUIDANCE,
    /relationIds: \[the line table's parent link\]/u,
  );
});

type Compiled = Extract<
  ReturnType<typeof compileRental>,
  { status: 'compiled' }
>;
function compiled(authored: Authored): Compiled {
  const result = compileRental(authored);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  return result;
}
function catalog(release: Compiled, familyId: string, key: string) {
  const reference = release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!;
  const decode = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        release.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as Json;
  const manifest = decode(reference.artifactRoot);
  const chunks =
    (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
  const parts = chunks.length
    ? chunks.map(({ contentHash }) => decode(contentHash))
    : [manifest];
  return {
    entries: parts.flatMap((part) => (part[key] as Json[] | undefined) ?? []),
    whole: { [key]: parts.flatMap((part) => (part[key] as Json[]) ?? []) },
  };
}

test('G16-S2 compiler: the header edit carries its dependents, the line its header read and lock, and the release takes rung 114', () => {
  const authored = linkedReadsAuthored();
  const release = compiled(withoutBooks(authored));
  const { entries: operations, whole } = catalog(
    release,
    PROJECTION_FAMILY_IDS.operationCatalog,
    'operations',
  );
  const contract = (local: string) =>
    operations.find((entry) => entry.operationId === op(local))!
      .inputContract as Json;
  assert.deepEqual(contract('update').headerDependents, [
    {
      lineEntityId: LINES,
      relationId: PARENT,
      fieldIds: [PLANNED, QUANTITY].sort(),
    },
  ]);
  assert.equal(contract('create').headerDependents, undefined);
  const lineCreate = contract('lines_create');
  assert.ok(parseCompiledDerivedFields(lineCreate.derivedFields));
  assert.deepEqual(lineCreate.totalledRelations, [
    { relationId: PARENT, maximumLines: 1_000 },
  ]);
  assert.deepEqual(contract('lines_update').totalledRelations, [
    { relationId: PARENT, maximumLines: 1_000 },
  ]);
  assert.equal(declaresHeaderReads(authored), true);
  assert.deepEqual(postingOperationReaderFloors(authored), [
    HEADER_READ_OPERATION_READER,
  ]);
  assert.equal(
    release.bundle.releaseManifest.projections.find(
      (entry) => entry.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )!.requiredRuntimeCapability.minimumVersion,
    HEADER_READ_OPERATION_READER,
  );
  // Release integrity: catalog bytes that drop a dependent are refused.
  const definition = normalizeApplicationPackage(authored);
  assert.equal(derivedPinsMismatch(definition, whole, undefined), null);
  const dropped = structuredClone(whole);
  delete (
    (dropped.operations as Json[]).find(
      (entry) => entry.operationId === op('update'),
    )!.inputContract as Json
  ).headerDependents;
  assert.equal(
    derivedPinsMismatch(definition, dropped, undefined),
    op('update'),
    'catalog bytes without the header dependents were accepted',
  );
});

test('G16-S2 pinned readers: a path term and the dependents key are read exactly', () => {
  const path = {
    kind: 'path',
    relationIds: [PARENT],
    fieldId: QUANTITY,
  };
  const field = {
    classification: 'PUBLIC',
    fieldId: REQUIRED,
    precision: 18,
    scale: 2,
    rounding: 'halfAwayFromZero',
    expression: times(f(QUANTITY_PER), path),
  };
  assert.ok(parseCompiledDerivedFields([field]));
  for (const bad of [
    { ...path, relationIds: [PARENT, PARENT] },
    { ...path, relationIds: [] },
    { ...path, extra: true },
  ])
    assert.equal(
      parseCompiledDerivedFields([
        { ...field, expression: times(f(QUANTITY_PER), bad) },
      ]),
      null,
    );
  const dependent = {
    lineEntityId: LINES,
    relationId: PARENT,
    fieldIds: [QUANTITY],
  };
  assert.ok(parseCompiledHeaderDependents([dependent]));
  assert.equal(parseCompiledHeaderDependents([]), null);
  assert.equal(
    parseCompiledHeaderDependents([{ ...dependent, fieldIds: [] }]),
    null,
  );
  assert.equal(parseCompiledHeaderDependents([dependent, dependent]), null);
});

test('G16-S2 MFG C05: quantity required = quantity per x the header quantity is accepted and compiles', () => {
  const result = applyMembers(MEMBERS);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  compiled(result.authored as Authored);
  // Not read: the planned required value (the second line value) is placed
  // after the header value it reads.
  assert.equal(
    (
      result.status === 'applied' &&
      ((result.authored as Json).derivedDecimals as Json[]).map(
        (entry) => entry.fieldId,
      )
    ).toString(),
    [PLANNED, REQUIRED, PLANNED_REQUIRED].toString(),
  );
});

// ---------------------------------------------------------------------------
// Fix round (docs/execution/reviews/G16-LINKED-READS-S2-review.md, 1-7).
// ---------------------------------------------------------------------------

const one = { kind: 'decimalLiteral', value: '1' };
const fieldOf = (authored: Authored, fieldId: string) =>
  (authored.fields as Json[]).find((field) => field.fieldId === fieldId)!;
/** The package with the line value that reads the header quantity placed. */
function withRequired(authored: Authored = linkedReadsPatched()): Authored {
  const result = applyMembers(
    [required(times(f(QUANTITY_PER), headerPath(QUANTITY)))],
    authored,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}
/** A copy of the header-reading value: Planned required = Required x 1. */
const copied = derived(LINES, PLANNED_REQUIRED, times(f(REQUIRED), one));
/** A role whose only grant is one new query of the lines. */
function withLineQuery(
  authored: Authored,
  query: { selections: readonly string[]; filterOn?: string } | { sum: string },
): Authored {
  const permission = `${NS}:permission.custom_rental_contract_lines_narrow_read`;
  const queryId = `${NS}:query.custom_rental_contract_lines_narrow`;
  const reference = (targetId: string) => ({
    kind: 'fieldReference',
    schemaVersion: 'v6',
    targetId,
  });
  const list = (authored.queries as Json[]).find(
    (entry) =>
      entry.queryId === `${NS}:query.custom_rental_contract_lines_list`,
  )!;
  (authored.permissions as Json[]).push({
    action: 'read',
    kind: 'permissionDefinition',
    label: 'Narrow lines read',
    permissionId: permission,
    resource: { kind: 'entityReference', schemaVersion: 'v6', targetId: LINES },
    schemaVersion: 'v6',
  });
  (authored.queries as Json[]).push(
    'selections' in query
      ? {
          ...structuredClone(list),
          queryId,
          permission: { ...(list.permission as Json), targetId: permission },
          ...(query.filterOn
            ? {
                filter: {
                  field: reference(query.filterOn),
                  kind: 'fieldComparisonPredicate',
                  operator: 'greaterThanOrEqual',
                  schemaVersion: 'v6',
                  value: {
                    kind: 'exactDecimalValue',
                    schemaVersion: 'v6',
                    value: '10',
                  },
                },
              }
            : {}),
          selections: query.selections.map((fieldId, index) => ({
            field: reference(fieldId),
            kind: 'querySelection',
            orderKey: 10 * (index + 1),
            schemaVersion: 'v6',
            selectionId: `${NS}:selection.custom_rental_contract_lines_narrow_${String(index + 1)}`,
          })),
        }
      : {
          aggregate: {
            field: reference(query.sum),
            kind: 'queryAggregateSelection',
            operator: 'sum',
            schemaVersion: 'v6',
            selectionId: `${NS}:selection.custom_rental_contract_lines_narrow_sum`,
          },
          kind: 'queryDefinition',
          maximumResultCount: 1,
          module: list.module,
          parameters: [],
          permission: { ...(list.permission as Json), targetId: permission },
          queryId,
          queryType: 'aggregate',
          schemaVersion: 'v6',
          sourceEntity: list.sourceEntity,
          tier: 'q1',
        },
  );
  (authored.staffRoles as Json[]).push({
    roleKey: 'narrow-reader',
    label: 'Narrow reader',
    applicationPermissions: [permission],
    manageStaff: false,
  });
  return authored;
}

test('G16-S2 fix round 1: a public value copying a header-reading value is refused (I6 through the row)', () => {
  const authored = linkedReadsPatched();
  fieldOf(authored, PLANNED_REQUIRED).classification = 'public';
  const placed = withRequired(authored);
  const sentence =
    'Planned required would show Quantity, which is internal; classify Planned required as internal too.';
  assert.equal(
    compileRefusal(copied, placed),
    sentence,
    'the compile admitted a public copy of a header-reading value',
  );
  assert.equal(
    applyRefusal(copied, placed),
    sentence,
    'a public value copying the header through another line value was accepted',
  );
  // Classified internal, the same copy is placed.
  assert.equal(applyRefusal(copied, withRequired()), null);
});

test('G16-S2 fix round 1: a role reading only the copy of a header-reading value must read the header', () => {
  const placed = withRequired(
    withLineQuery(linkedReadsPatched(), {
      selections: [QUANTITY_PER, PLANNED_REQUIRED],
    }),
  );
  const sentence =
    'Everyone who can see Planned required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
  assert.equal(
    compileRefusal(copied, placed),
    sentence,
    'the compile admitted a reader of the copy without the header read',
  );
  assert.equal(
    applyRefusal(copied, placed),
    sentence,
    'a reader of the copy, without the header read, was admitted',
  );
});

test('G16-S2 fix round 2: a sum of the value is never a read (a stored value is optional); a filter on it is a read', () => {
  // A derived value is optional, and an aggregate query sums only a
  // required field, so no role can hold a sum of the value at all.
  assert.throws(
    () =>
      normalizeApplicationPackage(
        withLineQuery(linkedReadsPatched(), { sum: REQUIRED }),
      ),
    /CANON_QUERY_AGGREGATE_OPTIONAL_UNSUPPORTED/u,
    'an aggregate query summed an optional (derived) value',
  );
  // A role whose query selects only the line's inputs but keeps the lines
  // whose value passes a bound learns the value's range: that is a read.
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const authored = withLineQuery(linkedReadsPatched(), {
    selections: [QUANTITY_PER],
    filterOn: REQUIRED,
  });
  const sentence =
    'Everyone who can see Required must be able to see Quantity on Rental contract; give every role that reads the lines a read of Rental contract first.';
  assert.equal(
    compileRefusal(member, authored),
    sentence,
    'the compile admitted a role filtering on the value without the header read',
  );
  assert.equal(
    applyRefusal(member, authored),
    sentence,
    'a role filtering on the value, without the header read, was admitted',
  );
});

test('G16-S2 fix round 2: a total of the value on any record but its header, over its own lines, is refused', () => {
  const { authored, relationId } = withReferenceLink();
  const total = (relation: string, aggregand = REQUIRED) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: CONTRACT,
    value: {
      kind: 'total',
      label: 'Required total',
      relationId: relation,
      aggregandFieldId: aggregand,
    },
  });
  const sentence =
    "A total of a value that shows Rental contract's numbers can only be shown on Rental contract, over its own lines.";
  const placed = withRequired(authored);
  // At save, after the value is placed.
  assert.equal(
    applyRefusal(total(relationId), placed),
    sentence,
    "a total over another link showed the header's number to that record's readers",
  );
  // At save and at compile, when a total of a copy was there first.
  const first = applyMembers(
    [copied, total(relationId, PLANNED_REQUIRED)],
    authored,
  );
  assert.ok(first.status === 'applied', JSON.stringify(first));
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  assert.equal(
    compileRefusal(member, first.authored as Authored),
    sentence,
    'the compile admitted a total that shows the header elsewhere',
  );
  assert.equal(
    applyRefusal(member, first.authored as Authored),
    sentence,
    'a header read was accepted under a total that shows it elsewhere',
  );
  // On the header, over its own lines, the total is placed.
  assert.equal(applyRefusal(total(PARENT), placed), null);
});

test('G16-S2 fix round 6: a later change that breaks a bound header read is refused at save', () => {
  const placed = withRequired(contractWithRequest());
  const generated = applyMembers([createContract], placed);
  assert.deepEqual(
    generated.status === 'refused' ? generated.message : generated.status,
    'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.',
    'a generator writing a header its lines read was accepted at save',
  );
  // A change that keeps the read bound is accepted.
  assert.equal(
    applyMembers(
      [
        {
          kind: 'addField',
          entity: CONTRACT,
          field: { label: 'Notes', type: 'text' },
        },
      ],
      placed,
    ).status,
    'applied',
  );
});

test('G16-S2 fix round 2, item 1: the save re-check binds once per save, whatever the number of changes before it, under the sandbox limit', () => {
  // Every save replays the whole chain. After the header read, 300 plain
  // changes follow; the re-check must bind the final candidate once, not
  // once per change (one bind is ~0.3 s: 300 of them is the 90 s limit).
  const header = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const chain = (changes: number) =>
    [
      header,
      ...Array.from({ length: changes }, (_, index) => ({
        kind: 'addField',
        entity: CONTRACT,
        field: { label: `Note ${String(index)}`, type: 'text' },
      })),
    ].map((member) => customization.CustomizationPatchSchema.parse(member));
  const save = (changes: number) => {
    let binds = 0;
    const started = performance.now();
    const result = customization.applyCustomizationPatches(
      linkedReadsPatched(),
      chain(changes),
      undefined,
      true,
      (authored) => {
        binds += 1;
        return headerReadsStatus(authored);
      },
    );
    return { result, binds, elapsed: performance.now() - started };
  };
  const few = save(10);
  const many = save(300);
  assert.equal(few.result.status, 'applied', JSON.stringify(few.result));
  assert.equal(many.result.status, 'applied', JSON.stringify(many.result));
  assert.deepEqual(
    [few.binds, many.binds],
    [1, 1],
    'the save re-check bound the package once per change',
  );
  assert.ok(
    many.elapsed <
      customization.SANDBOX_DEFAULT_LIMITS.wallClockLimitMilliseconds,
    `a save after 300 changes took ${String(many.elapsed)} ms`,
  );
});

test('G16-S2 fix round 2, item 1: a change set is judged whole; a set that breaks a bound read is refused as the last change', () => {
  const placed = withRequired(contractWithRequest());
  const result = customization.applyCustomizationPatches(placed, [
    customization.CustomizationPatchSchema.parse({
      kind: 'addField',
      entity: CONTRACT,
      field: { label: 'Notes', type: 'text' },
    }),
    customization.CustomizationPatchSchema.parse(createContract),
  ]);
  assert.deepEqual(
    result.status === 'refused'
      ? [result.patchIndex, result.message]
      : result.status,
    [
      1,
      'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.',
    ],
    'a generator writing the header after another change was accepted',
  );
});

/**
 * Fix round 2, item 5: the progress fixture (a repair approval whose lines
 * authorize hours) with a header Quantity its lines read. `cap` makes the
 * measure's cap (Hours) the header-reading value; otherwise a new value,
 * Planned hours, reads it.
 */
function progressWithHeaderRead(cap: boolean, through = false): Authored {
  const source = `${NS}:entity.custom_repair_approval`;
  const sourceLines = `${source}_lines`;
  const field = (local: string) =>
    `${NS}:field.custom_repair_approval_${local}`;
  const result = customization.applyCustomizationPatches(
    progressFixture(),
    [
      {
        kind: 'addField',
        entity: source,
        field: { label: 'Quantity', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: sourceLines,
        field: { label: 'Hours per', type: 'decimal', scale: 2 },
      },
      ...(cap && !through
        ? []
        : [
            {
              kind: 'addField',
              entity: sourceLines,
              field: { label: 'Planned hours', type: 'decimal', scale: 2 },
            },
          ]),
      derived(
        sourceLines,
        field(cap && !through ? 'lines_hours' : 'lines_planned_hours'),
        times(f(field('lines_hours_per')), {
          kind: 'path',
          relationIds: [`${NS}:relation.custom_repair_approval_lines_parent`],
          fieldId: field('quantity'),
        }),
      ),
      // Fix round 3, item 1: the cap reads the header through another value.
      ...(through
        ? [
            derived(
              sourceLines,
              field('lines_hours'),
              times(f(field('lines_planned_hours')), one),
            ),
          ]
        : []),
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}
const compileProgress = (authored: Authored) =>
  compileRental(authored, customization.customPermissionBindings(authored));

test('G16-S2 fix round 2, item 5: a progress cap never reads its header (a header edit would lower it under its done quantity with no floor)', () => {
  const capped = compileProgress(progressWithHeaderRead(true));
  assert.deepEqual(
    capped.status === 'compiled'
      ? 'compiled'
      : capped.diagnostics.map((entry) => [entry.path, entry.rule]),
    [
      [
        '$.progressMeasures',
        'A measure requires a stored exact quantity and a stored unit identity on its source line.',
      ],
    ],
    'a progress cap that reads its header compiled',
  );
  // Another value of the source line may read the header.
  assert.equal(
    compileProgress(progressWithHeaderRead(false)).status,
    'compiled',
  );
});

test('G16-S2 fix round 3, item 1: a progress cap never reads its header through another value of its line', () => {
  // Hours = Planned hours x 1, Planned hours = Hours per x header Quantity:
  // a header edit re-derives Planned hours, then Hours, with no floor.
  const through = compileProgress(progressWithHeaderRead(true, true));
  assert.deepEqual(
    through.status === 'compiled'
      ? 'compiled'
      : through.diagnostics.map((entry) => [entry.path, entry.rule]),
    [
      [
        '$.progressMeasures',
        'A measure requires a stored exact quantity and a stored unit identity on its source line.',
      ],
    ],
    'a progress cap reading its header through another value compiled',
  );
});

test('G16-S2 fix round 2, item 5: no progress edit carries header dependents, so its runtime refusal is a backstop', () => {
  // A floor edit is an update of a source line, which is a parent-scoped
  // child (bindProgress), and a child owns no lines (normalize), so no
  // floor edit has lines that read it. The header edit that does is no
  // progress edit.
  const release = compileProgress(progressWithHeaderRead(false));
  assert.ok(release.status === 'compiled');
  const { entries: operations } = catalog(
    release,
    PROJECTION_FAMILY_IDS.operationCatalog,
    'operations',
  );
  const floors = operations.filter(
    (entry) => (entry.progress as Json | undefined)?.action === 'floor',
  );
  const dependents = operations.filter(
    (entry) => (entry.inputContract as Json | undefined)?.headerDependents,
  );
  assert.ok(floors.length > 0 && dependents.length > 0);
  assert.deepEqual(
    floors.filter((entry) => dependents.includes(entry)),
    [],
    'a progress edit carries header dependents',
  );
  const nested = customization.applyCustomizationPatches(
    progressFixture(),
    [
      {
        kind: 'addLineTable',
        entity: `${NS}:entity.custom_repair_approval_lines`,
        label: 'Parts',
        fields: [{ label: 'Part', type: 'text' }],
      },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.notEqual(nested.status, 'applied', 'a line table owned lines');
});

test('G16-S2 I4: a header value never reads its lines, so no line -> header -> line circle can form', () => {
  assert.equal(
    applyRefusal(
      derived(CONTRACT, PLANNED, times(f(QUANTITY), headerPath(QUANTITY_PER))),
    ),
    "Show Quantity per as a column instead; a stored value can only read this record's own header.",
    'a header value read its own lines',
  );
});

test('G16-S2 I5: a header field named as a bare field (no link) stays refused at compile', () => {
  assert.equal(
    compileRefusal(required(times(f(QUANTITY_PER), f(QUANTITY)))),
    'An operand is a decimal, money or quantity field of the same record with a declared currency.',
  );
});

test('G16-S2 fix round 4: a progress edit refuses only when it holds a field its lines read', () => {
  const dependents = [{ fieldIds: [QUANTITY] }];
  assert.equal(
    progressEditTouchesHeaderRead(dependents, { [`${NS}:field.notes`]: 'x' }),
    false,
    'a progress edit of a field no line reads was refused',
  );
  assert.equal(
    progressEditTouchesHeaderRead(dependents, { [QUANTITY]: '3' }),
    true,
  );
  assert.equal(
    progressEditTouchesHeaderRead(undefined, { [QUANTITY]: '3' }),
    false,
  );
});

test('G16-S2 fix round 7: no reader of a change document reads its values but the workflow condition reader, by declared field', () => {
  // Re-derived line values ride on the header's change document as
  // `line.<id>.<field>`. The TypeScript readers of that table take only its
  // keys and principal; the one function that returns values
  // (workflow_condition_documents) keeps the fields a condition declares,
  // and is granted to the workflow worker alone.
  const files = execFileSync(
    'git',
    ['grep', '-l', 'trust_business_change_documents', '--', 'packages', 'apps'],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter((file) => /^(?:packages|apps)\/[^/]+\/src\//u.test(file))
    .sort();
  assert.deepEqual(files, [
    // OUTSIDE-1-A1: which records changed last, in what order; see below.
    'packages/postgres-provider/src/asked-of-last.ts',
    // HIRE-CORRECT-1: whether two agreed dates were ever changed, yes or no.
    'packages/postgres-provider/src/billing-corrected.ts',
    // LAST-RULES-1: whether a line stood on a record when a bill was written; see below.
    'packages/postgres-provider/src/bought-cost-read.ts',
    // BUY-FROM-LIST-1: when an order was made, beside its last price.
    'packages/postgres-provider/src/buying-orders.ts',
    // CANCELLED-CHARGES-1: when a record was cancelled; see below.
    'packages/postgres-provider/src/called-off-times.ts',
    // CHOICE-MEMORY-1: which change wrote a field last, when, and whether a person
    // did; it asks for the field's key and takes no value out of it.
    'packages/postgres-provider/src/choice-memory.ts',
    // COUNT-ORDER-2: how many lines one action took out of a count; see below.
    'packages/postgres-provider/src/count-lines-out.ts',
    'packages/postgres-provider/src/docgen-time.ts',
    // PAPER-NAMES-1: what a linked record said when a bill was issued; see below.
    'packages/postgres-provider/src/document-linked-names.ts',
    // DEMAND-1: what an expected number said first; see below.
    'packages/postgres-provider/src/expected-read.ts',
    // PAY-FILE-1: who changed a field lately, and when; see below.
    'packages/postgres-provider/src/field-changed.ts',
    // EXCEL-IN-1: which changes one press wrote, by their type and ID only.
    'packages/postgres-provider/src/file-import-jobs.ts',
    // EXCEL-IN-1: which record went when its import was taken back, by revision.
    'packages/postgres-provider/src/file-row-records.ts',
    // NUMBER-OWN-1: when a record was made, for “the oldest first”.
    'packages/postgres-provider/src/give-numbers.ts',
    // MONEY-ASKS-1: which action issued a hold; see below.
    'packages/postgres-provider/src/held-worth.ts',
    'packages/postgres-provider/src/inventory-posting-service.ts',
    // SAY-ENTRY-1: which journals were posted on a day, by their ID; see below.
    'packages/postgres-provider/src/journal-turn-back.ts',
    // PRICE-LIST-ANY-1: which order was made last, for the last price paid.
    'packages/postgres-provider/src/last-paid-price.ts',
    // LINES-FOLLOW-1: whether a person made a line, yes or no; see below.
    'packages/postgres-provider/src/line-maker.ts',
    // SMALL-GAPS-275: the highest number of a series that was written over;
    // SHOP-PLAN-3: since when work is done; see below.
    'packages/postgres-provider/src/module-runtime-interpreter.ts',
    // FIND-AND-NOTICE-1: when what a view goes by last changed; see below.
    'packages/postgres-provider/src/notice-read.ts',
    // EXPLAIN-1: who said that an entry is right, and when; no value.
    'packages/postgres-provider/src/odd-source-read.ts',
    'packages/postgres-provider/src/open-accounts.ts',
    // LOST-UNIT-1B: which press an undo takes back, and what was credited since,
    // by their operation, key and time only.
    'packages/postgres-provider/src/press-steps.ts',
    // LOST-UNIT-2: who pressed first, and when, no value.
    'packages/postgres-provider/src/press-told.ts',
    // HISTORY-1: the list of changes itself; see below.
    'packages/postgres-provider/src/record-changes-read.ts',
    'packages/postgres-provider/src/record-merge-state.ts',
    // RECORD-TREE-4: which record a link of a tree led to, and since when; see below.
    'packages/postgres-provider/src/record-tree-stays-read.ts',
    // LINES-AT-ONCE-1: which record a request made, by its IDs only; see below.
    'packages/postgres-provider/src/record-with-lines.ts',
    'packages/postgres-provider/src/return-credit-plan.ts',
    // FIRST-PAGE-1: on which day a record came into its stage; see below.
    'packages/postgres-provider/src/step-due-read.ts',
    'packages/postgres-provider/src/step-notes.ts',
    // STEPS-2: which presses posted, by their operation and key only.
    'packages/postgres-provider/src/step-postings.ts',
    'packages/postgres-provider/src/stock-count-route.ts',
    'packages/postgres-provider/src/stock-number-trace.ts',
    'packages/postgres-provider/src/supplied-line-words.ts',
    'packages/postgres-provider/src/trust/postgres-trust-service.ts',
    // SMALL-GAPS-275: when a record came into the stages that mean done.
    'packages/postgres-provider/src/unbilled-lines-read.ts',
    'packages/postgres-provider/src/verification-leftovers.ts',
    // WAITING-STOCK-1: when a line was made, for “the one that waits longest”.
    'packages/postgres-provider/src/waiting-stock.ts',
    // OUTSIDE-1-A4: whether words were agreed to, yes or no; see below.
    'packages/postgres-provider/src/words-agreed.ts',
    // SHOP-PLAN-2: whether the plan's own press left a date; see below.
    'packages/postgres-provider/src/work-plan-dates.ts',
    'packages/postgres-provider/src/workflow-consumer.ts',
    'packages/postgres-provider/src/workflow-execution.ts',
  ]);
  // By name, so a new reader moves none of the questions below.
  const source = (name: string) => {
    const file = `packages/postgres-provider/src/${name}.ts`;
    assert.ok(files.includes(file), `${name} reads no change document`);
    return readFileSync(file, 'utf8');
  };
  // COUNT-ORDER-2: it counts records by the action that wrote them, no value.
  assert.doesNotMatch(
    source('count-lines-out'),
    /\bchanges\b/u,
    'the lines taken out of a count read a change document’s values',
  );
  // EXCEL-IN-1: what belongs to the press that made a record, before that is
  // taken back: presses, types and IDs, and no value.
  assert.doesNotMatch(
    source('file-import-jobs'),
    /\bd\.changes\b/u,
    'an import reads a change document’s values',
  );
  assert.doesNotMatch(
    source('file-row-records'),
    /\bchanges\b/u,
    'what went with an import reads a change document’s values',
  );
  // OUTSIDE-1-A1: it finds the records that changed last, by type and outcome,
  // and reads what they are now from their own rows.
  assert.doesNotMatch(
    source('asked-of-last'),
    /\bchanges\b/u,
    'the count of the last records reads a change document’s values',
  );
  // LINES-AT-ONCE-1: whether a request of its own made a record: it returns the
  // record's ID and the request's, and no value.
  const withLines = source('record-with-lines');
  assert.doesNotMatch(
    withLines,
    /\bchanges\b/u,
    'a record with its lines reads a change document’s values',
  );
  assert.deepEqual(
    withLines.match(/`SELECT [^`]*?FROM platform\.\w+/gu)?.length,
    3,
    'a record with its lines asks the database something new',
  );
  // RECORD-TREE-4: it returns the IDs that the links of a tree led to, chosen by
  // a parameter, and the company a new record names; no other value. Who may see
  // which of those records is asked of each afterwards.
  assert.deepEqual(
    source('record-tree-stays-read')
      .match(
        /\bd\.changes\b[^\n]*|c->>'fieldId' = [^\n]*|made->>'fieldId'[^\n]*/gu,
      )
      ?.map((line) => line.trim()),
    [
      'd.changes) made',
      "made->>'fieldId' = 'legalEntityId')) AS company,",
      'd.changes) c',
      "c->>'fieldId' = ANY($5::text[])",
    ],
    'where a record was reads a change document’s values elsewhere',
  );
  // PAPER-NAMES-1: it returns old values, of the fields given to it and no
  // other, and is given only fields and links the person may read now.
  const names = source('document-linked-names');
  assert.deepEqual(
    [
      names.match(/\bd\.changes\b[^\n]*/gu),
      names.match(/AND c->>'fieldId'[^\n]*/gu),
    ],
    [
      ['d.changes) c', 'd.changes) c'],
      [
        "AND c->>'fieldId' = ANY($6::text[])",
        "AND c->>'fieldId' = $5 AND c #>> '{oldState,value}' = ANY($6::text[])`,",
      ],
    ],
    'a paper reads a change document’s values elsewhere',
  );
  // PARTNER-CODES-1: and which records named one of the asked ones by one link,
  // on the day of the paper: their IDs, and no value.
  assert.match(
    names,
    /`SELECT DISTINCT d\.record_id AS record\n\s+FROM platform\.trust_business_change_documents d\n/u,
    'the records that named a thing return something of a change document',
  );
  assert.match(
    names,
    /!farAccess\.field\(column\.fieldId\)\n\s+\) \{\n\s+unseen\.add\(placeToken\(column\)\);\n\s+continue;/u,
    'a paper asks for the old words of a field before asking for the right',
  );
  // HIRE-CORRECT-1: it answers whether one of the declared date fields, chosen
  // by a parameter, was changed. It selects a constant, and no value.
  const corrected = source('billing-corrected');
  assert.deepEqual(
    corrected.match(/\bd\.changes\b[^\n]*/gu),
    ["d.changes) c WHERE c->>'fieldId'=ANY($5::text[])"],
    'the correction of a bill reads a change document’s values elsewhere',
  );
  assert.match(
    corrected,
    /`SELECT 1 FROM platform\.trust_business_change_documents d\n/u,
    'the correction of a bill returns something of a change document',
  );
  // LAST-RULES-1: it compares the record a line stood on, by the link chosen by a
  // parameter, with the one a bill names, and answers with the two IDs asked of.
  const bought = source('bought-cost-read');
  assert.deepEqual(
    [
      bought.match(/\bd\.changes\b[^\n]*/gu),
      bought.match(/AND c->>'fieldId'[^\n]*/gu),
      bought.match(/c #>>[^\n]*/gu),
      bought.match(/WHERE s\.record[^\n]*/gu),
    ],
    [
      ["d.changes) c WHERE c->>'fieldId' = a.field)),", 'd.changes) c'],
      ["AND c->>'fieldId' = $5"],
      ["c #>> '{newState,value}'", "c #>> '{oldState,value}' END AS record"],
      ['WHERE s.record = a.record`,'],
    ],
    'what a bill cost reads a change document’s values elsewhere',
  );
  assert.match(
    bought,
    /`SELECT a\.line, a\.bill\n\s+FROM jsonb_to_recordset/u,
    'what a bill cost returns something of a change document',
  );
  // PAY-FILE-1: it asks whether one field, chosen by a parameter, was changed,
  // and answers with the change's ID, its instant and its person, no value.
  const lately = source('field-changed');
  assert.deepEqual(
    [
      lately.match(/\bd\.changes\b[^\n]*/gu),
      lately.match(/\bc->[^\n]*/gu),
      lately.match(/SELECT d\.[\s\S]*?FROM platform\.trust_business[^\n]*/gu),
    ],
    [
      ['d.changes) c', 'd.changes) c'],
      [
        "c->>'fieldId' = $3",
        "c->'oldState' IS DISTINCT FROM c->'newState'",
        "c->'newState'->>'representation' = 'REDACTED'))",
        "c->>'fieldId' = 'recordLifecycle')",
      ],
      [
        `SELECT d.change_document_id::text AS id, d.recorded_at AS at,
              coalesce(d.initiating_human_id, CASE WHEN d.execution_principal_kind = 'HUMAN'
                THEN d.execution_principal_id END)::text AS person,
              d.execution_principal_kind = 'AGENT' AS agent, count(*) OVER ()::int AS many
         FROM platform.trust_business_change_documents d`,
      ],
    ],
    'who changed a field lately is told with something of its value',
  );
  // SHOP-PLAN-2: it compares the last value of a date with the one the person's
  // own plan read, and answers with the revision and the ID of that change.
  const planned = source('work-plan-dates');
  assert.deepEqual(
    [planned.match(/\bt\.changes\b[^\n]*/gu), planned.match(/\bc->[^\n]*/gu)],
    [
      ['t.changes) c'],
      [
        "c->'newState'->>'value' = asked.date AS stands",
        "c->>'fieldId' = asked.field",
        "c->'oldState' IS DISTINCT FROM c->'newState'",
      ],
    ],
    'the dates of a plan read a change document’s values elsewhere',
  );
  assert.match(
    planned,
    /`SELECT asked\.at::text AS at, d\.revision::text AS revision,\n\s+d\.change_document_id::text AS document\n\s+FROM unnest/u,
    'the dates of a plan return something of a change document but its number',
  );
  // FIRST-PAGE-1: it compares the stage field, chosen by a parameter, with the
  // stage the record is in now, and answers with a day and the record's ID.
  const late = source('step-due-read');
  assert.deepEqual(
    [late.match(/\bd\.changes\b[^\n]*/gu), late.match(/c->>'fieldId'[^\n]*/gu)],
    [['d.changes) c'], ["c->>'fieldId' = $8"]],
    'Late reads a change document’s values elsewhere',
  );
  // CALENDAR-SET-1: the moment stands apart, for its day goes by the calendar of
  // that moment.
  assert.match(
    late,
    /const began =\n\s+'CASE WHEN moved\.state = \$5 THEN moved\.at WHEN moved\.at IS NULL AND \$9 THEN made\.at END';/u,
    'the moment a stage began is something else than a moment',
  );
  assert.match(
    late,
    /`SELECT asked\.id,\n\s+to_char\(\(\(\$\{began\}\) AT TIME ZONE \$\{its\.zone\} - \$\{its\.boundary\}\)::date, 'YYYY-MM-DD'\) AS day\n\s+FROM unnest/u,
    'Late returns something of a change document but a day',
  );
  // FIND-AND-NOTICE-1: it asks whether a field the view goes by was changed, of
  // records this person's own read has just listed, and answers with a record's
  // ID and an instant. A view that goes by a field kept from them lists none.
  const notice = source('notice-read');
  assert.deepEqual(
    [notice.match(/\bd\.changes\b[^\n]*/gu), notice.match(/\bc->[^\n]*/gu)],
    [
      ['d.changes) c'],
      [
        "c->>'fieldId' = ANY($5::text[])",
        "c->'newState' IS DISTINCT FROM c->'oldState'))",
      ],
    ],
    'a notice reads a change document’s values elsewhere',
  );
  assert.match(
    notice,
    /`SELECT d\.record_id AS id, max\(d\.recorded_at\) AS at\n\s+FROM platform\.trust_business_change_documents d\n/u,
    'a notice returns something of a change document but a time',
  );
  assert.ok(
    notice.indexOf('await recordsOf(at, queryId, telling)') <
      notice.indexOf('await lastChanged(at, told)'),
    'a notice asks when a record changed before reading it as the person',
  );
  // SAY-ENTRY-1: it asks which journals were posted on one day and takes their
  // IDs, no value; each is then read in this company and as this person.
  const turned = source('journal-turn-back');
  assert.doesNotMatch(turned, /\bchanges\b|\b(?:oldState|newState)\b/u);
  assert.match(
    turned,
    /`SELECT DISTINCT d\.record_id AS id FROM platform\.trust_business_change_documents d\n/u,
    'taking back returns something of a change document but whose it is',
  );
  // MONEY-ASKS-1: it finds the action that issued a hold and takes the
  // sentence that action wrote, no value of the document; the figures in it
  // only for one who may read every list they come from.
  const held = source('held-worth');
  assert.doesNotMatch(held, /\bchanges\b|\b(?:oldState|newState)\b/u);
  assert.deepEqual(
    held.match(/SELECT [^\n]*trust_business_change_documents[^\n]*/gu),
    [
      "SELECT i.metadata->$3->>'value' AS said FROM platform.trust_business_change_documents d",
    ],
    'what a hold says reads more of a change document than its action',
  );
  assert.match(
    held,
    /about\.length && about\.every\(\(one\) => told\.has\(one\)\)\n\s+\? rows\[0\]\.said/u,
    'what a hold says is told before asking for the right',
  );
  // LINES-FOLLOW-1: it asks whether a document is there and selects nothing.
  const maker = source('line-maker');
  assert.deepEqual(
    [
      maker.match(/\bd\.changes\b|\b(?:oldState|newState)\b/gu),
      maker.match(/SELECT[^\n]*/gu),
    ],
    [null, ['SELECT FROM platform.trust_business_change_documents d']],
    'who made a line is told as more than yes or no',
  );
  // OUTSIDE-1-A4: it asks whether an entry is there by its key, which holds a
  // digest, and selects neither the words nor who agreed.
  const agreed = source('words-agreed');
  assert.deepEqual(
    [
      agreed.match(/\bd\.changes\b[^\n]*|\b(?:oldState|newState)\b/gu),
      agreed.match(/SELECT[^\n]*/gu),
    ],
    [
      ['d.changes @> $3::jsonb) AS agreed`,'],
      [
        'SELECT EXISTS (',
        'SELECT FROM platform.trust_business_change_documents d',
      ],
    ],
    'what was agreed to is told as more than yes or no',
  );
  // WAITING-STOCK-1: the day and hour a line or its record was made, no more.
  const waiting = source('waiting-stock');
  assert.deepEqual(
    [
      waiting.match(/\bd\.changes\b|\b(?:oldState|newState)\b/gu),
      waiting.match(/SELECT (?:min\()?d\.[^\n]*/gu),
    ],
    [
      null,
      [
        'SELECT min(d.recorded_at) AS made',
        'SELECT min(d.recorded_at) AS made',
      ],
    ],
    'the order of waiting lines reads more of a change document than its time',
  );
  // HISTORY-1: the one reader that shows values. It takes them out in one
  // place, and only after asking whether this person's own read of the record,
  // or of the line, answers with that very field. A line's value on its
  // header's document is asked of the line; record-changes.test.ts and
  // change-history.test.ts prove both, and two controls remove the question.
  const listed = source('record-changes-read');
  assert.equal(
    listed.match(/\b(?:oldState|newState)\.value \?\? null/gu)?.length,
    2,
    'the list of changes takes values out in a second place',
  );
  assert.ok(
    listed.indexOf('!subject.readable.has(fieldId) ||') <
      listed.indexOf('from: oldState.value ?? null') &&
      listed.includes('!subject.readable.has(fieldId) ||'),
    'the list of changes takes a value out before asking for the right',
  );
  // DEMAND-1: whether the press or a person made an expected number, and what it
  // said first: its thing, its two days and the number itself, never the reason
  // or another field. Who asks may read each of them whole (`mayReadWhole`).
  const expected = source('expected-read');
  assert.deepEqual(
    [
      expected.match(/\bd\.changes\b[^\n]*/gu),
      expected.match(/AND c\.value->>'fieldId'[^\n]*/gu),
      expected.match(/const countedOf = [\s\S]*?\n\];/gu),
    ],
    [
      ['d.changes) c(value)'],
      ["AND c.value->>'fieldId' = ANY($5::text[])"],
      [
        `const countedOf = (numbers: ExpectedNumbers) => [
  numbers.thing,
  numbers.day,
  numbers.likely,
  ...(numbers.until ? [numbers.until] : []),
];`,
      ],
    ],
    'expected numbers read another value of a change document',
  );
  // BUY-FROM-LIST-1: an order's ID and the instant of its first document.
  assert.doesNotMatch(source('buying-orders'), /\bchanges\b/u);
  // NUMBER-OWN-1: the instant of a record's first document, no value.
  const given = source('give-numbers');
  assert.doesNotMatch(given, /\bchanges\b/u);
  assert.match(
    given,
    /SELECT min\(d\.recorded_at\) AS made\n\s+FROM platform\.trust_business_change_documents d\n/u,
  );
  // LOT-SERIAL-2: which document moved a number: its type and ID, no value.
  assert.doesNotMatch(source('stock-number-trace'), /\bchanges\b/u);
  // STEPS-2: which documents a press posted: their operation, no value.
  assert.doesNotMatch(source('step-postings'), /\bchanges\b/u);
  // LOST-UNIT-1B: which press, its key, person and moment, no value.
  assert.doesNotMatch(source('press-steps'), /\bchanges\b/u);
  // LOST-UNIT-2: which press was faster, its person and moment, no value, and
  // only after this person's own read of the record answered.
  const told = source('press-told');
  assert.doesNotMatch(told, /\bchanges\b/u);
  const since = told.slice(told.indexOf('async changedSince('));
  const asks =
    'if (!(await recordSeen(view, company, record))) return null;\n      const context';
  assert.ok(
    since.includes(asks) &&
      since.indexOf(asks) <
        since.indexOf('FROM platform.trust_business_change_documents') &&
      told.includes('({ recordId }) => recordId === record.recordId) ?? null'),
    'who pressed first is told before asking for the right to the record',
  );
  // RETURN-CREDIT-1: when a credit was issued, and whether a line has a first
  // document of its own: its keys and the instant, no value.
  assert.doesNotMatch(source('return-credit-plan'), /\bchanges\b/u);
  // PUBLISH-SPEED-3-CLEANUP, moved by PUBLISH-RETRY-1 out of release
  // verification into verification-leftovers.ts (BATCH-249): the probe
  // leftover check takes from a change document only whether it archives the
  // record (one fixed containment) and the legalEntityId it sets; the raw
  // `changes` column never comes back.
  const verification = source('verification-leftovers');
  assert.match(
    verification,
    /const ARCHIVES = `'\[\{"fieldId": "archiveStatus", "newState": \{"state": "VALUE", "value": true\}\}\]'::jsonb`;/u,
  );
  assert.deepEqual(
    verification.match(/\bd\.changes\b[^\n]*/gu),
    ['d.changes @> ${ARCHIVES} AS archives,', 'd.changes) AS c'],
    'release verification reads a change document’s values elsewhere',
  );
  assert.match(
    verification,
    /FROM jsonb_array_elements\(d\.changes\) AS c\n\s+WHERE c->>'fieldId' = 'legalEntityId'\n\s+LIMIT 1\) AS legal_entity_id,/u,
    'release verification returns more than a probe record’s archive flag and legal entity',
  );
  assert.equal(
    verification.match(/\bchanges\b(?=\s*(?:,|FROM|$))/gmu),
    null,
    'release verification returns a change document’s raw changes',
  );
  // AGEING-STATEMENTS-1 (BATCH-253): the open accounts page takes one value
  // from a change document, the new state of the item's own lifecycle field,
  // chosen by a parameter; the raw `changes` never come back.
  const accounts = source('open-accounts');
  assert.deepEqual(
    accounts.match(/\.changes\b[^\n]*/gu),
    ['.changes) c'],
    'the open accounts page reads a change document’s values elsewhere',
  );
  assert.match(
    accounts,
    /\(SELECT c#>>'\{newState,value\}' FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c->>'fieldId'=\$5 LIMIT 1\) AS state,/u,
    'the open accounts page returns more than one declared field',
  );
  assert.match(accounts, /^\s+auditFieldId\(stateFieldId\),$/mu);
  // MERGE-RECORDS-1: a merge reads back only the two values it wrote itself,
  // from the documents that carry them: where the duplicate leads and its
  // stock posting. The raw `changes` never come back.
  const merges = source('record-merge-state');
  assert.deepEqual(
    merges.match(/\.changes\b[^\n]*/gu),
    [
      '.changes) c) merged',
      `.changes @> '[{"fieldId":"mergedInto"}]'::jsonb`,
      // Whether a record was merged at all: no value comes back.
      `.changes @> '[{"fieldId":"mergedInto"}]'::jsonb`,
      // Whether goods that came back went on from it: no value comes back.
      '.changes @> $4::jsonb LIMIT 1`,',
    ],
    'a merge reads a change document’s values elsewhere',
  );
  assert.deepEqual(
    [...merges.matchAll(/c->>'fieldId'='(\w+)'/gu)].map((m) => m[1]),
    ['mergedInto', 'mergedStock'],
    'a merge returns more than where a duplicate leads',
  );
  // INVOICE-WORDS-1: the issue fence asks which fields of a drafted line
  // changed since it was billed. The database compares the values; only the
  // names of the changed fields come back.
  const words = source('supplied-line-words');
  assert.deepEqual(
    words.match(/\.changes\b[^\n]*/gu),
    [
      '.changes) made',
      '.changes) c',
      '.changes) c',
      '.changes) c',
      '.changes) c',
    ],
    'the issue fence reads a change document’s values elsewhere',
  );
  // SUPPLIED-ISSUE-1: for old rows the company is compared inside the
  // join only, never returned to the caller as an edited field value.
  assert.match(
    words,
    /p\.company=coalesce\(\s+i\.policy_inputs#>>'\{legalEntityId,value\}',\s+\(SELECT made#>>'\{newState,value\}' FROM jsonb_array_elements\(d\.changes\) made\s+WHERE made->>'fieldId'='legalEntityId' LIMIT 1\),\s+CASE WHEN NOT p\.twice THEN p\.company END\)\)/u,
    'the issue fence lost the company comparison or a shared ID borrowed a company',
  );
  assert.deepEqual(
    words.match(/\$\{historyAt\('\$\d+'\)\}/gu),
    ["${historyAt('$4')}", "${historyAt('$5')}", "${historyAt('$9')}"],
    'each lookup of a supplied line has to match its company',
  );
  // SALES-TAX-T3A: the last asks which fields were blank before the change
  // (a tax code a person had to type). Names of fields too, never a value.
  assert.match(
    words,
    /AS fields,\n\s+array\(SELECT c->>'fieldId' FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c#>>'\{oldState,state\}' IN \('CLEARED','ABSENT'\)\n\s+OR c#>>'\{oldState,state\}' = 'VALUE' AND c#>>'\{oldState,value\}' = ''\) AS blank\n\s+FROM platform\.trust_business_change_documents d\n/u,
    'the issue fence returns more than the names of fields that were blank',
  );
  // Its two comparisons answer with a line’s ID, and with a count and a yes.
  assert.deepEqual(words.match(/client\.query<\{ (?:line_id|told)[^}]*\}>/gu), [
    'client.query<{ line_id: string }>',
    'client.query<{ told: string; moved: boolean }>',
  ]);
  assert.match(
    words,
    /`SELECT DISTINCT a\.line_id\n\s+FROM jsonb_to_recordset\(/u,
  );
  assert.match(
    words,
    /`SELECT count\(DISTINCT d\.revision\)::text AS told,\n\s+coalesce\(bool_or\(EXISTS \(\n/u,
  );
  assert.match(
    words,
    /`SELECT d\.record_id, d\.revision::text,\n\s+array\(SELECT c->>'fieldId' FROM jsonb_array_elements\(d\.changes\) c\n/u,
    'the issue fence returns more than the names of changed fields',
  );
  // HOURS-TO-BILL-1: billing approved time asks when a record entered its
  // approved state: the new state of its own lifecycle field, chosen by a
  // parameter, and the second it was recorded; nothing else comes back.
  const billed = source('docgen-time');
  assert.deepEqual(
    billed.match(/\.changes\b[^\n]*/gu),
    ['.changes) c'],
    'billing time reads a change document’s values elsewhere',
  );
  assert.match(
    billed,
    /`SELECT c#>>'\{newState,value\}' AS state,\n\s+floor\(extract\(epoch FROM d\.recorded_at\)\)::text AS second\n\s+FROM platform\.trust_business_change_documents d\n/u,
    'billing time returns more than one declared field',
  );
  assert.match(billed, / AND c->>'fieldId'=\$5\n/u);
  assert.match(billed, /auditFieldId\(stateFieldId\)\]/u);
  // SMALL-GAPS-275: “Ready to bill” compares the stage field, chosen by a
  // parameter, with the stages the owner named, and answers with the record's
  // ID and an instant.
  const ready = source('unbilled-lines-read');
  assert.deepEqual(
    [
      ready.match(/\bd\.changes\b[^\n]*/gu),
      ready.match(/c->>'fieldId'[^\n]*/gu),
    ],
    [['d.changes) c'], ["c->>'fieldId'=$5"]],
    'Ready to bill reads a change document’s values elsewhere',
  );
  assert.match(
    ready,
    /`SELECT r\.id, to_char\(coalesce\(came\.at, made\.at\) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS\.US"Z"'\) AS since\n\s+FROM unnest/u,
    'Ready to bill returns something of a change document but an instant',
  );
  // CANCELLED-CHARGES-1: of the one field that is the stage it answers with the
  // moment of a change and what kind of stage it led to, never the value; of
  // the link of a line, which record it left and when, for its own reads only.
  const calledOff = source('called-off-times');
  assert.deepEqual(
    [
      calledOff.match(/\bd\.changes\b[^\n]*/gu),
      calledOff.match(/c->>'fieldId'[^\n]*/gu),
      calledOff.match(/\b(?:oldState|newState)\b[^\n]*/gu),
    ],
    [
      ['d.changes) c', 'd.changes) c'],
      ["c->>'fieldId'=$5", "c->>'fieldId'=$5"],
      [
        "newState,value}'=ANY($6::text[]) THEN 'off'",
        "newState,value}'=ANY($7::text[]) THEN 'closed' ELSE 'on' END AS \"to\"",
        "oldState,value}' AS was",
        "oldState,value}' IS NOT NULL",
      ],
    ],
    'when a record was cancelled says more of a change document',
  );
  // SMALL-GAPS-275: the next number of a series looks at one field, the number
  // itself, chosen by a parameter, in documents that made a move, and answers
  // with the highest one of each company. Its caller gives the next one.
  // SHOP-PLAN-3: the plan compares the one field that is the stage, chosen by a
  // parameter, and answers with the ID of done work and the moment it was done.
  const series = source('module-runtime-interpreter');
  assert.equal(series.match(/trust_business_change_documents/gu)?.length, 4);
  assert.deepEqual(
    [
      series.match(/\bd\.changes\b[^\n]*/gu),
      series.match(/\b[cm]->>'fieldId'[^\n]*/gu),
    ],
    [
      ['d.changes) c', 'd.changes) m', 'd.changes) c', 'd.changes) c'],
      [
        "c->>'fieldId' = $5",
        "m->>'fieldId' = $6)",
        "c->>'fieldId' = $6",
        "c->>'fieldId' = $5",
      ],
    ],
    'the next number or the plan reads a change document’s values elsewhere',
  );
  assert.deepEqual(
    series.match(/\bc#>>'\{(?:old|new)State,value\}'[^\n]*/gu),
    [
      // The next number, as above.
      "c#>>'{oldState,value}'), (c#>>'{newState,value}')) v(text)",
      "c#>>'{newState,value}' = ANY($7::text[])) IS TRUE",
      "c#>>'{oldState,value}' = ANY($7::text[])) IS NOT TRUE`,",
      "c#>>'{newState,value}' = ANY($6::text[])) IS TRUE",
      "c#>>'{oldState,value}' IS NOT NULL",
      "c#>>'{oldState,value}' = ANY($6::text[])) IS NOT TRUE",
    ],
    'the plan does more with a stage than compare it',
  );
  assert.equal(
    series.match(/auditFieldId\(derivedStateFieldId\(/gu)?.length,
    2,
    'the plan asks the history for another field than the stage',
  );
  assert.match(
    series,
    /`SELECT DISTINCT d\.record_id AS id\n\s+FROM platform\.trust_business_change_documents d/u,
    'what still stands returns something of a change document but an ID',
  );
  assert.match(
    series,
    /`SELECT asked\.id, ceil\(extract\(epoch FROM coalesce\(moved\.at, made\.at\)\)\)::text AS since\n\s+FROM unnest/u,
    'since when work is done returns something but a moment',
  );
  assert.equal(
    series.match(
      /`?SELECT d\.recorded_at AS at\n\s+FROM platform\.trust_business_change_documents d/gu,
    )?.length,
    2,
  );
  assert.match(
    series,
    /`SELECT r\.company, max\(n\.digits::numeric\)::text AS highest\n\s+FROM unnest/u,
    'the next number returns something of a change document but the highest',
  );
  // STEPS-1: a repeated request says again which step stayed undone: the one
  // member its own action stored under that step's ID, chosen by a parameter.
  const undone = source('step-notes');
  assert.deepEqual(
    undone.match(/\.changes\b[^\n]*/gu),
    ['.changes) WITH ORDINALITY c(value, at)', '.changes) c(value)'],
    'the notes of a step read a change document’s values elsewhere',
  );
  assert.match(
    undone,
    /`SELECT c\.value#>'\{newState,value,undone\}' AS undone\n\s+FROM platform\.trust_business_change_documents d,\n/u,
    'the notes of a step return more than what stayed undone',
  );
  assert.match(undone, / AND c\.value->>'fieldId'=ANY\(\$4::text\[\]\)\n/u);
  // LOST-SAYS-1: an undo asks how the steps of a press ended and on which
  // record: those two members under the steps' own IDs, and no value beside.
  assert.match(
    undone,
    /`SELECT c\.value->>'fieldId' AS field,c\.value#>>'\{newState,value,outcome\}' AS outcome,\n\s+c\.value#>>'\{newState,value,targetRecordId\}' AS record\n\s+FROM/u,
    'an undo reads more than how a step ended and on which record',
  );
  assert.match(undone, / AND c\.value->>'fieldId'=ANY\(\$4::text\[\]\) AND c/u);
  const keys = new Set([
    'tenant_id',
    'environment_id',
    'change_document_id',
    'invocation_id',
    'release_id',
    'release_content_hash',
    'domain_event_id',
    'outbox_id',
    'action_id',
    'record_type',
    'record_id',
    'execution_principal_id',
  ]);
  // OWNER-COUNT-1 (COUNT-BOOKS-1): a count's Review asks only which transaction last changed
  // one declared field of a line. It returns the record and that transaction,
  // and tests `changes` for the field's ID alone: no recorded value.
  const counting = source('stock-count-route');
  assert.deepEqual(
    counting.match(/\bd\.changes\b[^\n]*/gu),
    ['d.changes) c'],
    'a stock count reads a change document’s values elsewhere',
  );
  assert.match(
    counting,
    /SELECT DISTINCT ON \(d\.record_id\) d\.record_id AS line, d\.writer_xid::text AS xid\n\s+FROM platform\.trust_business_change_documents d\n[^`]*AND EXISTS \(SELECT FROM jsonb_array_elements\(d\.changes\) c\n\s+WHERE c->>'fieldId' = \$5\)\n\s+ORDER BY d\.record_id, d\.revision DESC`/u,
    'a stock count returns more than who changed a field when',
  );
  assert.deepEqual(
    counting.match(/\bc->[^\n]*/gu),
    ["c->>'fieldId' = $5)"],
    'a stock count reads more than a changed field’s ID',
  );
  for (const file of files.slice(
    files.indexOf('packages/postgres-provider/src/verification-leftovers.ts'),
  )) {
    const read = [
      ...readFileSync(file, 'utf8').matchAll(
        /\bchange\.([a-z_]+)\b(?!\s*\()/gu,
      ),
    ]
      .map((match) => match[1]!)
      .filter((column) => !['old', 'new'].includes(column));
    assert.deepEqual(
      read.filter((column) => !keys.has(column)),
      [],
      `a change document's values reach a reader in ${file}`,
    );
  }
  const condition = readFileSync(
    'db/migrations/0098_condition_trigger_states.sql',
    'utf8',
  );
  assert.match(condition, /WHERE audit \? \(change->>'fieldId'\)\)/u);
  assert.match(
    condition,
    /GRANT EXECUTE ON FUNCTION platform\.workflow_condition_documents\(text, uuid, uuid, bigint, uuid, bigint\)\n {2}TO north_star_workflow_worker;/u,
  );
});

test('G16-S2 fix round 3: no approved change writes a header with lines (its edit holds only in the first state, where no change approval applies)', () => {
  const { authored } = linkedReadsWithWriters();
  const update = (authored.operations as Json[]).find(
    (operation) => operation.operationId === op('update'),
  )!;
  assert.deepEqual(
    ((update.precondition as Json).value as Json).value,
    `${NS}:state.custom_rental_contract_draft`,
  );
  const gate = (whileIn: string) =>
    applyMembers(
      [
        {
          kind: 'requireApproval',
          entity: CONTRACT,
          changes: true,
          whileIn: [whileIn],
        },
      ],
      authored,
    );
  const first = gate('Draft');
  assert.equal(
    first.status === 'refused' && first.message,
    'Name the lifecycle states, other than the first, in which edits need an approval.',
  );
  // A later state may be named, but no edit of the header holds there.
  assert.equal(gate('Released').status, 'applied');
});

test('BATCH-262: a header with lines whose edits are approved in a later stage does not compile, and no owner gets there another way', () => {
  const sentence =
    'What was approved, posted, signed or decided is never edited afterwards, so Rental contract cannot have both editing while it is “Released” and the approval of “Release”: take one of the two away.';
  // The shape Customize cannot make: the edit held open in every stage.
  const forced = linkedReadsWithApprovedChanges();
  const compiled = compileRental(forced.authored, forced.permissionBindings);
  assert.deepEqual(
    compiled.status === 'compiled'
      ? 'compiled'
      : compiled.diagnostics.map((entry) => [entry.path, entry.rule]),
    [['$.operations.precondition', sentence]],
    'an approved change may write a header with lines',
  );
  // Without the approval of the move, the approval of the edits is named.
  const alone = structuredClone(forced.authored) as Json;
  for (const machine of alone.stateMachines as Json[])
    for (const move of machine.transitions as Json[])
      if ((machine.entity as Json).targetId === CONTRACT) delete move.approval;
  const edits = compileRental(alone as Authored, forced.permissionBindings);
  assert.deepEqual(
    edits.status === 'compiled'
      ? 'compiled'
      : edits.diagnostics.map((entry) => entry.rule),
    [
      sentence.replace(
        'the approval of “Release”',
        'the approval of its edits',
      ),
    ],
    'an approved change may write a header with lines',
  );

  // The approval first and the lines after it: the lines close the stage.
  const [type, lines] = [`${NS}:entity.custom_jobs`, 'Parts'];
  const parse = (patches: readonly unknown[]) =>
    patches.map((patch) => customization.CustomizationPatchSchema.parse(patch));
  const job = customization.applyCustomizationPatches(
    linkedReadsPatched(),
    parse([
      {
        kind: 'addRecordType',
        label: 'Jobs',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: type,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Released' }],
        transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
      },
      {
        kind: 'requireApproval',
        entity: type,
        changes: true,
        whileIn: ['Released'],
      },
    ]),
  );
  assert.ok(job.status === 'applied', JSON.stringify(job));
  const withLines = customization.applyCustomizationPatches(
    job.authored,
    parse([
      {
        kind: 'addLineTable',
        entity: type,
        label: lines,
        fields: [{ label: 'Part', type: 'text' }],
      },
    ]),
  );
  assert.ok(withLines.status === 'applied', JSON.stringify(withLines));
  /** The stages, past the first, in which a header with lines is edited. */
  const open = (authored: Json) => {
    const headers = new Set(
      (authored.relations as Json[])
        .filter((link) => link.ownership === 'parentScopedChild')
        .map((link) => (link.targetEntity as Json).targetId),
    );
    return (authored.stateMachines as Json[])
      .filter((machine) => headers.has((machine.entity as Json).targetId))
      .map((machine) => {
        const entity = (machine.entity as Json).targetId as string;
        const edit = (authored.operations as Json[]).find(
          ({ effect }) =>
            (effect as Json).kind === 'updateRecordEffect' &&
            ((effect as Json).entity as Json).targetId === entity,
        )!;
        const [app, local] = String(machine.machineId).split(':');
        return [
          entity.split(':entity.')[1],
          (machine.states as Json[])
            .filter(
              ({ stateId }) =>
                stateId !== (machine.initialState as Json).targetId &&
                !guardRefusesState(
                  edit.precondition,
                  `${app!}:derived_state_field.${local!}`,
                  String(stateId),
                ),
            )
            .map(({ label }) => label),
        ];
      })
      .sort();
  };
  // Nor a shipped one: each is edited in its first stage alone, and Customize
  // neither adds a stage to it nor opens one.
  assert.deepEqual(open(withLines.authored as Json), [
    ['bookkeeping_draft', []],
    ['custom_jobs', []],
    ['purchase_order', []],
    ['sales_order', []],
  ]);
});
