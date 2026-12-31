import { workflowStartWords } from '../../packages/customization/src/workflow-start-words.js';
import '../helpers/use-orders-design.js';
import { releaseVerificationBinding } from '../../packages/postgres-provider/src/release-verification-service.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import { workflowServingBindingsMatch } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { engineTransitionMoves } from '../../packages/canonical-model/src/engine-transition-moves.js';
import {
  compilerInput,
  mustCompile,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { canonicalize } from '@north-star/canonical-model';

import * as customization from '../../packages/customization/src/index.js';
import { workflowPromptSection } from '../../packages/customization/src/ai-draft.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  WORKFLOW_TRIGGER_MEMBERS,
  WorkflowDefinitionSchema,
  workflowTriggerMember,
  type WorkflowTriggerMember,
} from '../../packages/canonical-model/src/schemas.js';
import {
  WORKFLOW_TRIGGER_EVENT_FIELDS,
  WORKFLOW_TRIGGER_READER,
  WorkflowFixtureEventSchema,
  fixtureEventMatchesTrigger,
  workflowEventDeclaration,
  workflowTriggerDrafterLines,
  workflowTriggerReaderFloor,
} from '../../packages/canonical-model/src/workflow-trigger-events.js';
import {
  CLOCK_TRIGGER_SURFACE_READER,
  MAIL_TRIGGER_SURFACE_READER,
  ENGINE_FACT_TRIGGER_READER,
  ENGINE_TRANSITION_TRIGGER_READER,
  RECORD_CREATED_TRIGGER_READER,
  RECORD_TRANSITIONED_TRIGGER_READER,
  SCHEDULED_FIELD_EVENT_TYPE,
  SCHEDULED_FIELD_TRIGGER_READER,
} from '../../packages/canonical-model/src/workflows.js';
import {
  deriveScheduleRegistration,
  localWallInstant,
  resolveScheduleInstant,
  scheduleDigest,
  scheduleFieldContract,
  scheduleOffsetRefusal,
  workflowScheduleFieldTargets,
} from '../../packages/canonical-model/src/workflow-schedule.js';
import {
  BOOKING_COMMITMENT_STATE_FACT,
  BOOKING_COMMITMENT_VALUES,
} from '../../packages/canonical-model/src/booking.js';
import {
  assertWorkflowTriggers,
  workflowEngineFactTargets,
  workflowTransitionTargets,
} from '../../packages/compiler/src/workflows.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  occurrenceMatchesDefinition,
  recordStartSkip,
  workflowTriggerSource,
} from '../../packages/postgres-provider/src/workflow-consumer.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  ISSUE_APPLY_RECEIPT,
  NOTE,
  NS as OPEN_ITEM_NS,
  RECEIPT,
  compileOpenItems,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import { lastFunctionText } from '../helpers/last-function-text.js';
