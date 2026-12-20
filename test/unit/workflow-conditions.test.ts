/**
 * X4-CONDITION-TRIGGERS (ADR-0073 A1 conditionOnRecord): the member, its
 * admission (A8), the drafter's text and eval cases (rule 12). The replay is
 * in workflow-condition-replay.test.ts; the PostgreSQL proofs are in
 * test/postgres/workflow-condition.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import * as customization from '../../packages/customization/src/index.js';
import {
  draftPatchFromRequest,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  WorkflowDefinitionSchema,
  workflowTriggerMember,
} from '../../packages/canonical-model/src/schemas.js';
import {
  WORKFLOW_TRIGGER_READER,
  WorkflowFixtureEventSchema,
  fixtureEventMatchesTrigger,
  workflowEventDeclaration,
  workflowTriggerDrafterLines,
  workflowTriggerReaderFloor,
} from '../../packages/canonical-model/src/workflow-trigger-events.js';
import {
  CONDITION_TRIGGER_READER,
  CONDITION_TRUE_EVENT_TYPE,
  SCHEDULED_FIELD_TRIGGER_READER,
} from '../../packages/canonical-model/src/workflows.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { workflowConditionFieldTargets } from '../../packages/canonical-model/src/workflow-condition.js';
import { workflowTriggerSource } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { WORKFLOW_CONDITION_CASES } from '../agent/build-eval-cases.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Json = Record<string, unknown>;
const file = 'apps/web/release/app.authored.json';
const base: Json = JSON.parse(readFileSync(file, 'utf8'));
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

const machine = id('entity.custom_machine');
const reading = id('field.custom_machine_meter_reading');
const nextService = id('field.custom_machine_next_service_reading');
const serviceDate = id('field.custom_machine_service_date');
const notes = id('field.custom_machine_notes');
const machines = applied(base, [
  {
    kind: 'addRecordType',
    label: 'Machine',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Notes', type: 'text' },
      { label: 'Meter reading', type: 'number' },
      { label: 'Next service reading', type: 'number' },
      { label: 'Service date', type: 'date' },
    ],
  },
]);
const v6 = 'v6' as const;
const field = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: v6, fieldId, select: 'value' }) as const;
const compare = (
  operator: 'greaterThanOrEqual' | 'lessThan' | 'greaterThan',
  left: unknown,
  right: unknown,
) => ({ kind: 'comparison', schemaVersion: v6, operator, left, right });
const meterDue = {
  kind: 'conditionOnRecord',
  triggerVersion: 'v1',
  recordTypeId: machine,
  condition: compare('greaterThanOrEqual', field(reading), field(nextService)),
  rearm: 'eachTimeTurnsTrue',
} as const;
const save = (trigger: unknown) => ({
  kind: 'saveWorkflow',
  workflow: {
    schemaVersion: 'v6',
    workflowId: 'machine-service',
    trigger,
    bodyDigest: 'a'.repeat(64),
    grants: { queries: [], operations: [] },
  },
});
const parseSaved = (trigger: unknown) =>
  WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;
const compileOn = (source: Json, trigger: unknown) =>
  customization.compileInSandbox({
    acknowledgement,
    base: source,
    chain: [patch(save(trigger))],
    tip: customization.serializeRelease(tip),
  });

test('conditionOnRecord is a strict member with its own event fields, declaration, source and rung', () => {
  const trigger = parseSaved(meterDue);
  assert.equal(workflowTriggerMember(trigger), 'conditionOnRecord');
  assert.deepEqual(workflowTriggerSource(trigger), {
    eventType: CONDITION_TRUE_EVENT_TYPE,
    recordType: machine,
    toState: null,
    fromState: null,
    factId: null,
    fieldId: null,
    schedule: null,
    condition: {
      condition: meterDue.condition,
      rearm: 'eachTimeTurnsTrue',
      fieldIds: [reading, nextService].sort(),
    },
  });
  assert.equal(
    workflowEventDeclaration(trigger),
    "type TriggerEvent = Readonly<{ type: 'conditionOnRecord'; eventId: string; recordTypeId: 'northstar.app:entity.custom_machine'; recordId: string; edgeGeneration: string; revision: string; legalEntityId: string }>;",
  );
  const event = {
    type: 'conditionOnRecord',
    eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
    recordTypeId: machine,
    recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
    edgeGeneration: '1',
    revision: '13',
    legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
  } as const;
  assert.ok(WorkflowFixtureEventSchema.safeParse(event).success);
  assert.ok(fixtureEventMatchesTrigger(event, trigger));
  for (const bad of [
    { ...meterDue, label: 'x' },
    { ...meterDue, triggerVersion: 'v2' },
    { ...meterDue, rearm: 'always' },
    { ...meterDue, condition: { kind: 'comparison' } },
  ])
    assert.equal(
      WorkflowDefinitionSchema.safeParse(save(bad).workflow).success,
      false,
      JSON.stringify(bad),
    );
  assert.equal(
    WORKFLOW_TRIGGER_READER.conditionOnRecord,
    CONDITION_TRIGGER_READER,
  );
  assert.equal(workflowTriggerReaderFloor([trigger]), CONDITION_TRIGGER_READER);
  assert.ok(CONDITION_TRIGGER_READER > SCHEDULED_FIELD_TRIGGER_READER);
  assert.equal(
    SURFACE_READER_RUNGS.CONDITION_TRIGGER_READER,
    CONDITION_TRIGGER_READER,
  );
});

test('a conditionOnRecord workflow compiles on own stored fields and declares its member', async () => {
  const compiled = await compileOn(machines, meterDue);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const release = customization.parseSerializedRelease(
    compiled.steps.at(-1)!.release as Parameters<
      typeof customization.parseSerializedRelease
    >[0],
  );
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  // The feature is read from its declaration; the floor only has to admit it.
  assert.ok(
    surface.requiredRuntimeCapability.minimumVersion >=
      CONDITION_TRIGGER_READER,
  );
});

test('A8: admission refuses "today", relation paths, unstored or mistyped operands by name', async () => {
  const refusedOn = async (condition: unknown, pattern: RegExp) => {
    const refused = await compileOn(machines, { ...meterDue, condition });
    assert.notEqual(refused.status, 'compiled', JSON.stringify(condition));
    assert.match(JSON.stringify(refused), pattern);
  };
  await refusedOn(
    compare('lessThan', field(serviceDate), {
      kind: 'field',
      schemaVersion: v6,
      fieldId: 'northstar.runtime:field.business_date',
      select: 'value',
    }),
    /business date/u,
  );
  await refusedOn(
    compare('greaterThan', field(reading), {
      kind: 'path',
      schemaVersion: v6,
      relationIds: [id('relation.custom_machine_site')],
      fieldId: id('field.custom_site_limit'),
    }),
    /relation|visible field/u,
  );
  await refusedOn(
    compare('greaterThan', field(reading), field(serviceDate)),
    /same type/u,
  );
  await refusedOn(
    compare('greaterThan', field(id('field.custom_machine_missing')), {
      kind: 'literal',
      schemaVersion: v6,
      scalar: { kind: 'integer', value: '5' },
    }),
    /supported field/u,
  );
});

test('the drafter lists each type’s condition fields with their types, labels as quoted data', () => {
  const revision = normalizeApplicationPackage(machines);
  const offered = workflowConditionFieldTargets(revision).find(
    ({ recordTypeId }) => recordTypeId === machine,
  );
  assert.deepEqual(
    offered?.fields.map(({ fieldId, type }) => [fieldId, type.kind]),
    [
      [id('field.custom_machine_name'), 'text'],
      [notes, 'text'],
      [reading, 'integer'],
      [nextService, 'integer'],
      [serviceDate, 'date'],
    ].filter(([fieldId]) =>
      offered?.fields.some((candidate) => candidate.fieldId === fieldId),
    ),
  );
  assert.ok(offered?.fields.some(({ fieldId }) => fieldId === reading));
  const lines = workflowTriggerDrafterLines(
    [machine],
    [],
    [],
    [],
    offered ? [offered] : [],
  ).join('\n');
  assert.match(lines, /kind:"conditionOnRecord"/u);
  assert.match(
    lines,
    /northstar\.app:field\.custom_machine_meter_reading \("Meter reading"; integer\)/u,
  );
  assert.match(lines, /Today's date, linked records/u);
  assert.match(
    workflowTriggerDrafterLines([machine]).join('\n'),
    /No record type in this release has a field a condition can read yet/u,
  );
});

test('each conditionOnRecord eval case names fields its base offers', () => {
  for (const c of WORKFLOW_CONDITION_CASES) {
    if (c.expect.outcome !== 'workflow') continue;
    const revision = normalizeApplicationPackage(applied(base, c.base ?? []));
    const targets = customization.customizationTargets(revision);
    const type = id(`entity.${c.expect.trigger}`);
    assert.ok(
      targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned),
      `${c.id} names ${type}`,
    );
    const offered = workflowConditionFieldTargets(revision).find(
      ({ recordTypeId }) => recordTypeId === type,
    );
    for (const local of c.expect.conditionFields ?? [])
      assert.ok(
        offered?.fields.some(({ fieldId }) => fieldId === id(`field.${local}`)),
        `${c.id} reads ${local}`,
      );
    assert.ok(c.expect.rearm, c.id);
    for (const operation of c.expect.operations)
      assert.ok(
        JSON.stringify(targets).includes(id(`operation.${operation}`)),
        `${c.id} grants ${operation}`,
      );
  }
});

test('a drafted condition workflow reaches the model with its fields and is repaired from a refusal (fake model)', async () => {
  const revision = normalizeApplicationPackage(machines);
  const targets = {
    ...customization.customizationTargets(revision),
    workflowSdk: 'declare const sdk: unknown;',
    workflowRecordTypeIds: [machine],
    workflowConditionFieldTargets: workflowConditionFieldTargets(revision),
  };
  const today = {
    ...meterDue,
    condition: compare('lessThan', field(serviceDate), {
      kind: 'field',
      schemaVersion: v6,
      fieldId: 'northstar.runtime:field.business_date',
      select: 'value',
    }),
  };
  const draft = (trigger: unknown) => ({
    kind: 'saveWorkflow',
    workflow: {
      schemaVersion: 'v6',
      workflowId: 'machine-service',
      trigger,
      grants: { queries: [], operations: [] },
    },
    body: 'return;',
    fixtures: [
      {
        event: {
          type: 'conditionOnRecord',
          eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
          recordTypeId: machine,
          recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
          edgeGeneration: '0',
          revision: '2',
          legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
        },
        effects: [],
      },
    ],
  });
  const answers = [draft(today), draft(meterDue)];
  const systems: string[] = [];
  let turn = 0;
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      if (
        request.tools.some((tool) => tool.name === 'choose_customization_kinds')
      )
        return Promise.resolve({
          text: '',
          toolCalls: [
            {
              id: 'choose',
              name: 'choose_customization_kinds',
              input: { kinds: ['saveWorkflow'] },
            },
          ],
        });
      systems.push(request.system);
      const input = answers[turn++];
      if (!input) throw new Error('scripted model exhausted');
      return Promise.resolve({
        text: '',
        toolCalls: [
          { id: `call-${String(turn)}`, name: 'draft_customization', input },
        ],
      });
    },
  };
  const outcome = await draftPatchFromRequest(
    model,
    "Every time a machine's meter reading reaches its next service reading, start the service workflow.",
    targets as never,
    {
      check: (checked) => {
        const value = checked as unknown as {
          patch?: { workflow?: { trigger?: { condition?: unknown } } };
        };
        const condition = JSON.stringify(
          value.patch?.workflow?.trigger?.condition ?? checked,
        );
        return Promise.resolve(
          condition.includes('business_date')
            ? {
                status: 'repair' as const,
                diagnostics: [
                  "A condition cannot compare with today's business date: its truth would change at midnight with no saved change (named gap).",
                ],
                value: null,
              }
            : { status: 'accepted' as const, value: checked },
        );
      },
    },
  );
  assert.equal(outcome.status, 'checked', JSON.stringify(outcome));
  assert.equal(turn, 2, 'the refused "today" draft was repaired once');
  assert.ok(systems[0]?.includes('kind:"conditionOnRecord"'));
  assert.ok(
    systems[0]?.includes(`${reading} ("Meter reading"; integer)`),
    'the model reads the listed condition fields',
  );
});
