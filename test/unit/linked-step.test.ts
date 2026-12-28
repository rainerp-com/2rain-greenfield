/**
 * LINKED-STEP S1 (docs/design-notes/LINKED-STEP.md, Status AMENDED 2): the
 * Customize member, the compiler's admission rules with their sentences, the
 * preview the approver reads, the compiled catalog effect, and the pure parts
 * of the step (outcome from the booking state, derived keys, the one command,
 * the page's lines). The writer, the grant chokepoint and the engine are
 * pinned in test/postgres/linked-step.test.ts.
 */
import { named, row } from '../../apps/web/src/engine-answers/rows.js';
import {
  LINKED_STEPS_SOURCE,
  SAID_COLUMNS,
} from '../../packages/canonical-model/src/pressed-facts-source.js';
import { drawnByDefault } from '../helpers/record-part-pages.js';
import { OPERATION_CATALOG_PAYLOAD_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { mergedSteps } from '../../packages/canonical-model/src/merged-steps.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  linkedStepLine,
  linkedStepRefusalReason,
  linkedStepRunLine,
} from '../../apps/web/src/linked-step-review.js';
import { linkedFollowUpDoor } from '../../apps/web/src/document-editor.js';
import { linkedStepDoorForms } from '../../apps/web/src/surface-composition.js';
import { workflowDraftOperationIds } from '../../packages/postgres-provider/src/workflow-sdk.js';
import {
  parsePinnedOperationCatalog,
  LINKED_STEP_REVIEW_CHANNELS,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  compiledLinkedSteps,
  declaresLinkedSteps,
  LINKED_STEP_OPERATION_READER,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import { linkedStepProblem } from '../../packages/compiler/src/linked-step-admission.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { buildBookingCommand } from '../../packages/postgres-provider/src/booking-capability-executor.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  LINKED_STEP_CHANNELS,
  LinkedStepRefusalError,
  linkedStepKeys,
  linkedStepOutcome,
  prepareLinkedSteps,
  refusalForEngineCode,
  runLinkedSteps,
  uuidV5,
  type LinkedStepState,
} from '../../packages/postgres-provider/src/linked-step-runner.js';
import {
  completeOp,
  deliveryId,
  deliveryVisit,
  handOverOp,
  linkedStepAuthored,
  linkedStepBase,
  linkedStepChain,
  linkedStepId,
  linkedStepRelease,
} from '../helpers/linked-step-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const transitionOf = (d: Row) =>
  (
    (d.stateMachines as Row[]).find(
      (m) => (m.entity as Row).targetId === deliveryId,
    )!.transitions as Row[]
  )[0]!;

test('addLinkedStep declares one step on the action, and remove: true takes it off', () => {
  const d = linkedStepAuthored();
  assert.deepEqual(transitionOf(d).linkedSteps, [
    {
      kind: 'linkedStep',
      operationId: handOverOp,
      relationId: deliveryVisit,
      schemaVersion: 'v6',
      stepId: linkedStepId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
    },
  ]);
  assert.ok(declaresLinkedSteps(mergedSteps(d)));
  const base = linkedStepBase();
  const { before, step } = linkedStepChain(base);
  const twice = applyCustomizationPatches(base, [...before, step, step]);
  assert.equal(twice.status, 'unsupported', JSON.stringify(twice));
  const removed = applyCustomizationPatches(base, [
    ...before,
    step,
    {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      remove: true,
    } as CustomizationPatch,
  ]);
  assert.equal(removed.status, 'applied');
  assert.equal(
    'linkedSteps' in transitionOf((removed as { authored: Row }).authored),
    false,
  );
  // A removal names nothing else; a step names its link and operation.
  const bad = applyCustomizationPatches(base, [
    ...before,
    { kind: 'addLinkedStep', entity: deliveryId, action: 'Complete' },
  ] as CustomizationPatch[]);
  assert.notEqual(bad.status, 'applied');
});