import {
  BUILD_CASES,
  RECORD_TEMPLATE_CASES,
  WORKFLOW_CONDITION_CASES,
  WORKFLOW_SCHEDULE_CASES,
  WORKFLOW_TRANSITION_CASES,
  WORKFLOW_TRIGGER_CASES,
  type BuildCase,
} from '../agent/build-eval-cases.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Json = Record<string, unknown>;
const file = 'apps/web/release/app.authored.json';
// LOT-SERIAL-2: without the later rung the shipped number inputs need.
const base: Json = withoutNumberInputs(
  JSON.parse(readFileSync(file, 'utf8')) as Json,
);
delete base.staffRoles;
const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled'),
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  file,
  'northstar.app:package.application',
);
const id = (s: string) => 'northstar.app:' + s;
const patch = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);
function applied(source: Json, changes: readonly unknown[]): Json {
  const result = customization.applyCustomizationPatches(
    source,
    changes.map(patch),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored;
}
const appointment = id('entity.custom_appointment');
const clinic = applied(base, [
  {
    kind: 'addRecordType',
    label: 'Appointment',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
]);
const recordCreated = {
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId: appointment,
} as const;
const save = (trigger: unknown) => ({
  kind: 'saveWorkflow',
  workflow: {
    schemaVersion: 'v6',
    workflowId: 'appointment-follow-up',
    trigger,
    bodyDigest: 'a'.repeat(64),
    grants: { queries: [], operations: [] },
  },
});

/**
 * Rule 12, fail closed. Every trigger member sits inside the one saveWorkflow
 * patch kind, so the patch-kind gate alone would miss a member. Each member
 * needs a generated drafter line, a fixture event whose keys are its declared
 * event fields, and a scored eval case (or a dated, named exception here).
 */
const TRIGGER_EVAL_EXCEPTIONS: Readonly<
  Partial<Record<WorkflowTriggerMember, { since: string; owner: string }>>
> = Object.freeze({
  // No eval base can declare an engine binding: Customize cannot add a
  // Booking operation, and the first-party release has none. EF01 scores the
  // unsupported side on the plain base; a positive case is owed with an eval
  // base that serves a Booking release.
  engineFactChanged: { since: '2026-11-28', owner: 'WORKFLOW-3 s1b' },
  // MAIL-2: the same, for an email.
  mail: { since: '2026-12-29', owner: 'MAIL-2' },
  // The same, for a file: its body reads a paper, which the scorer cannot.
  file: { since: '2026-12-30', owner: 'BILL-IN-1' },
  // Offered only on releases recorded before the application stopped shipping
  // a goods receipt of its own; it goes with the old posting code.
  goodsReceiptPosted: { since: '2026-12-27', owner: 'BUILT-IN-OUT-1' },
  // The scorer runs a drafted body on the event of a record, and nothing begins
  // this one but the time: its cases want an event of their own.
  clock: { since: '2026-12-29', owner: 'START-1' },
});
const FILE_FIELDS = [
  { recordTypeId: appointment, fieldId: id('field.a_sheet'), label: 'Sheet' },
];
test('every workflow trigger member has generated drafter text, fixtures and an eval case', () => {
  const members = Object.keys(
    WORKFLOW_TRIGGER_MEMBERS,
  ) as WorkflowTriggerMember[];
  assert.deepEqual(
    members.sort(),
    Object.keys(WORKFLOW_TRIGGER_EVENT_FIELDS).sort(),
  );
  const lines = workflowTriggerDrafterLines(
    [appointment],
    [],
    [],
    [],
    [],
    true,
    [],
    FILE_FIELDS,
  ).join('\n');
  const prompt = workflowPromptSection(
    'declare const sdk: unknown;',
    [],
    [appointment],
    [],
    [],
    [],
    [],
    true,
    [],
    FILE_FIELDS,
  );
  assert.ok(
    lines.includes('"recordTransitioned"') &&
      lines.includes('kind:"recordTransitioned"'),
  );
  const fixtures = WorkflowFixtureEventSchema.options;
  const cases: readonly BuildCase[] = [
    ...BUILD_CASES,
    ...WORKFLOW_TRIGGER_CASES,
    ...WORKFLOW_TRANSITION_CASES,
    ...WORKFLOW_SCHEDULE_CASES,
    ...WORKFLOW_CONDITION_CASES,
  ];
  for (const member of members) {
    assert.ok(lines.includes(`"${member}"`), `${member} has a drafter line`);
    assert.ok(prompt.includes(`"${member}"`), `${member} reaches the prompt`);
    const fixture = fixtures.find(
      (option) => option.shape.type.value === member,
    );
    assert.ok(fixture, `${member} has a fixture event`);
    assert.deepEqual(
      Object.keys(fixture.shape)
        .filter((key) => key !== 'type')
        .sort(),
      [...WORKFLOW_TRIGGER_EVENT_FIELDS[member]].sort(),
      `${member} fixture keys are its declared event fields`,
    );
    const scored = cases.some(
      (c) =>
        c.expect.outcome === 'workflow' &&
        (c.expect.triggerMember ?? 'goodsReceiptPosted') === member &&
        (member === 'goodsReceiptPosted') === (c.expect.trigger === undefined),
    );
    assert.ok(
      scored || TRIGGER_EVAL_EXCEPTIONS[member],
      `${member} has an eval case or a dated exception`,
    );
  }
});

test('the receipt member keeps its bytes, declaration and persisted source', () => {
  const receipt = WorkflowDefinitionSchema.parse(
    save('goodsReceiptPosted').workflow,
  );
  assert.equal(
    canonicalize(receipt),
    canonicalize(save('goodsReceiptPosted').workflow),
  );
  assert.equal(
    workflowEventDeclaration('goodsReceiptPosted'),
    "type ReceiptEvent = Readonly<{ type: 'goodsReceiptPosted'; eventId: string; receiptId: string; legalEntityId: string }>;",
  );
  assert.deepEqual(workflowTriggerSource('goodsReceiptPosted'), {
    eventType: 'northstar.purchasing:event.receipt_posted',
    recordType: null,
    toState: null,
    fromState: null,
    factId: null,
    fieldId: null,
    schedule: null,
  });
  const general = WorkflowDefinitionSchema.parse(save(recordCreated).workflow);
  assert.equal(workflowTriggerMember(general.trigger), 'recordCreated');
  assert.deepEqual(workflowTriggerSource(general.trigger), {
    eventType: 'northstar.runtime:event.record-created',
    recordType: appointment,
    toState: null,
    fromState: null,
    factId: null,
    fieldId: null,
    schedule: null,
  });
  // B4 at the SDK: the recordCreated declaration keeps its exact bytes.
  assert.equal(
    workflowEventDeclaration(general.trigger),
    "type TriggerEvent = Readonly<{ type: 'recordCreated'; eventId: string; recordTypeId: 'northstar.app:entity.custom_appointment'; recordId: string; legalEntityId: string }>;",
  );
  assert.match(
    workflowEventDeclaration(general.trigger),
    /recordTypeId: 'northstar\.app:entity\.custom_appointment'; recordId: string/u,
  );
  // Strict, add-only members: an unknown key or a later version is refused.
  for (const trigger of [
    { ...recordCreated, label: 'Appointment' },
    { ...recordCreated, triggerVersion: 'v2' },
    { kind: 'recordCreated', triggerVersion: 'v1' },
  ])
    assert.throws(() => WorkflowDefinitionSchema.parse(save(trigger).workflow));
});

test('a recordCreated workflow compiles at its reader rung, and only on a company-owned stored type', async () => {
  const compiled = await customization.compileInSandbox({
    acknowledgement,
    base: clinic,
    chain: [patch(save(recordCreated))],
    tip: customization.serializeRelease(tip),
  });
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const release = customization.parseSerializedRelease(
    compiled.steps.at(-1)!.release as Parameters<
      typeof customization.parseSerializedRelease
    >[0],
  );
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.equal(
    surface.requiredRuntimeCapability.minimumVersion,
    RECORD_CREATED_TRIGGER_READER,
  );
  const receiptOnly = mustCompile(compilerInput(normalizedBytes(base)));
  const receiptSurface = receiptOnly.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.ok(
    receiptSurface.requiredRuntimeCapability.minimumVersion <
      RECORD_CREATED_TRIGGER_READER,
    'the first-party release, receipt workflows included, does not need the general-trigger reader',
  );
  // A shared master has no single owning company per record; a company-owned
  // ledger row has no create operation, so no governed writer records it.
  for (const recordTypeId of [
    id('entity.item'),
    id('entity.inventory_movement'),
  ]) {
    const refused = await customization.compileInSandbox({
      acknowledgement,
      base: clinic,
      chain: [patch(save({ ...recordCreated, recordTypeId }))],
      tip: customization.serializeRelease(tip),
    });
    assert.notEqual(refused.status, 'compiled', recordTypeId);
    assert.match(
      JSON.stringify(refused),
      new RegExp(recordTypeId.replaceAll('.', '\\.'), 'u'),
    );
  }
});

/** Ruling 1 of batch 284 (CODE-FLOW-1): what a workflow names stops no upgrade.
 * It is replayed as it was saved; the compiler then lets it rest (last test). */
const giveWay = (replayed: ReturnType<typeof replayCustomizationPatches>) => {
  assert.ok(replayed.status === 'applied', JSON.stringify(replayed));
  assert.deepEqual(
    (replayed.authored.workflows as Json[]).map(({ workflowId }) => workflowId),
    ['appointment-follow-up'],
  );
};

test('recordCreated replays clean over a label rename, and a retired record type is no conflict: it rests', () => {
  const renamed = structuredClone(clinic);
  const entities = renamed.entities as Json[];
  const target = entities.find((e) => e.entityId === appointment)!;
  target.label = 'Visit';
  const origin = [{ parent: clinic, differentBase: true, patchId: 'saved' }];
  const clean = replayCustomizationPatches(
    renamed,
    [patch(save(recordCreated))],
    origin,
  );
  assert.notEqual(clean.status, 'replayConflict', JSON.stringify(clean));
  const retired = structuredClone(clinic);
  (retired.entities as Json[]).find(
    (e) => e.entityId === appointment,
  )!.lifecycle = 'retired';
  const without = replayCustomizationPatches(
    retired,
    [patch(save(recordCreated))],
    origin,
  );
  giveWay(without);
});

test('each general-trigger eval case names a company-owned type its base creates', () => {
  for (const c of [...WORKFLOW_TRIGGER_CASES, ...WORKFLOW_TRANSITION_CASES]) {
    assert.ok(c.expect.outcome === 'workflow' && c.expect.trigger, c.id);
    const targets = customization.customizationTargets(
      normalizeApplicationPackage(applied(base, c.base ?? [])),
    );
    const type = id(`entity.${c.expect.trigger}`);
    assert.ok(
      targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned),
      `${c.id} names ${type}`,
    );
    for (const operation of c.expect.operations)
      assert.ok(
        JSON.stringify(targets).includes(id(`operation.${operation}`)),
        `${c.id} grants ${operation}`,
      );
  }
});

test('eval case ids are unique across every set build-eval-run loads', () => {
  const ids = [
    ...BUILD_CASES,
    ...RECORD_TEMPLATE_CASES,
    ...WORKFLOW_TRIGGER_CASES,
    ...WORKFLOW_TRANSITION_CASES,
  ].map((c) => c.id);
  assert.deepEqual(
    ids.filter((value, index) => ids.indexOf(value) !== index),
    [],
  );
});

test('a run never restarts its own workflow and a chain stops after depth three', () => {
  const person = { cause_workflow_id: null, cause_depth: null };
  assert.equal(recordStartSkip(person, 'a'), null);
  assert.equal(
    recordStartSkip({ cause_workflow_id: 'a', cause_depth: 0 }, 'a'),
    'self-caused',
  );
  assert.equal(
    recordStartSkip({ cause_workflow_id: 'c', cause_depth: 2 }, 'd'),
    null,
    'depth three still starts',
  );
  assert.equal(
    recordStartSkip({ cause_workflow_id: 'd', cause_depth: 3 }, 'e'),
    'depth-exceeded',
  );
});

// WORKFLOW-3 s1: the recordTransitioned member (ADR-0073 A1; orchestrator
// ruling Q3, 2026-11-28).
const inspection = id('entity.custom_inspection');
const state = (local: string) => id(`state.custom_inspection_${local}`);
const lifecycle = {
  kind: 'declareLifecycle',
  entity: inspection,
  initial: 'Scheduled',
  states: [
    { label: 'Scheduled' },
    { label: 'Passed' },
    { label: 'Failed' },
    { label: 'In progress' },
  ],
  transitions: [
    { label: 'Pass', from: 'Scheduled', to: 'Passed' },
    { label: 'Fail', from: 'Scheduled', to: 'Failed' },
    { label: 'Start', from: 'Scheduled', to: 'In progress' },
    { label: 'Abandon', from: 'In progress', to: 'Failed' },
  ],
};
const inspections = applied(clinic, [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Inspection',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      lifecycle,
    ],
  },
]);
const failed = {
  kind: 'recordTransitioned',
  triggerVersion: 'v1',
  recordTypeId: inspection,
  toStateId: state('failed'),
  fromStateId: state('scheduled'),
} as const;
const compileOn = (source: Json, trigger: unknown) =>
  customization.compileInSandbox({
    acknowledgement,
    base: source,
    chain: [patch(save(trigger))],
    tip: customization.serializeRelease(tip),
  });

