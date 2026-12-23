/**
 * MANY-MAKERS-1 (a) through Customize, without PostgreSQL: a second button
 * between the same two record types has a name, a right and lines of its own;
 * the first keeps its IDs to the byte; one that reads the same lines, or none,
 * is refused in words. What the presses do is `test/postgres/many-makers*`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';
import { designed } from '../helpers/many-makers-world.js';
import { DOCGEN_PER_LINKED_SURFACE_READER } from '../../packages/canonical-model/src/document-generation.js';
import {
  COSTS,
  LINKED,
  REQUEST,
  bill,
  billCosts,
  costsTable,
  linkedTypes,
  makeJobs,
  manyMakersDesign,
  raiseRequest,
} from '../helpers/many-makers-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const b = DOCGEN_BILL;

/** Recorded as the service records it: against the definition it changes. */
function apply(member: Json, on: Json) {
  return customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
      on as never,
    ),
  ]);
}
function applied(on: Json, ...members: Json[]): Json {
  let authored = on;
  for (const member of members) {
    const outcome = apply(member, authored);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    authored = outcome.authored as Json;
  }
  return authored;
}
const refusal = (member: Json, on: Json) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
};
const types = applied(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json,
  {
    kind: 'changeSet',
    patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
  },
  costsTable(),
);
const buttons = (authored: Json) =>
  (authored.documentGenerations as { operationId: string }[]).map(
    ({ operationId }) => operationId,
  );

test('a record bills two of its tables onto one type of invoice, each button with its own right', () => {
  const first = applied(types, billWorkOrder());
  const both = applied(first, billCosts());
  assert.deepEqual(buttons(both).sort(), [COSTS.operation, b.operation].sort());
  const rows = (key: string, id: string) =>
    (both[key] as Json[]).filter((row) =>
      String(row[id]).includes('work_order_invoice'),
    );
  assert.deepEqual(
    rows('permissions', 'permissionId')
      .map((p) => p.permissionId)
      .sort(),
    [
      b.permission,
      COSTS.operation.replace(':operation.', ':permission.'),
    ].sort(),
  );
  // The first button keeps its bytes.
  const own = (authored: Json, key: string, id: string, value: string) =>
    canonicalize(
      (authored[key] as Json[]).find((row) => row[id] === value) as never,
    );
  for (const [key, id, value] of [
    ['documentGenerations', 'operationId', b.operation],
    ['operations', 'operationId', b.operation],
    ['permissions', 'permissionId', b.permission],
  ] as const)
    assert.equal(own(both, key, id, value), own(first, key, id, value));
  const outcome = apply(billCosts(), first);
  assert.ok(outcome.status === 'applied');
  const compiled = compileOpenItems(both as never, outcome.permissionBindings);
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});

test('both buttons in one change, in either order', () => {
  for (const [one, two] of [
    [billWorkOrder(), billCosts()],
    [billCosts(), billWorkOrder()],
  ] as const) {
    const authored = applied(types, {
      kind: 'changeSet',
      patches: [one, two],
    });
    assert.equal(new Set(buttons(authored)).size, 2);
    normalizeApplicationPackage(authored);
  }
});

test('the same lines, or the name of the first button, are refused in words', () => {
  const first = applied(types, billWorkOrder());
  assert.match(
    refusal(billWorkOrder({ label: 'Bill it again' }), first),
    /^CUSTOMIZE_DUPLICATE_LABEL: .* already exists\. Work order already has a button that creates a Invoice\.$/u,
  );
  assert.equal(
    refusal(billCosts({ label: ' bill WORK order ' }), first),
    'CUSTOMIZE_DUPLICATE_LABEL: Work order already has a button called Bill work order that creates a Invoice. Give this one a name of its own, so people can tell them apart.',
  );
  const both = applied(first, billCosts());
  assert.match(
    refusal(billCosts({ label: 'Bill costs again' }), both),
    /already has a button that creates a Invoice\.$/u,
  );
});

test('a recorded change replays to the same IDs; the first ID alone is as before', () => {
  const alone = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(billCosts()),
    types as never,
  ) as unknown as { ids: { operationId: string } };
  assert.equal(alone.ids.operationId, b.operation);
  const first = applied(types, billWorkOrder());
  const recorded = customization.preparePatchForRecording(
    customization.CustomizationPatchSchema.parse(billCosts()),
    first as never,
  );
  assert.equal(
    canonicalize(
      customization.preparePatchForRecording(recorded, types as never) as never,
    ),
    canonicalize(recorded as never),
  );
});

