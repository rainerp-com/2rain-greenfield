/**
 * LINKED-STEP S1 (docs/design-notes/LINKED-STEP.md, Status AMENDED 2): the
 * Customize member, the compiler's admission rules with their sentences, the
 * preview the approver reads, the compiled catalog effect, and the pure parts
 * of the step (outcome from the booking state, derived keys, the one command,
 * the page's lines). The writer, the grant chokepoint and the engine are
 * pinned in test/postgres/linked-step.test.ts.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { linkedStepLine } from '../../apps/web/src/linked-step-review.js';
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
  linkedStepKeys,
  linkedStepOutcome,
  refusalForEngineCode,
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
  assert.ok(declaresLinkedSteps(d));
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
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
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
  assert.equal(
    refusalOf((d) => {
      const t = transitionOf(d);
      t.approval = {
        kind: 'moveApproval',
        decider: {
          kind: 'permissionReference',
          schemaVersion: 'v6',
          targetId: 'x',
        },
        schemaVersion: 'v6',
      };
    }),
    'A move that needs an approval cannot also do a linked step.',
  );
  assert.equal(
    refusalOf((d) => {
      const t = transitionOf(d);
      t.linkedSteps = [
        ...(t.linkedSteps as Row[]),
        { ...(t.linkedSteps as Row[])[0], stepId: `${NS}:linkedstep.other` },
      ];
    }),
    'A move does one linked step.',
  );
  assert.equal(
    refusalOf((d) => {
      (transitionOf(d).linkedSteps as Row[])[0]!.operationId =
        `${NS}:operation.custom_visit_rental_hold`;
    }),
    'A linked step does Hand over on a unit or pool booking of the linked record type.',
  );
  assert.equal(
    refusalOf((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === handOverOp,
      )!;
      (op.booking as Row).kind = 'class';
    }),
    'A linked step cannot hand over a class booking.',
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
    compiledLinkedSteps(source).problem?.rule,
    'Two record types cannot step into each other.',
  );
  // One direction alone binds.
  const one = { ...source, stateMachines: [source.stateMachines[0]!] };
  assert.equal(compiledLinkedSteps(one).problem, null);
  // Storage rules: one company through the link, and disjoint ownership trees.
  const entity = (entityId: string, company = true) => ({
    entityId,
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
      one,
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
  assert.equal(
    linkedStepProblem(
      one,
      storage(
        [entity(`${NS}:entity.a`), entity(`${NS}:entity.b`, false)],
        [ab],
      ),
    )?.rule,
    'A linked step joins two record types that belong to one company, through a link that carries the company.',
  );
  assert.equal(
    linkedStepProblem(
      one,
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
      one,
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
  assert.equal(
    linkedStepOutcome(state({ live: { ...state().live!, state: 'inUse' } })),
    'alreadyOut',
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
  // RFC 4122 appendix vector.
  assert.equal(
    uuidV5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'www.example.com'),
    '2ed6657d-e927-568b-95e1-2665a8aea6a2',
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
});

test('the page tells not started, ended, not confirmed and no booking apart', () => {
  const line = (outcome: string, extra: Row = {}) =>
    linkedStepLine(
      {
        stepId: linkedStepId,
        operationId: handOverOp,
        targetEntityId: `${NS}:entity.custom_visit`,
        targetRecordId: null,
        outcome: outcome as never,
        agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
        ...extra,
      },
      'hand over rental unit',
      'Visit',
    );
  const sentences = [
    line('notStarted'),
    line('ended'),
    line('notConfirmed'),
    line('noBooking'),
    line('noBooking', { latestState: 'cancelled' }),
    line('noBooking', { latestState: 'noShow' }),
    line('permission'),
    line('linkEmpty'),
  ];
  assert.equal(new Set(sentences).size, sentences.length);
  assert.equal(
    line('notStarted'),
    "The visit's booking starts at 2031-03-04 09:00 UTC; it can't be handed over before then.",
  );
  assert.equal(
    line('handOver'),
    'This will also hand over rental unit on the visit it links to (recorded when you confirm).',
  );
});