test('recordTransitioned is a strict member with its own event fields and declaration', () => {
  const general = WorkflowDefinitionSchema.parse(save(failed).workflow);
  assert.equal(workflowTriggerMember(general.trigger), 'recordTransitioned');
  assert.deepEqual(workflowTriggerSource(general.trigger), {
    eventType: 'northstar.runtime:event.record-transitioned',
    recordType: inspection,
    toState: state('failed'),
    fromState: state('scheduled'),
    factId: null,
    fieldId: null,
    schedule: null,
  });
  assert.equal(
    workflowEventDeclaration(general.trigger),
    "type TriggerEvent = Readonly<{ type: 'recordTransitioned'; eventId: string; recordTypeId: 'northstar.app:entity.custom_inspection'; recordId: string; fromStateId: 'northstar.app:state.custom_inspection_scheduled'; toStateId: 'northstar.app:state.custom_inspection_failed'; legalEntityId: string }>;",
  );
  const anyFrom = {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: inspection,
    toStateId: state('failed'),
  } as const;
  assert.match(
    workflowEventDeclaration(
      WorkflowDefinitionSchema.parse(save(anyFrom).workflow).trigger,
    ),
    /fromStateId: string; toStateId: 'northstar\.app:state\.custom_inspection_failed'/u,
  );
  for (const trigger of [
    { ...failed, label: 'Failed' },
    { ...failed, triggerVersion: 'v2' },
    {
      kind: 'recordTransitioned',
      triggerVersion: 'v1',
      recordTypeId: inspection,
    },
  ])
    assert.throws(() => WorkflowDefinitionSchema.parse(save(trigger).workflow));
  const event = {
    type: 'recordTransitioned',
    recordTypeId: inspection,
    fromStateId: state('scheduled'),
    toStateId: state('failed'),
  };
  const parsed = WorkflowDefinitionSchema.parse(save(failed).workflow).trigger;
  const parsedAny = WorkflowDefinitionSchema.parse(
    save(anyFrom).workflow,
  ).trigger;
  assert.ok(fixtureEventMatchesTrigger(event, parsed));
  assert.ok(
    !fixtureEventMatchesTrigger(
      { ...event, toStateId: state('passed') },
      parsed,
    ),
    'a fixture into another state does not replay this trigger',
  );
  assert.ok(
    !fixtureEventMatchesTrigger(
      { ...event, fromStateId: state('in_progress') },
      parsed,
    ),
    'a fixture from another state does not replay a from-pinned trigger',
  );
  assert.ok(
    fixtureEventMatchesTrigger(
      { ...event, fromStateId: state('in_progress') },
      parsedAny,
    ),
  );
});

test('each member raises the reader floor to its own rung', () => {
  const parse = (trigger: unknown) =>
    WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;
  assert.deepEqual(Object.keys(WORKFLOW_TRIGGER_READER).sort(), [
    'clock',
    'conditionOnRecord',
    'engineFactChanged',
    'file',
    'mail',
    'recordCreated',
    'recordTransitioned',
    'scheduledOnField',
  ]);
  assert.equal(workflowTriggerReaderFloor(['goodsReceiptPosted']), 0);
  assert.equal(
    workflowTriggerReaderFloor([parse(recordCreated)]),
    RECORD_CREATED_TRIGGER_READER,
  );
  assert.equal(
    workflowTriggerReaderFloor([
      parse(recordCreated),
      parse({ kind: 'clock', triggerVersion: 'v1' }),
    ]),
    CLOCK_TRIGGER_SURFACE_READER,
  );
  assert.equal(
    workflowTriggerReaderFloor([
      parse({ kind: 'clock', triggerVersion: 'v1' }),
      parse({ kind: 'mail', triggerVersion: 'v1' }),
    ]),
    MAIL_TRIGGER_SURFACE_READER,
  );
  assert.equal(
    workflowTriggerReaderFloor([
      'goodsReceiptPosted',
      parse(recordCreated),
      parse(failed),
    ]),
    RECORD_TRANSITIONED_TRIGGER_READER,
    'a recordTransitioned release needs the recordTransitioned reader',
  );
  assert.ok(RECORD_TRANSITIONED_TRIGGER_READER > RECORD_CREATED_TRIGGER_READER);
});

test('a recordTransitioned workflow compiles at its own rung on a machine only generic operations move', async () => {
  const compiled = await compileOn(inspections, failed);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const release = customization.parseSerializedRelease(
    compiled.steps.at(-1)!.release as Parameters<
      typeof customization.parseSerializedRelease
    >[0],
  );
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.equal(
    surface.requiredRuntimeCapability.minimumVersion,
    RECORD_TRANSITIONED_TRIGGER_READER,
    'the compiled floor is the recordTransitioned rung',
  );
});

test('recordTransitioned admission refuses by name what no generic writer alone moves', async () => {
  const refusedOn = async (source: Json, trigger: unknown, subject: string) => {
    const refused = await compileOn(source, trigger);
    assert.notEqual(refused.status, 'compiled', subject);
    assert.match(
      JSON.stringify(refused),
      new RegExp(subject.replaceAll('.', '\\.'), 'u'),
      `the refusal names ${subject}`,
    );
  };
  // Capability executors move the purchase order: refused by its machine.
  await refusedOn(
    inspections,
    {
      kind: 'recordTransitioned',
      triggerVersion: 'v1',
      recordTypeId: id('entity.purchase_order'),
      toStateId: id('state.purchase_order_closed'),
    },
    id('machine.purchase_order_lifecycle'),
  );
  // No admitted transition enters the initial state.
  await refusedOn(
    inspections,
    {
      kind: 'recordTransitioned',
      triggerVersion: 'v1',
      recordTypeId: inspection,
      toStateId: state('scheduled'),
    },
    state('scheduled'),
  );
  // No admitted transition goes from Passed to Failed.
  await refusedOn(
    inspections,
    { ...failed, fromStateId: state('passed') },
    state('passed'),
  );
  // A stored, company-owned, created type that declares no machine.
  await refusedOn(
    inspections,
    { ...failed, recordTypeId: appointment },
    appointment,
  );
});