test('the compiled move carries its step, admits the one generated key, and rides rung 103', () => {
  const d = linkedStepAuthored();
  const compiled = compiledLinkedSteps(d as never);
  assert.equal(compiled.problem, null);
  assert.deepEqual(compiled.moves.get(completeOp), [
    {
      operationId: handOverOp,
      relationId: deliveryVisit,
      stepId: linkedStepId,
      targetEntityId: `${NS}:entity.custom_visit`,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
    },
  ]);
  assert.ok(
    postingOperationReaderFloors(d).includes(LINKED_STEP_OPERATION_READER),
  );
  const release = parseCompiledApplication(linkedStepRelease()).application;
  const text = release.compiled.stagedArtifacts
    .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
    .join('\n');
  assert.match(text, /"kind":"transitionStateEffect","linkedSteps":\[\{/u);
  assert.match(
    text,
    /"closedArgumentKeys":\["expectedRevision","linkedSteps","recordId"\]/u,
  );
  assert.match(text, /"kind":"linkedStepWitness"/u);
});

test('a linked action does not block AI drafting of unrelated changes', () => {
  const release = parseCompiledApplication(linkedStepRelease()).application;
  const payload = release.compiled.stagedArtifacts
    .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
    .find((text) => text.includes('"operationCatalogPayload"'));
  assert.ok(payload);
  const catalog = parsePinnedOperationCatalog(JSON.parse(payload));
  const linked = catalog.find((op) => op.operationId === completeOp);
  assert.ok(linked);
  assert.ok(linked.inputContract?.closedArgumentKeys.includes('linkedSteps'));
  assert.equal(linked.lifecycle, 'active');
  assert.equal(linked.tier, 'o0');
  const create = catalog.find(
    (op) =>
      op.operationId ===
      deliveryId.replace(':entity.', ':operation.') + '_create',
  );
  assert.ok(create);
  // A long list of incompatible actions must not crowd out a valid choice.
  const offered = workflowDraftOperationIds([linked, create]);
  assert.deepEqual(offered, [create.operationId]);
  assert.deepEqual(
    workflowDraftOperationIds([
      ...Array.from({ length: 64 }, () => linked),
      create,
    ]),
    offered,
  );
});

test('the approver reads the preview sentence and the standing line', async () => {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const base = linkedStepBase();
  const { before, step } = linkedStepChain(base);
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...before, step],
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease(
          resolve('apps/web/release/app.compiled'),
        ) as unknown,
      ).application,
    ),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  const lines = (
    compiled as {
      steps: readonly { rendered: { lines: readonly string[] } }[];
    }
  ).steps.at(-1)!.rendered.lines;
  assert.ok(
    lines.includes(
      "When a person moves a Delivery to Completed, that same confirmation also marks the Equipment on the Visit it links to as Out (Hand over), recorded when they confirm. If the person's review showed the unit already handed over on that visit's booking, and nothing changed before they confirm, the delivery completes and both records say who handed it over and when. If the unit cannot be handed over — the booking is not confirmed, there is no open booking, or its hours have not started or have already ended — the delivery does not move. A delivery completed before the booked hours start cannot be completed until they do.",
    ),
    lines.join('\n'),
  );
  assert.ok(
    lines.includes(
      'A person confirms; no workflow or assistant can do this step on its own.',
    ),
  );
});

// ------------------------------------------------------------ admission

function refusalOf(mutate: (d: Row) => void): string | undefined {
  const d = structuredClone(linkedStepAuthored());
  mutate(d);
  return compiledLinkedSteps(d as never).problem?.rule;
}

test('admission refuses each rule by its own sentence', () => {
  // ONE-DOOR-1 (b): an approval covers the step too; with values to enter as
  // well it is still refused, wherever the values are declared.
  const approval = {
    kind: 'moveApproval',
    decider: {
      kind: 'permissionReference',
      schemaVersion: 'v6',
      targetId: 'x',
    },
    schemaVersion: 'v6',
  };
  assert.equal(
    refusalOf((d) => {
      transitionOf(d).approval = approval;
    }),
    undefined,
  );
  const values = [
    { kind: 'fieldReference', schemaVersion: 'v6', targetId: 'y' },
  ];
  for (const asks of [
    { approval: { ...approval, argumentFields: values } },
    { approval, argumentFields: values },
  ])
    assert.equal(
      refusalOf((d) => {
        Object.assign(transitionOf(d), asks);
      }),
      'A move that needs an approval and asks for values cannot also do a linked step yet.',
    );
  assert.equal(
    refusalOf((d) => {
      const t = transitionOf(d);
      t.linkedSteps = [
        ...(t.linkedSteps as Row[]),
        { ...(t.linkedSteps as Row[])[0], stepId: `${NS}:linkedstep.other` },
      ];
    }),
    'A list of steps does the same action on the same record only once.',
  );
  assert.equal(
    refusalOf((d) => {
      (transitionOf(d).linkedSteps as Row[])[0]!.operationId =
        `${NS}:operation.custom_visit_rental_hold`;
    }),
    'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
  );
  assert.equal(
    refusalOf((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === handOverOp,
      )!;
      (op.booking as Row).kind = 'class';
    }),
    'A linked step cannot hand over or return a class booking.',
  );
  assert.equal(
    refusalOf((d) => {
      (transitionOf(d).linkedSteps as Row[])[0]!.relationId =
        `${NS}:relation.custom_equipment_lines_parent`;
    }),
    'A linked step follows a single stored link on the moved record type.',
  );
  assert.equal(
    refusalOf((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === completeOp,
      )!;
      op.confirmation = 'none';
    }),
    'A linked step rides one active move that a person confirms.',
  );
});