test('a long name keeps its difference in the ID', () => {
  const long = 'a'.repeat(40);
  const at = (table: string) =>
    customization.deriveGenerationIds(
      customization.DeclareDocumentGenerationSchema.parse(
        billCosts(
          { source: `northstar.app:entity.custom_${long}` },
          { relation: `northstar.app:relation.custom_${table}_parent` },
        ),
      ),
      () => true,
    );
  const [one, two] = [at(`${long}_one`), at(`${long}_two`)];
  assert.notEqual(one.operationId, two.operationId);
  assert.ok(one.stem.length <= 64 && two.stem.length <= 64);
});

const linked = applied(types, { kind: 'changeSet', patches: linkedTypes() });
const offers = (on: Json) =>
  customization.customizationTargets(on as never).documentGenerations ?? [];

test('(b) one for each linked record: every accepted one compiles, at its own reader', () => {
  const outcome = apply(makeJobs(), linked);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const [press] = (outcome.authored.operations as Json[]).filter(
    (o) => o.operationId === LINKED.operation,
  );
  assert.equal(press!.confirmation, 'humanRequired');
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  );
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const reader = (of: typeof compiled) =>
    of.bundle.releaseManifest.projections.find((p) =>
      p.familyId.endsWith('surface-manifest'),
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(reader(compiled), DOCGEN_PER_LINKED_SURFACE_READER);
  // Two plain buttons ask for no reader of their own.
  const two = apply(billCosts(), applied(types, billWorkOrder()));
  assert.ok(two.status === 'applied');
  const plain = compileOpenItems(two.authored as never, two.permissionBindings);
  assert.ok(plain.status === 'compiled');
  assert.ok(reader(plain) < DOCGEN_PER_LINKED_SURFACE_READER);
});

test('(b) what cannot be kept safe is refused in words', () => {
  const invalid = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: ';
  for (const [member, said] of [
    [
      makeJobs({ backLink: LINKED.jobProject }),
      'Choose a link on Job to Phase, so the new record points back.',
    ],
    [
      makeJobs({ repeat: 'eachPress' }),
      'Make jobs makes one record for each linked record once; it never makes a second one for the same record.',
    ],
    [
      makeJobs({
        perLinked: {
          link: LINKED.phaseProject,
          states: ['northstar.app:state.custom_phase_gone'],
        },
      }),
      'Choose the stages of Phase in which it gets a Job.',
    ],
    [
      makeJobs({
        perLinked: { link: LINKED.jobProject, states: [LINKED.approved] },
      }),
      'Make jobs makes a Job for each record that names a Project; choose three different record types.',
    ],
  ] as const)
    assert.equal(refusal(member, linked), invalid + said);
});

test('(b) the form and the assistant draft the same change, and read the same words', () => {
  const targets = offers(linked);
  const offer = customization.generationTargetFor(
    targets,
    LINKED.project,
    LINKED.job,
    LINKED.phaseProject,
  )!;
  assert.deepEqual(
    offer.forEach!.states.map(({ label }) => label),
    ['Planned', 'Approved', 'Dropped'],
  );
  const choice = {
    kind: 'declareDocumentGeneration',
    label: 'Make jobs',
    raiseFrom: LINKED.project,
    creates: LINKED.job,
    backLink: LINKED.jobPhase,
    copy: (makeJobs().target as { header: Json[] }).header,
    forEachLinked: { link: LINKED.phaseProject, states: [LINKED.approved] },
  };
  const drafted = customization.draftDocumentGenerationFromInput(
    { documentGenerations: targets },
    choice,
  );
  assert.deepEqual(
    drafted,
    customization.DeclareDocumentGenerationSchema.parse(makeJobs()),
  );
  assert.match(
    customization.documentGenerationSentence(offer, drafted),
    /creates a Job for each Phase that names it through Project, is Approved and has none yet, linked back to that Phase/u,
  );
  for (const [change, said] of [
    [
      { forEachLinked: { link: LINKED.phaseProject, states: [] } },
      /Choose the stages of Phase in which it gets a Job: Planned, Approved, Dropped\./u,
    ],
    [{ repeat: 'eachPress' }, /makes one only where there is none yet/u],
  ] as const)
    assert.throws(
      () =>
        customization.draftDocumentGeneration(targets, {
          ...choice,
          ...change,
        }),
      said,
    );
  const live = applied(linked, drafted as unknown as Json);
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(linked) as never,
    to: normalizeApplicationPackage(live) as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /“Make jobs” on “Project”: creates one “Job” for each “Phase” that names it through “Project”, is “Approved” and has none yet, linked back to that “Phase”, copying .*more than 50 is refused\..*A “Phase” the person may not see is counted, never named, and gets none\./u,
  );
  // There already: the same one is not offered again.
  assert.equal(
    customization.generationTargetFor(
      offers(live),
      LINKED.project,
      LINKED.job,
      LINKED.phaseProject,
    ),
    undefined,
  );
});