test('only machines every transition of which a generic operation performs offer states', () => {
  const targets = workflowTransitionTargets(
    normalizeApplicationPackage(inspections) as Parameters<
      typeof workflowTransitionTargets
    >[0],
  );
  const offered = targets.get(inspection);
  assert.ok(offered, 'the tenant lifecycle is admissible');
  assert.deepEqual(
    [...offered.states.keys()].sort(),
    [state('failed'), state('in_progress'), state('passed')].sort(),
  );
  assert.deepEqual(offered.states.get(state('failed'))?.fromStateIds, [
    state('scheduled'),
    state('in_progress'),
  ]);
  assert.equal(
    targets.has(id('entity.purchase_order')),
    false,
    'a machine another writer moves offers no state',
  );
  assert.equal(
    targets.has(id('entity.sales_order')),
    false,
    'a machine another writer moves offers no state',
  );
  const lines = workflowTriggerDrafterLines(
    [inspection],
    [
      {
        recordTypeId: inspection,
        states: [...offered.states].map(([stateId, s]) => ({
          stateId,
          label: s.label,
          fromStateIds: s.fromStateIds,
        })),
      },
    ],
  ).join('\n');
  assert.match(lines, /custom_inspection_failed \("Failed"; from /u);
  assert.doesNotMatch(lines, /custom_inspection_scheduled \(/u);
});

test('an occurrence starts only the definitions its kind and states match', () => {
  const transitioned = 'northstar.runtime:event.record-transitioned';
  const created = 'northstar.runtime:event.record-created';
  const definition = {
    event_type: transitioned,
    record_type: inspection,
    to_state: state('failed'),
    from_state: state('scheduled'),
    fact_id: null,
  };
  const occurrence = {
    record_type: inspection,
    kind: 'transitioned',
    from_state: state('scheduled'),
    to_state: state('failed'),
  };
  assert.ok(occurrenceMatchesDefinition(occurrence, definition));
  assert.ok(
    !occurrenceMatchesDefinition(
      { ...occurrence, from_state: state('in_progress') },
      definition,
    ),
    'a move from another state does not match a from-pinned definition',
  );
  assert.ok(
    occurrenceMatchesDefinition(
      { ...occurrence, from_state: state('in_progress') },
      { ...definition, from_state: null },
    ),
  );
  assert.ok(
    !occurrenceMatchesDefinition(
      { ...occurrence, to_state: state('passed') },
      definition,
    ),
    'a move into another state does not match',
  );
  assert.ok(
    !occurrenceMatchesDefinition(
      {
        record_type: inspection,
        kind: 'created',
        from_state: null,
        to_state: null,
      },
      definition,
    ),
    'a creation does not start a transition workflow',
  );
  assert.ok(
    occurrenceMatchesDefinition(
      {
        record_type: inspection,
        kind: 'created',
        from_state: null,
        to_state: null,
      },
      {
        event_type: created,
        record_type: inspection,
        to_state: null,
        from_state: null,
        fact_id: null,
      },
    ),
  );
  assert.ok(
    !occurrenceMatchesDefinition(occurrence, {
      event_type: created,
      record_type: inspection,
      to_state: null,
      from_state: null,
      fact_id: null,
    }),
    'a transition does not start a creation workflow',
  );
});

test('recordTransitioned replays clean over a state label rename, and a retired record type is no conflict: it rests', () => {
  const renamed = structuredClone(inspections);
  const machine = (renamed.stateMachines as Json[]).find(
    (m) => (m.entity as Json).targetId === inspection,
  )!;
  (machine.states as Json[]).find((s) => s.stateId === state('failed'))!.label =
    'Did not pass';
  const origin = [
    { parent: inspections, differentBase: true, patchId: 'saved' },
  ];
  const clean = replayCustomizationPatches(
    renamed,
    [patch(save(failed))],
    origin,
  );
  assert.notEqual(clean.status, 'replayConflict', JSON.stringify(clean));
  const retired = structuredClone(inspections);
  (retired.entities as Json[]).find(
    (e) => e.entityId === inspection,
  )!.lifecycle = 'retired';
  const without = replayCustomizationPatches(
    retired,
    [patch(save(failed))],
    origin,
  );
  giveWay(without);
});

test('each recordTransitioned eval case names a state an admitted transition enters', () => {
  for (const c of WORKFLOW_TRANSITION_CASES) {
    assert.ok(
      c.expect.outcome === 'workflow' && c.expect.trigger && c.expect.toState,
      c.id,
    );
    const offered = workflowTransitionTargets(
      normalizeApplicationPackage(applied(base, c.base ?? [])) as Parameters<
        typeof workflowTransitionTargets
      >[0],
    ).get(id(`entity.${c.expect.trigger}`));
    const target = offered?.states.get(id(`state.${c.expect.toState}`));
    assert.ok(target, `${c.id} names an admitted target state`);
    if (c.expect.fromState)
      assert.ok(
        target.fromStateIds.includes(id(`state.${c.expect.fromState}`)),
        `${c.id} names an admitted from-state`,
      );
  }
});

test('every reader-floor gate reads the per-member rung table (B6)', () => {
  for (const path of [
    'packages/compiler/src/workflows.ts',
    'packages/postgres-provider/src/release-verification-service.ts',
    'packages/postgres-provider/src/request-runtime-view-service.ts',
  ]) {
    const source = readFileSync(path, 'utf8');
    assert.match(
      source,
      /workflowTriggerReaderFloor\(/u,
      `${path} gates each member at its own rung`,
    );
    assert.doesNotMatch(
      source,
      /RECORD_CREATED_TRIGGER_READER/u,
      `${path} maps a member to one fixed rung`,
    );
  }
});

// ---- WORKFLOW-3 s1b: engineFactChanged ----

const rental = id('entity.custom_rental');
const fact = BOOKING_COMMITMENT_STATE_FACT;
const value = BOOKING_COMMITMENT_VALUES;
const confirmed = {
  kind: 'engineFactChanged',
  triggerVersion: 'v1',
  factId: fact,
  recordTypeId: rental,
  toValueId: value.confirmed,
} as const;
/** A revision whose one engine binding names `owner`, plus the storage and
 * operation catalogs the record-type rule reads. */
function engineRelease(owner: string, companyOwned = true) {
  const binding = {
    bindingVersion: 'booking.commitment/v1',
    declarationRevision: id('revision.bookable'),
    slotRevision: id('revision.slot'),
    slotId: id('slot.time'),
    resourceEntity: owner,
    ownerEntity: owner,
    ownerReadPermission: id('permission.read'),
    resourceReadPermission: id('permission.read'),
    operation: 'confirm',
    kind: 'unit',
    fulfilmentMode: 'tracked',
    maxBackdateDays: 1,
    holdSeconds: 900,
    unit: 'each',
    scale: 0,
  };
  return {
    revision: {
      operations: [
        {
          operationId: id('operation.confirm'),
          lifecycle: 'active',
          booking: binding,
          effect: { kind: 'registeredCapabilityEffect' },
        },
      ],
    },
    storage: {
      entities: [
        {
          entityId: owner,
          lifecycle: 'active',
          storageClass: 'dedicatedTable',
          ...(companyOwned ? { legalEntity: { nullable: false } } : {}),
        },
      ],
    },
    operations: {
      operations: [
        {
          lifecycle: 'active',
          effect: { kind: 'createRecordEffect', entity: { targetId: owner } },
        },
      ],
    },
  };
}
const admit = (trigger: unknown, release = engineRelease(rental)) =>
  assertWorkflowTriggers(
    [WorkflowDefinitionSchema.parse(save(trigger).workflow)],
    release.storage,
    release.operations,
    release.revision as never,
  );

test('engineFactChanged is a strict member with its own event fields and declaration', () => {
  const general = WorkflowDefinitionSchema.parse(save(confirmed).workflow);
  assert.equal(workflowTriggerMember(general.trigger), 'engineFactChanged');
  assert.deepEqual(workflowTriggerSource(general.trigger), {
    eventType: 'northstar.runtime:event.engine-fact-changed',
    recordType: rental,
    toState: value.confirmed,
    fromState: null,
    factId: fact,
    fieldId: null,
    schedule: null,
  });
  assert.equal(
    workflowEventDeclaration(general.trigger),
    "type TriggerEvent = Readonly<{ type: 'engineFactChanged'; eventId: string; factId: 'northstar.booking:fact.commitment-state'; recordTypeId: 'northstar.app:entity.custom_rental'; recordId: string; subjectId: string; fromValueId: string; toValueId: 'northstar.booking:value.confirmed'; legalEntityId: string }>;",
  );
  for (const trigger of [
    { ...confirmed, label: 'Confirmed' },
    { ...confirmed, triggerVersion: 'v2' },
    { kind: 'engineFactChanged', triggerVersion: 'v1', recordTypeId: rental },
  ])
    assert.throws(() => WorkflowDefinitionSchema.parse(save(trigger).workflow));
  const event = {
    type: 'engineFactChanged',
    factId: fact,
    recordTypeId: rental,
    fromValueId: value.hold,
    toValueId: value.confirmed,
  };
  assert.ok(fixtureEventMatchesTrigger(event, general.trigger));
  assert.ok(
    !fixtureEventMatchesTrigger(
      { ...event, toValueId: value.cancelled },
      general.trigger,
    ),
  );
});

test('engineFactChanged admits only declared, command-entered values on a company-owned owner type', () => {
  for (const toValueId of [value.confirmed, value.inUse, value.returned])
    assert.equal(
      admit({ ...confirmed, toValueId }),
      ENGINE_FACT_TRIGGER_READER,
    );
  assert.equal(
    admit({ ...confirmed, toValueId: value.inUse, fromValueId: value.noShow }),
    ENGINE_FACT_TRIGGER_READER,
    'a recovered handover (no-show to in use) is a command move',
  );
  const refused = (trigger: unknown, subject: string, release?: never) =>
    assert.throws(
      () => admit(trigger, release),
      (error: Error & { subject?: string }) => error.subject === subject,
      subject,
    );
  // E3: a value any timer enters runs under an older release: refused by name.
  for (const toValueId of [value.cancelled, value.completed, value.noShow])
    refused({ ...confirmed, toValueId }, toValueId);
  refused(
    { ...confirmed, factId: id('fact.undeclared') },
    id('fact.undeclared'),
  );
  refused(
    { ...confirmed, toValueId: id('value.undeclared') },
    id('value.undeclared'),
  );
  refused({ ...confirmed, fromValueId: value.returned }, value.returned);
  refused({ ...confirmed, fromValueId: value.confirmed }, value.confirmed);
  // A shared owner (no company of its own) cannot be a trigger record.
  refused(confirmed, rental, engineRelease(rental, false) as never);
  // A stored, company-owned, created type no engine binding names.
  refused({ ...confirmed, recordTypeId: id('entity.custom_other') }, fact, {
    ...engineRelease(id('entity.custom_other')),
    revision: { operations: [] },
  } as never);
});

test('the drafter offers only the command-entered values an engine binding declares', () => {
  const targets = [
    ...workflowEngineFactTargets(engineRelease(rental).revision).values(),
  ];
  assert.equal(targets.length, 1);
  const offered = targets[0]!;
  assert.deepEqual(
    [...offered.values.keys()].sort(),
    [value.confirmed, value.inUse, value.returned].sort(),
    'the drafter offers exactly the command-entered values',
  );
  const lines = workflowTriggerDrafterLines(
    [rental],
    [],
    targets.map(({ factId, recordTypeId, values }) => ({
      factId,
      recordTypeId,
      values: [...values].map(([valueId, v]) => ({
        valueId,
        label: v.label,
        fromValueIds: v.fromValueIds,
      })),
    })),
  ).join('\n');
  assert.match(
    lines,
    /northstar\.booking:value\.confirmed \("Confirmed"; from /u,
  );
  assert.doesNotMatch(lines, /northstar\.booking:value\.cancelled \(/u);
  assert.match(
    workflowTriggerDrafterLines([]).join('\n'),
    /No engine fact in this release can start a workflow yet\./u,
  );
});

test('an engine fact starts only definitions of its own kind and fact (E4)', () => {
  const engineEvent = 'northstar.runtime:event.engine-fact-changed';
  const occurrence = {
    record_type: rental,
    kind: 'engineFact',
    from_state: value.hold,
    to_state: value.confirmed,
    fact_id: fact,
  };
  const definition = {
    event_type: engineEvent,
    record_type: rental,
    to_state: value.confirmed,
    from_state: null,
    fact_id: fact,
  };
  assert.ok(
    occurrenceMatchesDefinition(occurrence, definition),
    'a fact starts a definition of its own kind, fact and value',
  );
  assert.ok(
    !occurrenceMatchesDefinition(occurrence, {
      ...definition,
      fact_id: id('fact.other'),
    }),
    'another fact does not match',
  );
  assert.ok(
    !occurrenceMatchesDefinition(occurrence, {
      ...definition,
      event_type: 'northstar.runtime:event.record-transitioned',
      fact_id: null,
    }),
    'a fact does not start a recordTransitioned workflow on its owner type',
  );
  assert.ok(
    !occurrenceMatchesDefinition(
      { ...occurrence, kind: 'transitioned', fact_id: null },
      definition,
    ),
    'a record move into an equal ID does not start a fact workflow',
  );
  assert.ok(
    !occurrenceMatchesDefinition(
      {
        record_type: rental,
        kind: 'created',
        from_state: null,
        to_state: null,
        fact_id: null,
      },
      definition,
    ),
  );
});

test("Booking's SQL emit maps exactly the seven stored states to the declared values", () => {
  const states = /CHECK \(state IN \(([^)]*)\)\)/u
    .exec(
      readFileSync('db/migrations/0059_booking_fulfilment.sql', 'utf8'),
    )![1]!
    .split(',')
    .map((s) => s.trim().replaceAll("'", ''))
    .sort();
  assert.deepEqual(states, Object.keys(value).sort());
  const emit = lastFunctionText('north_star_internal.booking_emit_state_fact');
  const mapping =
    /'northstar\.booking:value\.' \|\| CASE state ([^]*?) END/u.exec(
      lastFunctionText('north_star_internal.booking_state_value'),
    )![1]!;
  const mapped = (state: string) => {
    const hit = new RegExp(`WHEN '${state}' THEN '([a-z-]+)'`, 'u').exec(
      mapping,
    );
    return `northstar.booking:value.${hit ? hit[1] : state}`;
  };
  for (const state of states)
    assert.equal(
      mapped(state),
      value[state as keyof typeof value],
      `${state} maps to its declared value`,
    );
  assert.match(emit, new RegExp(`'${fact}'`, 'u'));
});

test('an issue-with-application declares the one move it performs on its source, draft -> settled', () => {
  // ACCT-DOC-CORE (review 7): the executor records one net move per record
  // (netMoves), so the combined operation declares exactly that move.
  const { authored, bindings } = openItemAuthored({
    posting: true,
    issueWithApplication: true,
  });
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'failed' && compiled.diagnostics),
  );
  const state = (local: string, suffix: string) =>
    `${OPEN_ITEM_NS}:state.custom_${local}_${suffix}`;
  const declared = engineTransitionMoves(
    projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
  )
    .filter((move) => move.operationId === ISSUE_APPLY_RECEIPT)
    .map((move) => [move.recordTypeId, move.from, move.to]);
  assert.deepEqual(
    declared,
    [
      [RECEIPT, state('receipt', 'draft'), state('receipt', 'settled')],
      [NOTE, state('fee_note', 'open'), state('fee_note', 'partially_settled')],
      [NOTE, state('fee_note', 'open'), state('fee_note', 'settled')],
      [
        NOTE,
        state('fee_note', 'partially_settled'),
        state('fee_note', 'settled'),
      ],
    ],
    'the combined operation declares a move it does not perform',
  );
});

test('an open-item machine admits all ten bound moves, and offers every source for the chosen state', () => {
  const { authored, bindings } = openItemAuthored();
  delete authored.staffRoles;
  const state = (suffix: string) =>
    `${OPEN_ITEM_NS}:state.custom_fee_note_${suffix}`;
  const workflow = {
    schemaVersion: 'v6',
    workflowId: 'fee-note-follow-up',
    trigger: {
      kind: 'recordTransitioned',
      triggerVersion: 'v1',
      recordTypeId: NOTE,
      toStateId: state('open'),
    },
    bodyDigest: 'a'.repeat(64),
    grants: { queries: [], operations: [] },
  };
  const compiled = compileOpenItems(
    withoutNumberInputs({ ...authored, workflows: [workflow] }),
    bindings,
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'failed' && compiled.diagnostics),
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )?.requiredRuntimeCapability.minimumVersion,
    ENGINE_TRANSITION_TRIGGER_READER,
  );
  const revision = normalizeApplicationPackage(authored);
  const operations = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const workflowPayload = projectionPayload<
    Parameters<typeof workflowServingBindingsMatch>[0]
  >(compiled, PROJECTION_FAMILY_IDS.workflow);
  const queries = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.equal(
    workflowServingBindingsMatch(
      workflowPayload,
      ENGINE_TRANSITION_TRIGGER_READER,
      operations,
      queries,
    ),
    true,
  );
  assert.equal(
    workflowServingBindingsMatch(
      workflowPayload,
      RECORD_TRANSITIONED_TRIGGER_READER,
      operations,
      queries,
    ),
    false,
    'serving accepted an engine subscription at the generic transition floor',
  );
  assert.doesNotThrow(() => releaseVerificationBinding(compiled));
  const manifest = compiled.bundle.releaseManifest;
  assert.throws(
    () =>
      releaseVerificationBinding({
        ...compiled,
        bundle: {
          ...compiled.bundle,
          releaseManifest: {
            ...manifest,
            projections: manifest.projections.map((ref) =>
              ref.familyId === PROJECTION_FAMILY_IDS.surfaceManifest
                ? {
                    ...ref,
                    requiredRuntimeCapability: {
                      ...ref.requiredRuntimeCapability,
                      minimumVersion: RECORD_TRANSITIONED_TRIGGER_READER,
                    },
                  }
                : ref,
            ),
          },
        },
      }),
    { code: 'WORKFLOW_PROJECTION_MISMATCH' },
    'verification accepted an engine subscription at the generic transition floor',
  );
  const moves = engineTransitionMoves(operations);
  const offered = workflowTransitionTargets(revision, moves).get(NOTE)!;
  const expected = {
    open: ['draft', 'partially_settled', 'settled'],
    settled: ['draft', 'open', 'partially_settled'],
    // ACCT-DOC-CORE: a zero-total item voids from settled.
    void: ['open', 'settled'],
    partially_settled: ['open', 'settled'],
  };
  assert.deepEqual(
    [...offered.states.keys()].sort(),
    Object.keys(expected).map(state).sort(),
  );
  for (const [to, from] of Object.entries(expected))
    assert.deepEqual(
      [...offered.states.get(state(to))!.fromStateIds].sort(),
      from.map(state).sort(),
      to,
    );
  assert.equal(
    workflowTransitionTargets(
      revision,
      moves.filter((m) => m.to !== state('void')),
    ).has(NOTE),
    false,
    'an uncovered machine edge refuses the entire machine',
  );
  assert.equal(
    workflowTransitionTargets(revision, [
      ...moves,
      { ...moves.find((m) => m.to === state('open'))!, via: 'timer' },
    ])
      .get(NOTE)
      ?.states.has(state('open')),
    false,
    'a timer entering a destination excludes every source',
  );
  const lines = workflowTriggerDrafterLines(
    [NOTE],
    [
      {
        recordTypeId: NOTE,
        engineMoved: offered.engineMoved,
        states: [...offered.states].map(([stateId, s]) => ({ stateId, ...s })),
      },
    ],
  );
  assert.match(lines.join(' '), /pin fromStateId by default/u);
});