test('admission refuses mutual steps (A-then-B and B-then-A)', () => {
  const ref = (targetId: string) => ({ targetId });
  const step = (stepId: string, relationId: string, operationId: string) => ({
    kind: 'linkedStep' as const,
    stepId,
    relationId,
    operationId,
    time: 'confirmation' as const,
    whenLinkEmpty: 'stop' as const,
    schemaVersion: 'v6',
  });
  const booking = (owner: string) => ({
    bindingVersion: 'booking.fulfilment/v1',
    operation: 'start',
    kind: 'unit',
    ownerEntity: owner,
    resourceEntity: `${NS}:entity.r`,
    slotId: `${NS}:slot.s`,
  });
  const source = {
    stateMachines: [
      {
        entity: ref(`${NS}:entity.a`),
        transitions: [
          {
            transitionId: `${NS}:transition.a`,
            linkedSteps: [
              step(
                `${NS}:linkedstep.a`,
                `${NS}:relation.ab`,
                `${NS}:operation.b_start`,
              ),
            ],
          },
        ],
      },
      {
        entity: ref(`${NS}:entity.b`),
        transitions: [
          {
            transitionId: `${NS}:transition.b`,
            linkedSteps: [
              step(
                `${NS}:linkedstep.b`,
                `${NS}:relation.ba`,
                `${NS}:operation.a_start`,
              ),
            ],
          },
        ],
      },
    ],
    operations: [
      {
        operationId: `${NS}:operation.a_move`,
        confirmation: 'humanRequired',
        effect: {
          kind: 'transitionStateEffect',
          transition: ref(`${NS}:transition.a`),
        },
      },
      {
        operationId: `${NS}:operation.b_move`,
        confirmation: 'humanRequired',
        effect: {
          kind: 'transitionStateEffect',
          transition: ref(`${NS}:transition.b`),
        },
      },
      {
        operationId: `${NS}:operation.b_start`,
        confirmation: 'humanRequired',
        effect: { kind: 'registeredCapabilityEffect' },
        booking: booking(`${NS}:entity.b`),
      },
      {
        operationId: `${NS}:operation.a_start`,
        confirmation: 'humanRequired',
        effect: { kind: 'registeredCapabilityEffect' },
        booking: booking(`${NS}:entity.a`),
      },
    ],
    relations: [
      {
        relationId: `${NS}:relation.ab`,
        ownership: 'reference',
        sourceEntity: ref(`${NS}:entity.a`),
        targetEntity: ref(`${NS}:entity.b`),
      },
      {
        relationId: `${NS}:relation.ba`,
        ownership: 'reference',
        sourceEntity: ref(`${NS}:entity.b`),
        targetEntity: ref(`${NS}:entity.a`),
      },
    ],
  };
  assert.equal(
    compiledLinkedSteps(mergedSteps(source)).problem?.rule,
    'Two record types cannot step into each other.',
  );
  // One direction alone binds.
  const one = { ...source, stateMachines: [source.stateMachines[0]!] };
  assert.equal(compiledLinkedSteps(mergedSteps(one)).problem, null);
  // Storage rules: one company through the link, and disjoint ownership trees.
  const entity = (
    entityId: string,
    company = true,
    columns: { canonicalFieldId: string; physicalName: string }[] = [],
  ) => ({
    entityId,
    columns,
    ...(company ? { legalEntity: { column: 'legal_entity_id' } } : {}),
  });
  const relation = (
    relationId: string,
    sourceEntityId: string,
    targetEntityId: string,
    ownership = 'reference',
    company = true,
  ) => ({
    relationId,
    sourceEntityId,
    targetEntityId,
    ownership,
    foreignKey: {
      sourceColumns: company ? ['x', 'legal_entity_id'] : ['x'],
      targetColumns: company ? ['record_id', 'legal_entity_id'] : ['record_id'],
    },
  });
  const storage = (entities: unknown[], relations: unknown[]) =>
    ({ entities, relations }) as never;
  const ab = relation(`${NS}:relation.ab`, `${NS}:entity.a`, `${NS}:entity.b`);
  assert.equal(
    linkedStepProblem(
      mergedSteps(one),
      storage(
        [
          entity(`${NS}:entity.a`),
          entity(`${NS}:entity.b`),
          entity(`${NS}:entity.r`),
        ],
        [ab],
      ),
    ),
    null,
  );
  // Rule 1, second sentence: the move's own arguments may not write the link
  // column the step follows (nor the company it carries).
  const withArgument = {
    ...one,
    stateMachines: [
      {
        ...one.stateMachines[0]!,
        transitions: [
          {
            ...one.stateMachines[0]!.transitions[0]!,
            argumentFields: [ref(`${NS}:field.a_note`)],
          },
        ],
      },
    ],
  };
  const columnFor = (physicalName: string) => [
    { canonicalFieldId: `${NS}:field.a_note`, physicalName },
  ];
  assert.equal(
    linkedStepProblem(
      mergedSteps(withArgument),
      storage(
        [
          entity(`${NS}:entity.a`, true, columnFor('note')),
          entity(`${NS}:entity.b`),
          entity(`${NS}:entity.r`),
        ],
        [ab],
      ),
    ),
    null,
    'an argument that writes another column binds',
  );
  assert.equal(
    linkedStepProblem(
      mergedSteps(withArgument),
      storage(
        [
          entity(`${NS}:entity.a`, true, columnFor('x')),
          entity(`${NS}:entity.b`),
          entity(`${NS}:entity.r`),
        ],
        [ab],
      ),
    )?.rule,
    'A move with a linked step cannot change the link the step follows.',
  );
  assert.equal(
    linkedStepProblem(
      mergedSteps(one),
      storage(
        [entity(`${NS}:entity.a`), entity(`${NS}:entity.b`, false)],
        [ab],
      ),
    )?.rule,
    'A linked step joins two record types that belong to one company, through a link that carries the company.',
  );
  assert.equal(
    linkedStepProblem(
      mergedSteps(one),
      storage(
        [
          entity(`${NS}:entity.a`),
          entity(`${NS}:entity.b`),
          entity(`${NS}:entity.r`),
        ],
        [
          ab,
          relation(
            `${NS}:relation.ar`,
            `${NS}:entity.a`,
            `${NS}:entity.r`,
            'parentScopedChild',
          ),
        ],
      ),
    )?.rule,
    'A linked step cannot reach a record type that shares an owner with the moved record type.',
  );
  assert.equal(
    linkedStepProblem(
      mergedSteps(one),
      storage(
        [
          entity(`${NS}:entity.a`),
          entity(`${NS}:entity.b`),
          entity(`${NS}:entity.r`),
          entity(`${NS}:entity.h`),
        ],
        [
          ab,
          relation(
            `${NS}:relation.ah`,
            `${NS}:entity.a`,
            `${NS}:entity.h`,
            'parentScopedChild',
          ),
          relation(
            `${NS}:relation.bh`,
            `${NS}:entity.b`,
            `${NS}:entity.h`,
            'parentScopedChild',
          ),
        ],
      ),
    )?.rule,
    'A linked step cannot reach a record type that shares an owner with the moved record type.',
  );
});

