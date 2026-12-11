/**
 * G16-LINKED-READS-S2: a line's stored value reads a number of its own
 * header, one hop through the line table's parent link, and nothing else.
 * Compile and apply refuse with one sentence from one binder; the header's
 * edit names the lines it re-derives; a release that reads a header takes
 * rung 109. Each discriminating test names the check whose removal reds it
 * (test/evidence/G16-LINKED-READS-S2.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  declaresHeaderReads,
  HEADER_READ_OPERATION_READER,
} from '../../packages/canonical-model/src/header-reads.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bindLineTotals,
  evaluateDerivedField,
  parseCompiledDerivedFields,
  parseCompiledHeaderDependents,
} from '../../packages/canonical-model/src/line-totals.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import * as customization from '../../packages/customization/src/index.js';
import { derivedPinsMismatch } from '../../packages/postgres-provider/src/release-repository.js';
import {
  draftWorkLog,
  SUGGESTED_WORK_LOG_CHOICES,
} from '../../packages/customization/src/work-log.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  compileRental,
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
  const { authored, relationId } = withReferenceLink();
  const member = required(
    times(f(QUANTITY_PER), headerPath(QUANTITY, relationId)),
  );
  const sentence =
    "Show Quantity as a column instead; a stored value can only read this record's own header.";
  assert.equal(compileRefusal(member, authored), sentence);
  assert.equal(
    applyRefusal(member, authored),
    sentence,
    'a header read through a non-parent link was accepted at save',
  );
  // The same parent path is placed.
  assert.equal(
    applyRefusal(required(times(f(QUANTITY_PER), headerPath(QUANTITY)))),
    null,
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

test('G16-S2 amendment 3: a header the server writes itself (a work log) refuses the header read', () => {
  const base = linkedReadsPatched();
  const logged = customization.applyCustomizationPatches(base, [
    draftWorkLog(normalizeApplicationPackage(base) as never, {
      entityId: CONTRACT,
      ...SUGGESTED_WORK_LOG_CHOICES,
    }),
  ]);
  assert.ok(logged.status === 'applied', JSON.stringify(logged));
  const member = required(times(f(QUANTITY_PER), headerPath(QUANTITY)));
  const sentence =
    'A stored value cannot read its header when the server writes Rental contract or its lines itself; show Quantity as a column instead.';
  assert.equal(compileRefusal(member, logged.authored as Authored), sentence);
  assert.equal(
    applyRefusal(member, logged.authored as Authored),
    sentence,
    'a header the server writes directly was admitted as a header read',
  );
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

test('G16-S2 amendment 9: an empty header field leaves the value absent; the header value is read by its own field ID', () => {
  const field = {
    expression: times(f(QUANTITY_PER), headerPath(QUANTITY)) as never,
    precision: 18,
    scale: 2,
  };
  assert.deepEqual(
    evaluateDerivedField(field, { [QUANTITY_PER]: '2.5', [QUANTITY]: '4' }),
    { kind: 'value', value: '10', coefficient: 1000n },
  );
  assert.deepEqual(
    evaluateDerivedField(field, { [QUANTITY_PER]: '2.5', [QUANTITY]: null }),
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

test('G16-S2 compiler: the header edit carries its dependents, the line its header read and lock, and the release takes rung 109', () => {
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