// ---- X4-DATE-TRIGGERS: scheduledOnField ----

const job = id('entity.custom_job');
const jobDate = id('field.custom_job_scheduled_date');
const jobName = id('field.custom_job_name');
const jobs = applied(base, [
  {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Scheduled date', type: 'date' },
    ],
  },
]);
const threeDaysBefore = {
  kind: 'scheduledOnField',
  triggerVersion: 'v1',
  recordTypeId: job,
  fieldId: jobDate,
  fieldContract: { logicalType: 'date', zoneSource: 'companyBusinessCalendar' },
  offset: { direction: 'before', amount: 3, unit: 'civilDays' },
} as const;

test('scheduledOnField is a strict member with its own event fields, declaration and source', () => {
  const general = WorkflowDefinitionSchema.parse(
    save(threeDaysBefore).workflow,
  );
  assert.equal(workflowTriggerMember(general.trigger), 'scheduledOnField');
  assert.deepEqual(workflowTriggerSource(general.trigger), {
    eventType: SCHEDULED_FIELD_EVENT_TYPE,
    recordType: job,
    toState: null,
    fromState: null,
    factId: null,
    fieldId: jobDate,
    schedule: {
      fieldContract: threeDaysBefore.fieldContract,
      offset: threeDaysBefore.offset,
    },
  });
  assert.equal(
    workflowEventDeclaration(general.trigger),
    "type TriggerEvent = Readonly<{ type: 'scheduledOnField'; eventId: string; recordTypeId: 'northstar.app:entity.custom_job'; recordId: string; fieldId: 'northstar.app:field.custom_job_scheduled_date'; anchor: string; dueAt: string; legalEntityId: string }>;",
  );
  const event = {
    type: 'scheduledOnField',
    eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
    recordTypeId: job,
    recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
    fieldId: jobDate,
    anchor: '2027-03-10',
    dueAt: '2027-03-07T14:00:00.000Z',
    legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
  } as const;
  assert.ok(WorkflowFixtureEventSchema.safeParse(event).success);
  assert.ok(fixtureEventMatchesTrigger(event, general.trigger));
  assert.ok(
    !fixtureEventMatchesTrigger(
      { ...event, fieldId: jobName },
      general.trigger,
    ),
    'a fixture on another field belongs to another trigger',
  );
  // Strict, add-only, and one spelling per offset.
  for (const trigger of [
    { ...threeDaysBefore, label: 'x' },
    { ...threeDaysBefore, triggerVersion: 'v2' },
    { ...threeDaysBefore, offset: { ...threeDaysBefore.offset, amount: 0 } },
    {
      ...threeDaysBefore,
      offset: { direction: 'at', amount: 1, unit: 'civilDays' },
    },
    {
      ...threeDaysBefore,
      offset: { direction: 'before', amount: 367, unit: 'civilDays' },
    },
    {
      ...threeDaysBefore,
      offset: { direction: 'before', amount: 3, unit: 'workingDays' },
    },
    {
      ...threeDaysBefore,
      offset: { direction: 'before', amount: 3, unit: 'hours' },
    },
    {
      ...threeDaysBefore,
      fieldContract: { logicalType: 'date', zoneSource: 'perRecordIana' },
    },
  ])
    assert.equal(
      WorkflowDefinitionSchema.safeParse(save(trigger).workflow).success,
      false,
      JSON.stringify(trigger),
    );
  assert.ok(
    WorkflowDefinitionSchema.safeParse(
      save({
        ...threeDaysBefore,
        fieldContract: {
          logicalType: 'dateTime',
          zoneSource: 'companyBusinessCalendar',
        },
        offset: { direction: 'after', amount: 8784, unit: 'hours' },
      }).workflow,
    ).success,
    'a date-time moves by up to 8,784 hours',
  );
  assert.equal(
    workflowTriggerReaderFloor([parseSaved(threeDaysBefore)]),
    SCHEDULED_FIELD_TRIGGER_READER,
  );
  assert.ok(SCHEDULED_FIELD_TRIGGER_READER > ENGINE_FACT_TRIGGER_READER);
});