// ------------------------------------------------------------ the step

const state = (over: Partial<LinkedStepState> = {}): LinkedStepState => ({
  ownerCompany: '76000000-0000-4000-8000-000000000010',
  ownerRevision: 3,
  mayHandOver: true,
  now: '2031-03-04T10:00:00Z',
  latestState: null,
  live: {
    bookingId: '76000000-0000-4000-8000-000000000020',
    state: 'confirmed',
    kind: 'unit',
    revision: 2,
    resourceId: '76000000-0000-4000-8000-000000000030',
    agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
    handedOverAt: null,
    handedOverBy: null,
  },
  ...over,
});

test('the booking state gives one outcome; permission is required on both branches (R4)', () => {
  assert.equal(linkedStepOutcome(state()), 'handOver');
  const out = {
    ...state().live!,
    state: 'inUse' as const,
    handedOverAt: '2031-03-04T09:12:00Z',
    handedOverBy: '76000000-0000-4000-8000-000000000050',
  };
  assert.equal(linkedStepOutcome(state({ live: out })), 'alreadyOut');
  // An imported in-use booking has no hand-over row: who and when are unknown,
  // so the review refuses with its own sentence and never issues a token.
  assert.equal(
    linkedStepOutcome(
      state({
        live: { ...out, handedOverAt: null, handedOverBy: null },
      }),
    ),
    'notRecorded',
    'an in-use booking with no hand-over row reviewed as already out',
  );
  assert.equal(
    linkedStepOutcome(
      state({ mayHandOver: false, live: { ...state().live!, state: 'inUse' } }),
    ),
    'permission',
  );
  assert.equal(linkedStepOutcome(state({ live: null })), 'noBooking');
  assert.equal(
    linkedStepOutcome(state({ live: { ...state().live!, state: 'hold' } })),
    'notConfirmed',
  );
  assert.equal(
    linkedStepOutcome(state({ now: '2031-03-04T08:59:59Z' })),
    'notStarted',
  );
  assert.equal(
    linkedStepOutcome(state({ now: '2031-03-04T17:00:00Z' })),
    'ended',
  );
});