test('(a) the forms offer a second button with the lines that are free', () => {
  const requests = designed(manyMakersDesign().slice(0, 3));
  const between = (on: Json) =>
    customization.generationTargetFor(offers(on), b.order, REQUEST.entity);
  assert.equal(between(requests)!.beside, undefined);
  const first = applied(
    requests,
    raiseRequest('Request help', 'hours', 'work'),
  );
  const second = between(first)!;
  assert.equal(second.beside, 'Request help');
  const free = second.lineTables.map(({ fromLabel }) => fromLabel);
  assert.ok(free.includes('Costs') && !free.includes('Hours'));
  const choice = {
    kind: 'declareDocumentGeneration',
    label: 'Request goods',
    raiseFrom: b.order,
    creates: REQUEST.entity,
    backLink: REQUEST.backLink,
    copy: [
      {
        from: 'northstar.app:field.custom_work_order_name',
        to: 'northstar.app:field.custom_supply_request_name',
      },
    ],
  };
  assert.throws(
    () => customization.draftDocumentGeneration([second], choice),
    /“Request help” makes a Supply request from a Work order already\. Choose lines of its own/u,
  );
  const goods = raiseRequest('Request goods', 'costs', 'what');
  const { from, to, map } = (goods.target as { lines: Json }).lines as {
    from: string;
    to: string;
    map: Json[];
  };
  assert.deepEqual(
    customization.draftDocumentGeneration([second], {
      ...choice,
      copyLines: { from, to, copy: map },
    }),
    customization.DeclareDocumentGenerationSchema.parse(goods),
  );
});

test('(a) a button that copies no lines stands alone, in either order', () => {
  const requests = designed(manyMakersDesign().slice(0, 3));
  const plain = (label: string) => {
    const member = raiseRequest(label, 'hours', 'work');
    const { lines: _lines, ...target } = member.target as Json;
    void _lines;
    return { ...member, target };
  };
  const said = /already has a button that creates a Supply request\.$/u;
  assert.match(
    refusal(
      raiseRequest('Request help', 'hours', 'work'),
      applied(requests, plain('Request')),
    ),
    said,
  );
  assert.match(
    refusal(
      plain('Request'),
      applied(requests, raiseRequest('Request help', 'hours', 'work')),
    ),
    said,
  );
});

test('(a) a line table is not given a second type of invoice, also in one change; what is live stays', () => {
  const [record, more] = [designed(manyMakersDesign().slice(0, 3)), 'Bill it'];
  const saved = (on: Json, member: Json) => {
    const outcome = customization.applyCustomizationPatches(
      on,
      [
        customization.preparePatchForRecording(
          customization.CustomizationPatchSchema.parse(member),
          on as never,
        ),
      ],
      undefined,
      true,
    );
    return outcome.status === 'refused' ? outcome.message : outcome.status;
  };
  const one = bill('Bill hours', 'hours', 'work');
  const two = bill(more, 'hours', 'work', 'final_invoice');
  const said =
    'Hours are billed by Bill hours already, onto another type of invoice, and a line is billed once. Choose lines of another table.';
  const first = applied(record, one);
  assert.equal(saved(first, two), said);
  assert.match(
    saved(record, { kind: 'changeSet', patches: [one, two] }),
    /and a line is billed once/u,
  );
  // A change recorded before the rule is applied as it was accepted.
  assert.equal(buttons(applied(first, two)).length, 2);
});