const parseSaved = (trigger: unknown) =>
  WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;

test('a scheduledOnField workflow compiles at its own rung on a stored date field', async () => {
  const compiled = await compileOn(jobs, threeDaysBefore);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const release = customization.parseSerializedRelease(
    compiled.steps.at(-1)!.release as Parameters<
      typeof customization.parseSerializedRelease
    >[0],
  );
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.equal(
    surface.requiredRuntimeCapability.minimumVersion,
    SCHEDULED_FIELD_TRIGGER_READER,
  );
});

test('scheduledOnField admission refuses by name a field that is not a stored date of the type, or a changed contract', async () => {
  const refusedOn = async (trigger: unknown, pattern: RegExp) => {
    const refused = await compileOn(jobs, trigger);
    assert.notEqual(refused.status, 'compiled', JSON.stringify(trigger));
    assert.match(JSON.stringify(refused), pattern);
  };
  await refusedOn(
    { ...threeDaysBefore, fieldId: jobName },
    /Workflow trigger field is not a date or UTC date-time field of this record type/u,
  );
  await refusedOn(
    { ...threeDaysBefore, fieldId: id('field.custom_job_missing') },
    /custom_job_missing/u,
  );
  // The author pinned a date-time; the field is a date (INCOMPATIBLE_TYPE).
  await refusedOn(
    {
      ...threeDaysBefore,
      fieldContract: {
        logicalType: 'dateTime',
        zoneSource: 'companyBusinessCalendar',
      },
    },
    /INCOMPATIBLE_TYPE/u,
  );
  // A field of another type.
  await refusedOn(
    { ...threeDaysBefore, recordTypeId: appointment },
    /custom_appointment/u,
  );
});