test('step keys derive from the grant and the request key (A4); the command is built once, with no time or reason', () => {
  // Cross-checked with an independent RFC 4122 implementation (Python's
  // uuid.uuid5) under a fixture-style namespace.
  assert.equal(
    uuidV5('76000000-0000-4000-8000-000000000001', 'www.example.com'),
    '4a246fae-1ffc-558b-aaa2-69e64a51a559',
  );
  const grant = '76000000-0000-4000-8000-000000000001';
  const first = linkedStepKeys(
    grant,
    '76000000-0000-4000-8000-000000000002',
    linkedStepId,
  );
  const fresh = linkedStepKeys(
    grant,
    '76000000-0000-4000-8000-000000000003',
    linkedStepId,
  );
  assert.notEqual(first.grantId, fresh.grantId);
  assert.notEqual(first.requestKey, fresh.requestKey);
  assert.deepEqual(
    linkedStepKeys(grant, '76000000-0000-4000-8000-000000000002', linkedStepId),
    first,
  );
  const command = buildBookingCommand(
    { bookingId: '76000000-0000-4000-8000-000000000020', bookingRevision: 2 },
    '76000000-0000-4000-8000-000000000040',
    3,
  );
  assert.deepEqual(command, {
    bookingId: '76000000-0000-4000-8000-000000000020',
    bookingRevision: 2,
    recordId: '76000000-0000-4000-8000-000000000040',
    expectedOwnerRevision: 3,
    expectedRevision: 2,
  });
  assert.equal('effectiveAt' in command || 'reason' in command, false);
});

test('engine codes map to the step reasons, raised or returned (A8)', () => {
  assert.equal(refusalForEngineCode('booking.stalePolicy'), 'tryAgain');
  assert.equal(refusalForEngineCode('booking.tryAgain'), 'tryAgain');
  for (const code of [
    'booking.approvalRequired',
    'booking.approvalSpent',
    'booking.staleOwnerRevision',
  ])
    assert.equal(refusalForEngineCode(code), 'stale');
  assert.equal(
    refusalForEngineCode('booking.endpointUnavailable'),
    'unavailable',
  );
  assert.equal(refusalForEngineCode('booking.invalidStart'), 'refused');
  // The join writer's refusal is a re-review, never a raw database error.
  assert.equal(refusalForEngineCode('linkedStep.unavailable'), 'stale');
});