test('the drafter lists each date field with the contract to pin, labels as quoted data', () => {
  const targets = workflowScheduleFieldTargets(
    normalizeApplicationPackage(jobs),
  );
  const offered = targets.find(({ recordTypeId }) => recordTypeId === job);
  assert.deepEqual(offered?.fields, [
    {
      fieldId: jobDate,
      label: 'Scheduled date',
      fieldContract: {
        logicalType: 'date',
        zoneSource: 'companyBusinessCalendar',
      },
    },
  ]);
  const lines = workflowTriggerDrafterLines([job], [], [], targets).join('\n');
  assert.match(lines, /kind:"scheduledOnField"/u);
  assert.match(
    lines,
    /northstar\.app:field\.custom_job_scheduled_date \("Scheduled date"; fieldContract \{logicalType:"date", zoneSource:"companyBusinessCalendar"\}\)/u,
  );
  assert.match(lines, /reminder rule/u, 'a notify-only request is redirected');
  assert.match(
    workflowTriggerDrafterLines([job]).join('\n'),
    /No record type in this release has a date field/u,
  );
});

test('each scheduledOnField eval case names a date field its base offers', () => {
  const ids = [
    ...BUILD_CASES,
    ...RECORD_TEMPLATE_CASES,
    ...WORKFLOW_TRIGGER_CASES,
    ...WORKFLOW_TRANSITION_CASES,
    ...WORKFLOW_SCHEDULE_CASES,
    ...WORKFLOW_CONDITION_CASES,
  ].map((c) => c.id);
  assert.deepEqual(
    ids.filter((value, index) => ids.indexOf(value) !== index),
    [],
  );
  for (const c of WORKFLOW_SCHEDULE_CASES) {
    const revision = normalizeApplicationPackage(applied(base, c.base ?? []));
    if (c.expect.outcome !== 'workflow') continue;
    assert.ok(c.expect.trigger && c.expect.field && c.expect.offset, c.id);
    const targets = customization.customizationTargets(revision);
    const type = id(`entity.${c.expect.trigger}`);
    assert.ok(
      targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned),
      `${c.id} names ${type}`,
    );
    assert.ok(
      scheduleFieldContract(revision, type, id(`field.${c.expect.field}`)),
      `${c.id} names a date field of ${type}`,
    );
    for (const operation of c.expect.operations)
      assert.ok(
        JSON.stringify(targets).includes(id(`operation.${operation}`)),
        `${c.id} grants ${operation}`,
      );
  }
});

const dateContract = {
  logicalType: 'date',
  zoneSource: 'companyBusinessCalendar',
} as const;
const instantContract = {
  logicalType: 'dateTime',
  zoneSource: 'companyBusinessCalendar',
} as const;

test('a date anchor moves by civil days and fires at the business-day boundary in the company zone (ADR-0083 A1)', () => {
  const at = (
    anchor: string,
    offset:
      | (typeof threeDaysBefore)['offset']
      | {
          direction: 'at' | 'after';
          amount: number;
          unit: 'civilDays' | 'hours' | 'minutes';
        },
    boundary: string,
    contract: typeof dateContract | typeof instantContract = dateContract,
  ) =>
    resolveScheduleInstant({
      anchor,
      fieldContract: contract,
      offset,
      zone: 'America/New_York',
      dayBoundary: boundary,
    });
  assert.deepEqual(at('2027-03-10', threeDaysBefore.offset, '06:00:00'), {
    status: 'resolved',
    anchorAt: '2027-03-10T11:00:00.000Z',
    dueAt: '2027-03-07T11:00:00.000Z',
  });
  // 2027-03-14 02:30 does not occur in New York: the first valid instant
  // after it is the 03:00 EDT transition (07:00Z).
  assert.equal(
    (
      at(
        '2027-03-14',
        { direction: 'at', amount: 0, unit: 'civilDays' },
        '02:30:00',
      ) as { dueAt: string }
    ).dueAt,
    '2027-03-14T07:00:00.000Z',
  );
  // 2027-11-07 01:30 happens twice: the earlier (EDT) instant.
  assert.equal(
    (
      at(
        '2027-11-07',
        { direction: 'at', amount: 0, unit: 'civilDays' },
        '01:30:00',
      ) as { dueAt: string }
    ).dueAt,
    '2027-11-07T05:30:00.000Z',
  );
  // A date-time keeps its wall time across a DST change for civil days, and
  // moves by elapsed time for hours.
  assert.equal(
    (
      at(
        '2027-03-13T14:00:00.000Z',
        { direction: 'after', amount: 1, unit: 'civilDays' },
        '00:00:00',
        instantContract,
      ) as { dueAt: string }
    ).dueAt,
    '2027-03-14T13:00:00.000Z',
  );
  assert.equal(
    (
      at(
        '2027-03-13T14:00:00.000Z',
        { direction: 'after', amount: 24, unit: 'hours' },
        '00:00:00',
        instantContract,
      ) as { dueAt: string }
    ).dueAt,
    '2027-03-14T14:00:00.000Z',
  );
  assert.deepEqual(
    resolveScheduleInstant({
      anchor: '2027-03-10',
      fieldContract: dateContract,
      offset: threeDaysBefore.offset,
      zone: null,
      dayBoundary: null,
    }),
    { status: 'refused', reason: 'calendar.undeclared' },
    'a missing calendar never refuses the write; the registration is unarmed',
  );
  assert.equal(
    localWallInstant(Date.UTC(2027, 0, 1), 'Etc/UTC'),
    Date.UTC(2027, 0, 1),
  );
});

test('dates already past start nothing, an anchor still ahead fires at once, archive and clearing close', () => {
  const derive = (
    anchor: string | null,
    enteredAt: string | null,
    archived = false,
    backfill = false,
  ) => {
    const derived = deriveScheduleRegistration({
      anchor,
      archived,
      fieldContract: dateContract,
      offset: threeDaysBefore.offset,
      zone: 'Etc/UTC',
      dayBoundary: '00:00:00',
      enteredAt: enteredAt === null ? null : new Date(enteredAt),
      activatedAt: new Date('2027-03-01T00:00:00.000Z'),
      backfill,
    });
    return 'reason' in derived
      ? `${derived.status}/${derived.reason}`
      : derived.status;
  };
  // Entered before activation, due before it: activation never fires a burst.
  assert.equal(
    derive('2027-03-02', '2027-02-01T00:00:00Z'),
    'past/pre-activation',
    'activation never fires a burst for a date already past',
  );
  // Entered before activation but due after it: armed.
  assert.equal(derive('2027-03-20', '2027-02-01T00:00:00Z'), 'armed');
  // Entered after activation, both instant and anchor already past.
  assert.equal(
    derive('2027-03-05', '2027-03-10T00:00:00Z'),
    'past/already-past',
  );
  // Entered after activation, instant past, anchor ahead: fires once at once.
  assert.equal(derive('2027-03-12', '2027-03-10T00:00:00Z'), 'armed');
  assert.equal(
    derive('2027-03-20', '2027-03-10T00:00:00Z', true),
    'closed/archived',
  );
  assert.equal(derive(null, '2027-03-10T00:00:00Z'), 'closed/no-value');
  // Fix round 3 (R1): with no identified write (an engine's), a date whose
  // instant has passed arms and fires late, never skipped for a lagging
  // worker; the activation backfill alone keeps the activation rule.
  assert.equal(
    derive('2027-03-05', null),
    'armed',
    'an unidentified write was judged already past',
  );
  assert.equal(derive('2027-02-20', null), 'armed');
  assert.equal(
    derive('2027-02-20', null, false, true),
    'past/pre-activation',
    'activation never fires a burst for a date already past',
  );
  assert.equal(derive('2027-03-20', null, false, true), 'armed');
});

test('a per-record-zone date-time moves by elapsed time only in v1', () => {
  assert.match(
    scheduleOffsetRefusal(
      parseSaved({
        ...threeDaysBefore,
        fieldContract: { logicalType: 'dateTime', zoneSource: 'perRecordIana' },
      }) as Parameters<typeof scheduleOffsetRefusal>[0],
    ) ?? '',
    /named gap/u,
  );
  assert.equal(
    scheduleOffsetRefusal(
      parseSaved({
        ...threeDaysBefore,
        fieldContract: { logicalType: 'dateTime', zoneSource: 'perRecordIana' },
        offset: { direction: 'before', amount: 2, unit: 'hours' },
      }) as Parameters<typeof scheduleOffsetRefusal>[0],
    ),
    null,
  );
  assert.notEqual(
    scheduleDigest(
      parseSaved(threeDaysBefore) as Parameters<typeof scheduleDigest>[0],
    ),
    scheduleDigest(
      parseSaved({
        ...threeDaysBefore,
        offset: { direction: 'before', amount: 2, unit: 'civilDays' },
      }) as Parameters<typeof scheduleDigest>[0],
    ),
    'a changed offset re-derives every registration',
  );
});

test('a stored value with no representable instant is invalid by name, never a thrown claim (X4 fix round F2)', () => {
  const derive = (
    anchor: string,
    offset: {
      direction: 'before' | 'at' | 'after';
      amount: number;
      unit: 'civilDays' | 'hours' | 'minutes';
    },
    contract: typeof dateContract | typeof instantContract = dateContract,
    zone = 'Etc/UTC',
  ) => {
    const derived = deriveScheduleRegistration({
      anchor,
      archived: false,
      fieldContract: contract,
      offset,
      zone,
      dayBoundary: '00:00:00',
      enteredAt: new Date('2027-03-02T00:00:00.000Z'),
      activatedAt: new Date('2027-03-01T00:00:00.000Z'),
      backfill: false,
    });
    return 'reason' in derived
      ? `${derived.status}/${derived.reason}`
      : derived.status;
  };
  const before = { direction: 'before', amount: 3, unit: 'civilDays' } as const;
  const after = { direction: 'after', amount: 3, unit: 'civilDays' } as const;
  // An import's 0001-01-01 "empty" moved before lands in year 0000.
  assert.equal(derive('0001-01-01', before), 'invalid/anchor.out-of-range');
  assert.equal(
    derive('0001-01-01T00:00:00.000Z', before, instantContract),
    'invalid/anchor.out-of-range',
  );
  assert.equal(
    derive(
      '0001-01-01T00:00:00.000Z',
      { direction: 'before', amount: 1, unit: 'minutes' },
      instantContract,
    ),
    'invalid/anchor.out-of-range',
  );
  // 9999-12-31 "never" moved after lands in year 10000.
  assert.equal(derive('9999-12-31', after), 'invalid/anchor.out-of-range');
  assert.equal(
    derive('9999-12-31T23:00:00.000Z', after, instantContract),
    'invalid/anchor.out-of-range',
  );
  // Years below 100 are their own years, not 19xx (Date.UTC's mapping): an
  // in-range early date resolves exactly, and is already past.
  assert.deepEqual(
    resolveScheduleInstant({
      anchor: '0050-06-10',
      fieldContract: dateContract,
      offset: before,
      zone: 'Etc/UTC',
      dayBoundary: '00:00:00',
    }),
    {
      status: 'resolved',
      anchorAt: '0050-06-10T00:00:00.000Z',
      dueAt: '0050-06-07T00:00:00.000Z',
    },
  );
  assert.equal(derive('0001-01-10', before), 'past/already-past');
  // A zone the runtime cannot convert is the value's refusal, by name.
  assert.equal(
    derive('2027-03-10', before, dateContract, 'Not/AZone'),
    'invalid/anchor.unconvertible',
  );
  // The bounds themselves still resolve.
  assert.equal(derive('9999-12-28', after), 'armed');
  assert.equal(derive('0001-01-04', before), 'past/already-past');
});

test('a kept workflow whose start is gone rests: it stops no upgrade and no other change, and is refused only when it is drafted', async () => {
  const kept = patch(save(failed));
  // The type and the stage it starts from are not in this version of ours.
  const without = {
    acknowledgement,
    base: clinic,
    tip: customization.serializeRelease(tip),
  };
  const drafted = await customization.compileInSandbox({
    ...without,
    chain: [kept],
  });
  assert.notEqual(drafted.status, 'compiled', 'drafting it is refused');
  const upgraded = await customization.compileInSandbox({
    ...without,
    chain: [kept],
    // Saved over a version of ours that had both.
    origins: [{ patchId: '1', differentBase: true, parent: inspections }],
    upgradeBaseRoot: tip.compiled.releaseRoot,
  });
  assert.ok(upgraded.status === 'compiled', JSON.stringify(upgraded));
  const first = upgraded.steps.at(-1)!;
  const flows = (step: typeof first) =>
    customization.restingWorkflows(
      customization.parseSerializedRelease(
        step.release as Parameters<
          typeof customization.parseSerializedRelease
        >[0],
      ).compiled,
    );
  assert.deepEqual(flows(first), ['appointment-follow-up']);
  assert.match(
    first.rendered.text,
    /The workflow “appointment-follow-up” rests from now on: nothing starts it\. What starts it, or an action or list it uses, is not there any more/u,
  );
  const next = await customization.compileInSandbox({
    ...without,
    tip: first.release,
    startAt: 1,
    chain: [
      kept,
      patch({
        kind: 'addRecordType',
        label: 'Zibbet',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      }),
    ],
  });
  assert.ok(next.status === 'compiled', JSON.stringify(next));
  assert.deepEqual(flows(next.steps.at(-1)!), ['appointment-follow-up']);
  assert.doesNotMatch(next.steps.at(-1)!.rendered.text, /rests from now on/u);
});

test('MAIL-2: an email that starts a workflow is read in words by whoever approves it', () => {
  const words = (more: object) =>
    workflowStartWords(
      WorkflowDefinitionSchema.parse(
        save({ kind: 'mail', triggerVersion: 'v1', ...more }).workflow,
      ).trigger,
      { entities: [], fields: [] },
    );
  assert.match(
    words({}),
    /comes to a mailbox of the company starts it, once\./u,
  );
  assert.match(words({ where: { files: 'with' } }), /so anybody can start it/u);
  const asks = words({
    where: { sender: ['@clinic.example'], subject: ['order'], files: 'with' },
  });
  assert.match(asks, /it says it is from “@clinic\.example”, and its subject/u);
  assert.match(
    asks,
    /Anybody can write the name of a sender, so it starts only/u,
  );
  assert.doesNotMatch(asks, /anybody can start it/u);
  assert.match(
    words({ where: { sender: ['a@b.example'] }, takes: ['notChecked'] }),
    /takes one that nobody checked/u,
  );
  // What is no address, no word, or names a mailbox is no trigger.
  for (const no of [
    { where: { sender: ['clinic'] } },
    { where: { subject: [' '] } },
    { where: { subject: [] } },
    { takes: ['everything'] },
    { mailbox: 'bills@harbour.example' },
  ])
    assert.throws(() => words(no), JSON.stringify(no));
});