test('the page tells not started, ended, not confirmed, not recorded and no booking apart; it names B, the unit and who', () => {
  const names = {
    step: 'hand over rental unit',
    target: 'Visit',
    targetName: 'Order A',
    unitName: 'U-7',
    unitRole: 'vehicle',
    zone: 'America/Toronto',
    source: 'delivery',
    move: 'complete',
  };
  const line = (outcome: string, extra: Row = {}, over: Row = {}) =>
    linkedStepLine(
      {
        stepId: linkedStepId,
        operationId: handOverOp,
        targetEntityId: `${NS}:entity.custom_visit`,
        targetRecordId: '76000000-0000-4000-8000-000000000040',
        outcome: outcome as never,
        agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
        ...extra,
      },
      { ...names, ...over } as never,
    );
  const sentences = [
    line('notStarted'),
    line('ended'),
    line('notConfirmed'),
    line('notRecorded'),
    line('noBooking'),
    line('noBooking', { latestState: 'cancelled' }),
    line('noBooking', { latestState: 'noShow' }),
    line('permission'),
    line('linkEmpty'),
  ];
  assert.equal(new Set(sentences).size, sentences.length);
  assert.equal(
    line('notStarted'),
    "The booking on Visit Order A starts at 4 March 2031, 04:00; it can't be handed over before then.",
  );
  assert.equal(
    line('notRecorded'),
    'This vehicle was already out when it was imported, and no hand-over was recorded. Return it on Visit Order A, then complete this delivery.',
  );
  // Note §4 / owner ruling: who will be recorded, the unit and B's name.
  assert.equal(
    line('handOver', { viewerName: 'Sam' }),
    'This will also hand over rental unit U-7 on Visit Order A, recorded as Sam when you confirm.',
  );
  assert.equal(
    line('handOver'),
    'This will also hand over rental unit U-7 on Visit Order A, recorded as you when you confirm.',
  );
  assert.equal(
    line('alreadyOut', {
      handedOverByName: 'Kim',
      handedOverAt: '2031-03-04T09:12:00Z',
      viewerName: 'Sam',
    }),
    'U-7 was already handed over on Visit Order A by Kim at 4 March 2031, 04:12. Confirming records that, as Sam; nothing is handed over again.',
  );
  // D2: no staff display name for the hand-over person reads "someone".
  assert.equal(
    line('alreadyOut', { handedOverAt: '2031-03-04T09:12:00Z' }),
    'U-7 was already handed over on Visit Order A by someone at 4 March 2031, 04:12. Confirming records that, as you; nothing is handed over again.',
  );
  assert.equal(
    line('handOver', {}, { targetName: null }),
    'This will also hand over rental unit U-7 on a visit you cannot see, recorded as you when you confirm.',
  );
});

test("B's record shows each linked run: which record moved, who and when", () => {
  const run = {
    stepId: linkedStepId,
    aRecord: '76000000-0000-4000-8000-000000000041',
    aOperation: completeOp,
    bRecord: '76000000-0000-4000-8000-000000000040',
    handedOverBy: '76000000-0000-4000-8000-000000000050',
    handedOverByName: 'Kim',
    handedOverAt: '2031-03-04T09:12:00Z',
    humanId: '76000000-0000-4000-8000-000000000050',
    humanName: 'Kim',
    createdAt: '2031-03-04T10:00:00Z',
  };
  assert.equal(
    linkedStepRunLine(
      { ...run, outcome: 'handedOver' },
      'Delivery D-33',
      'Complete',
      'America/Toronto',
    ),
    'Handed over by Kim at 4 March 2031, 04:12, from Delivery D-33.',
  );
  // D2: the move's own label, not a hard-coded "completed".
  assert.equal(
    linkedStepRunLine(
      { ...run, outcome: 'alreadyOut' },
      'Delivery D-33',
      'Dispatch',
      'America/Toronto',
    ),
    'Delivery D-33 (Dispatch) on 4 March 2031, 05:00; already handed over by Kim at 4 March 2031, 04:12.',
  );
  // D2: no staff display name on the run line reads "someone".
  const nameless = { ...run, handedOverByName: null, humanName: null };
  assert.equal(
    linkedStepRunLine(
      { ...nameless, outcome: 'handedOver' },
      'Delivery D-33',
      'Complete',
      'America/Toronto',
    ),
    'Handed over by someone at 4 March 2031, 04:12, from Delivery D-33.',
  );
  assert.match(
    linkedStepRunLine(
      { ...nameless, outcome: 'alreadyOut' },
      'Delivery D-33',
      'Complete',
      'America/Toronto',
    ),
    /already handed over by someone at /u,
  );
  // What a record is called is never markup.
  assert.match(
    drawnByDefault([
      {
        source: LINKED_STEPS_SOURCE,
        columns: named(SAID_COLUMNS),
        rows: [row(SAID_COLUMNS, '0', ['a <b>'])],
        say: [],
      },
    ]),
    /<h2>Linked steps<\/h2>.*a &lt;b&gt;/u,
  );
});

test('D3: the composed-action door shows only for one step bound to the page record whose own conditions pass', () => {
  const door = (over: Row = {}) => ({
    actionId: 'a1',
    label: 'Complete delivery',
    operationId: 'op1',
    door: true,
    sentence:
      'Open the delivery to complete; it also hands over the vehicle on the visit.',
    ...over,
  });
  const action = (over: Row = {}) => ({
    actionId: 'a1',
    datasetId: undefined,
    conditions: [],
    navigate: undefined,
    rows: undefined,
    ...over,
  });
  const render = (doors: Row[], actions: Row[]) =>
    linkedStepDoorForms(
      {
        record: { recordId: 'r1', revision: 3, values: {} },
        url: '/x',
        offeredActionIds: new Set(),
        linkedStepDoors: doors,
        children: [],
      } as never,
      actions as never,
    );
  const holds = {
    value: { source: 'literal', value: 'a' },
    operator: 'equals',
    compare: 'a',
  };
  const fails = { ...holds, compare: 'b' };
  // Applicable and bound: the door, posting the page's record and revision.
  const shown = render([door()], [action({ conditions: [holds] })]);
  assert.match(shown, /data-linked-step-door="a1"/u);
  assert.match(shown, /name="recordId" value="r1"/u);
  assert.match(shown, /name="expectedRevision" value="3"/u);
  // The action's own condition fails (delivery already completed): nothing.
  assert.equal(
    render([door()], [action({ conditions: [fails] })]),
    '',
    'a door shows though the action own condition fails',
  );
  // Several steps, or a step bound elsewhere: no door, a plain sentence.
  const note = render([door({ door: false })], [action()]);
  assert.doesNotMatch(note, /<form|<button/u);
  assert.match(
    note,
    /Open the delivery to complete; it also hands over the vehicle on the visit\./u,
  );
  // A multi-row action with no selected row is not applicable: nothing.
  assert.equal(render([door()], [action({ datasetId: 'rows1' })]), '');
});

test('D3: the after-save door names the move, sends the person to the record page, and chains nothing', () => {
  const html = linkedFollowUpDoor('Complete delivery', '/records/d-33?x=1&y=2');
  assert.match(
    html,
    /^<p data-linked-step-door>Complete delivery also does a step/u,
  );
  assert.match(
    html,
    /save the draft, then review Complete delivery on <a href="\/records\/d-33\?x=1&amp;y=2">the record's page<\/a>\./u,
  );
  assert.doesNotMatch(html, /<form|<button/u);
  assert.match(linkedFollowUpDoor('Complete', null), /on the record's page\./u);
});

// ------------------------------------------------- the writer, by itself

/** A scripted client: the state read says one thing, the writer another. */
function scriptedClient(
  state: LinkedStepState,
  join: () => unknown,
): { client: never; calls: string[] } {
  const calls: string[] = [];
  const client = {
    query: async (text: string) => {
      calls.push(text);
      if (text.includes('booking_linked_state')) return { rows: [{ state }] };
      if (text.includes('record_linked_step_run'))
        return { rows: [{ result: join() }] };
      if (text.includes('booking_apply')) return { rows: [{ result: {} }] };
      // readLinkedRecord
      return {
        rows: [
          {
            revision: '2',
            company: '76000000-0000-4000-8000-000000000010',
            target: '76000000-0000-4000-8000-000000000040',
          },
        ],
      };
    },
  };
  return { client: client as never, calls };
}
const storageOf = {
  entities: [
    {
      entityId: deliveryId,
      physicalTableName: 'custom_delivery',
      legalEntity: { column: 'legal_entity_id' },
      recordIdentity: { column: 'record_id' },
      optimisticRevision: { column: 'revision' },
      archive: { archivedAtColumn: 'archived_at' },
    },
  ],
  relations: [
    {
      relationId: deliveryVisit,
      sourceEntityId: deliveryId,
      targetEntityId: `${NS}:entity.custom_visit`,
      relationColumn: { physicalName: 'custom_delivery_visit' },
    },
  ],
};
const compiledStep = {
  operationId: handOverOp,
  relationId: deliveryVisit,
  stepId: linkedStepId,
  targetEntityId: `${NS}:entity.custom_visit`,
  time: 'confirmation' as const,
  whenLinkEmpty: 'stop' as const,
};
const moveDefinition = {
  operationId: completeOp,
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: deliveryId },
    linkedSteps: [compiledStep],
  },
} as never;
const outState = state({
  ownerRevision: 3,
  live: {
    ...state().live!,
    state: 'inUse',
    handedOverAt: '2031-03-04T09:12:00Z',
    handedOverBy: '76000000-0000-4000-8000-000000000050',
  },
});
const alreadyOutPlan = {
  human: '76000000-0000-4000-8000-000000000050',
  steps: [
    {
      compiled: compiledStep,
      reviewed: {
        stepId: linkedStepId,
        targetRecordId: '76000000-0000-4000-8000-000000000040',
        targetRevision: 3,
        bookingId: '76000000-0000-4000-8000-000000000020',
        bookingRevision: 2,
        expect: 'alreadyOut' as const,
      },
    },
  ],
};
const runRequest = {
  input: { recordId: '76000000-0000-4000-8000-000000000041' },
  idempotencyKey: '76000000-0000-4000-8000-000000000060',
  channel: 'UI',
  view: {
    release: { releaseId: 'r' },
    pointer: { fence: 1 },
    // DELIVER-UNIT-1: a release in which this role moves no stock.
    projections: {
      operation: {
        payload: {
          kind: 'operationCatalogPayload',
          schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
          operations: [],
        },
      },
    },
  },
} as never;
const run = (client: never) =>
  runLinkedSteps(
    client,
    storageOf as never,
    runRequest,
    moveDefinition,
    alreadyOutPlan,
    '76000000-0000-4000-8000-000000000010',
    { actor: {}, requestId: 'q' } as never,
    'p',
    (body) => body(),
  );

test('a Return committing between the state read and the join insert is a re-review, not a raw error (fix round 1)', async () => {
  // The state read saw the unit out (as reviewed); by the insert a Return had
  // committed, so the join writer finds no hand-over row and refuses.
  const raced = scriptedClient(outState, () => {
    throw Object.assign(new Error('linkedStep.unavailable'), {
      code: 'P0001',
    });
  });
  await assert.rejects(run(raced.client), (error: unknown) => {
    assert.ok(error instanceof LinkedStepRefusalError, String(error));
    assert.equal(error.reason, 'stale');
    assert.equal(error.details.engineCode, 'linkedStep.unavailable');
    return true;
  });
  assert.ok(
    raced.calls.some((text) => text.includes('record_linked_step_run')),
  );
  // The page turns that reason into its re-review sentence.
  assert.equal(
    linkedStepRefusalReason(
      new LinkedStepRefusalError(
        'stale',
        linkedStepId,
        'linkedStep.unavailable',
      ),
    ),
    'stale',
  );
  // An unrelated database error is not mistaken for a refusal.
  const broken = scriptedClient(outState, () => {
    throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
  });
  await assert.rejects(run(broken.client), /deadlock detected/u);
  // Untouched, the same plan records already out.
  const fine = scriptedClient(outState, () => ({
    handedOverBy: '76000000-0000-4000-8000-000000000050',
    handedOverAt: '2031-03-04T09:12:00Z',
  }));
  const runs = await run(fine.client);
  assert.equal(runs[0]!.outcome, 'alreadyOut');
});

test('an in-use booking with no hand-over row is refused at confirm as well (never recorded as already out)', async () => {
  const imported = scriptedClient(
    state({
      ownerRevision: 3,
      live: { ...outState.live!, handedOverAt: null, handedOverBy: null },
    }),
    () => assert.fail('the join writer was reached'),
  );
  await assert.rejects(run(imported.client), (error: unknown) => {
    assert.ok(error instanceof LinkedStepRefusalError, String(error));
    assert.equal(error.reason, 'stale');
    return true;
  });
});

test('only a person on the page confirms a linked step: any channel but UI is refused on the confirm side', async () => {
  for (const channel of ['SYSTEM', 'AGENT', 'WORKFLOW', 'IMPORT', 'API'])
    await assert.rejects(
      prepareLinkedSteps(
        {} as never,
        { ...(runRequest as object), channel } as never,
        moveDefinition,
        {} as never,
      ),
      (error: unknown) => {
        assert.ok(error instanceof LinkedStepRefusalError, String(error));
        assert.equal(error.details.engineCode, 'linkedStep.channel');
        return true;
      },
      channel,
    );
  assert.deepEqual([...LINKED_STEP_CHANNELS], ['UI']);
  assert.deepEqual([...LINKED_STEP_REVIEW_CHANNELS], ['UI']);
});

test('a release that holds no design declares no step and is still read', () => {
  assert.doesNotThrow(
    () => declaresLinkedSteps(mergedSteps(null)),
    'a release without a design cannot be read',
  );
  for (const none of [null, undefined, {}])
    assert.deepEqual(
      postingOperationReaderFloors(none),
      postingOperationReaderFloors({ stateMachines: [], operations: [] }),
    );
});
