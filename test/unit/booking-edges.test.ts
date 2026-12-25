/**
 * BOOKING-EDGES-1: the words and the choices of the packet, without a
 * database: the billed period, the hours a record says, which records hold
 * another, and the two settings an owner makes through Customize.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bookingNotices,
  periodCompared,
  recordPeriod,
} from '../../apps/web/src/booking-task.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  draftSlotPeriod,
  renderReleaseDiff,
  slotPeriodTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { linkedMoveLine } from '../../apps/web/src/linked-step-review.js';
import { stillHeldBy } from '../../packages/canonical-model/src/linked-step.js';
import { MOVE_CONDITION_SENTENCES } from '../../packages/canonical-model/src/move-condition.js';
import {
  mutualWaits,
  stepDoes,
  stepOutcome,
} from '../../packages/canonical-model/src/record-hold.js';
import { billedPeriodWords } from '../../packages/canonical-model/src/billed-period.js';
import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { draftResourceBlock } from '../../packages/customization/src/booking-rules.js';
import { diffSemanticModels } from '../../packages/compiler/src/index.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const wall = (instant: string) => instant.slice(0, 16).replace('T', ' ');
const line = {
  periodStart: '2026-03-02T09:00:00Z',
  periodEnd: '2026-03-06T10:00:00Z',
};

test('a billed line says when it was out, beside the agreed time where they differ', () => {
  const words = (use: Parameters<typeof billedPeriodWords>[1]) =>
    billedPeriodWords(line, use, wall);
  // Agreed Monday to Thursday; out Wednesday, back Friday (billed to it).
  assert.deepEqual(
    words({
      start: '2026-03-04T08:30:00Z',
      end: '2026-03-06T10:00:00Z',
      agreedEnd: '2026-03-05T09:00:00Z',
    }),
    [
      '2026-03-04 08:30 (agreed 2026-03-02 09:00)',
      '2026-03-06 10:00 (agreed 2026-03-05 09:00)',
    ],
  );
  // Back early and billed to the agreed end: the return is said.
  assert.deepEqual(
    words({
      start: line.periodStart,
      end: '2026-03-04T12:00:00Z',
      agreedEnd: line.periodEnd,
    }),
    ['2026-03-02 09:00', '2026-03-04 12:00 (agreed 2026-03-06 10:00)'],
  );
  // The same times, still out, or not billed by use: nothing beside them.
  const plain = ['2026-03-02 09:00', '2026-03-06 10:00'];
  assert.deepEqual(
    words({
      start: line.periodStart,
      end: line.periodEnd,
      agreedEnd: line.periodEnd,
    }),
    plain,
  );
  assert.deepEqual(
    words({ start: line.periodStart, end: null, agreedEnd: null }),
    plain,
  );
  assert.deepEqual(words(undefined), plain);
});

test('the hours a record says are its own two dates, never a guess', () => {
  const zone = 'America/Edmonton';
  const from = { start: 's', end: 'e' };
  const says = (s: unknown, e: unknown, where = zone) =>
    recordPeriod(from, (id) => (id === 's' ? s : e), where);
  const [start, end] = ['2026-06-01T15:00:00.000Z', '2026-06-03T15:00:00.000Z'];
  assert.deepEqual(says({ instant: start }, { instant: end })?.entry, {
    start: '2026-06-01T09:00',
    end: '2026-06-03T09:00',
    startOffset: '',
    endOffset: '',
  });
  // A time that happens twice keeps which one it is.
  const twice = says(
    '2026-11-01T06:30:00Z',
    '2026-11-02T06:30:00Z',
    'America/New_York',
  )!.entry;
  assert.equal(twice.start, '2026-11-01T01:30');
  assert.equal(twice.startOffset, '-18000');
  assert.equal(says(start, null), null);
  assert.equal(says(end, start), null);
  const chosen = JSON.stringify({
    kind: 'time',
    start: '2026-06-01T09:00',
    end: '2026-06-04T09:00',
  });
  const read = (id: string) => (id === 's' ? start : end);
  assert.equal(
    periodCompared(from, read, chosen, zone, 'Order'),
    "This Order says 2026-06-01 09:00 to 2026-06-03 09:00. You chose 2026-06-01 09:00 to 2026-06-04 09:00. The Order's own dates are not changed.",
  );
});

test('dates that became empty, half empty, turned round or unreadable are said, on the page and in the review', () => {
  const zone = 'America/Edmonton';
  const [start, end] = ['2026-06-10T15:00:00.000Z', '2026-06-15T15:00:00.000Z'];
  const slotId = 'n.a:slot.x';
  const notices = (s: unknown, e: unknown, state = 'confirmed') =>
    bookingNotices(
      {
        projections: {
          operation: {
            payload: {
              kind: 'operationCatalogPayload',
              operations: [],
              schemaVersion:
                'northstar.operation-catalog-payload/v0-provisional',
            },
          },
        },
      } as never,
      {
        actions: [
          {
            steps: [],
            inputs: [{ periodFrom: { start: 's', end: 'e' } }],
            conditions: [
              { value: { source: 'booking', slotId, field: 'state' } },
            ],
          },
        ],
        children: [],
      } as never,
      {
        status: 'ready',
        zone,
        slots: new Map([[slotId, { slotId, state, agreed: { start, end } }]]),
      } as never,
      'order',
      (id) => {
        const stored = id === 's' ? s : e;
        if (stored instanceof Error) throw stored;
        return stored;
      },
    ).map((notice) => notice.sentence);
  const chosen = JSON.stringify({
    kind: 'time',
    start: '2026-06-10T09:00',
    end: '2026-06-15T09:00',
  });
  const cases: [name: string, s: unknown, e: unknown, said: string][] = [
    ['no end', start, null, 'has no end (its start is 2026-06-10 09:00)'],
    ['no start', '', end, 'has no start (its end is 2026-06-15 09:00)'],
    ['no dates', null, undefined, 'has no start and no end'],
    [
      'an end before the start',
      '2026-06-20T15:00:00Z',
      end,
      'ends before it starts: 2026-06-20 09:00 to 2026-06-15 09:00',
    ],
    [
      'an end at the start',
      start,
      start,
      'starts and ends at the same time: 2026-06-10 09:00 to 2026-06-10 09:00',
    ],
    [
      'dates that are not shown',
      new Error('withheld'),
      end,
      'has dates that cannot be read here',
    ],
  ];
  assert.deepEqual(notices(start, end), []);
  for (const [name, s, e, said] of cases) {
    assert.deepEqual(
      notices(s, e),
      [
        `This role is booked for 2026-06-10 09:00 to 2026-06-15 09:00, but this order ${said}. The booking was not moved. To book other hours, correct the dates of this order, cancel the booking and hold again.`,
      ],
      `the page is silent about ${name}`,
    );
    assert.equal(
      periodCompared(
        { start: 's', end: 'e' },
        (id) => {
          const stored = id === 's' ? s : e;
          if (stored instanceof Error) throw stored;
          return stored;
        },
        chosen,
        zone,
        'order',
      ),
      `This order ${said}. You chose 2026-06-10 09:00 to 2026-06-15 09:00. The order's own dates are not changed.`,
      `the review is silent about ${name}`,
    );
  }
  assert.match(notices(start, null, 'inUse')[0]!, /handed over already/u);
});

test('who still holds, or booked, is named only as far as it may be seen', () => {
  assert.equal(stillHeldBy(['Job B']), 'Job B still holds it');
  assert.equal(
    stillHeldBy(['Job B', null]),
    'Job B and another record still hold it',
  );
  assert.equal(
    stillHeldBy([null, null]),
    'another record you cannot see still holds it',
  );
  const booking = { state: 'confirmed', start: 'a', end: 'b' } as const;
  assert.equal(
    MOVE_CONDITION_SENTENCES.booked('Loader 1', [{ ...booking, by: null }]),
    'Loader 1 is booked. You cannot see which record booked it.',
  );
});

const composed = composeThreeInOne();
const chain = composed.changes.map((change) => change.patch);
const apply = (...more: unknown[]) =>
  applyCustomizationPatches(composed.base, [
    ...chain,
    ...(more as CustomizationPatch[]),
  ]);
const authored = (outcome: ReturnType<typeof apply>) => {
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 400),
  );
  return (outcome as { authored: Row }).authored;
};

test('the dates a role books for are set, replaced and taken off through Customize', () => {
  const [target] = slotPeriodTargets(composed.authored);
  assert.equal(target?.role, 'Fleet unit');
  assert.deepEqual(
    target.dates.map((d) => d.label),
    ['Starts at', 'Ends at'],
  );
  const { start, end } = target.taken!;
  const slotId = target.slotId;
  assert.throws(
    () =>
      draftSlotPeriod([target], {
        action: 'takePeriod',
        slotId,
        start,
        end: start,
      }),
    /two different fields/u,
  );
  const off = authored(
    apply(draftSlotPeriod([target], { action: 'leavePeriod', slotId })),
  );
  assert.equal(slotPeriodTargets(off)[0]!.taken, undefined);
  // The same choice again changes nothing, so it is refused.
  const again = apply(
    draftSlotPeriod([target], { action: 'takePeriod', slotId, start, end }),
  );
  assert.equal(again.status, 'refused');
});

test('a warning that waits for a signature is refused: it lets the move go ahead', () => {
  const outcome = apply({
    kind: 'guardMove',
    entity: `${NS}:entity.${TYPES.job}`,
    action: 'Close',
    requires: { kind: 'signed', field: `${NS}:document_field.any` },
    otherwise: 'warn',
  });
  assert.equal(outcome.status, 'refused');
  assert.match(
    (outcome as { message: string }).message,
    /^A warning cannot wait for a signature\./u,
  );
});

test('a rule on an action warns or refuses, and is not put on the move that does what it asks', () => {
  const machine = (of: Row, type: string) =>
    (of.stateMachines as Row[]).find(
      (m) => (m.entity as Row).targetId === `${NS}:entity.${type}`,
    )!;
  const conditions = (of: Row, type: string) =>
    Object.fromEntries(
      (machine(of, type).transitions as Row[]).map((t) => [
        t.label,
        (t.conditions as Row[] | undefined)?.map((c) => [c.kind, c.otherwise]),
      ]),
    );
  assert.deepEqual(conditions(composed.authored, TYPES.unit), {
    'Send to repair': [['notBooked', 'warn']],
    'Back in service': undefined,
  });
  const jobs = conditions(composed.authored, TYPES.job);
  assert.deepEqual(jobs.Close, [['linkedIn', 'refuse']]);
  // It is written on every move into Closed; the one that does it itself
  // does not wait (`booking-edges-order` reads what is compiled).
  assert.deepEqual(jobs['Return unit to service'], jobs.Close);
  const refused = (patch: Row) => {
    const outcome = apply(patch);
    assert.equal(outcome.status, 'refused', JSON.stringify(outcome));
    return (outcome as { message: string }).message;
  };
  const rule = { kind: 'guardMove', entity: `${NS}:entity.${TYPES.job}` };
  assert.match(
    refused({ ...rule, action: 'Close', requires: { kind: 'notBooked' } }),
    /No record books a Jobs/u,
  );
  assert.match(
    refused({
      ...rule,
      entity: `${NS}:entity.${TYPES.unit}`,
      action: 'Send to repair',
      requires: { kind: 'notBooked' },
    }),
    /already looks at this/u,
  );
});

test('what a step does is read from its two stages and the owner’s word, never from the design around it', () => {
  const stopped = new Set(['out', 'check', 'repair']);
  const does = (from: string, to: string, keeps = false, cancels = false) =>
    stepDoes({ from, to, keeps }, cancels, stopped);
  assert.equal(does('free', 'out'), 'keeps');
  assert.equal(does('out', 'free'), 'lets');
  assert.equal(does('out', 'free', true), 'lets');
  // Between two stopped stages the owner says it; unsaid, it passes it on.
  assert.equal(does('out', 'check'), 'lets');
  assert.equal(does('out', 'check', true), 'keeps');
  assert.equal(does('free', 'sold'), 'other');
  // A cancelled record has nothing, whatever its step does.
  assert.equal(does('out', 'check', true, true), 'lets');
  assert.equal(does('free', 'out', false, true), 'lets');

  const at = (
    did: 'keeps' | 'lets',
    state: string,
    who: { has?: true; had?: true; others?: true } = {},
    [from, to]: readonly [string, string] = ['out', 'check'],
  ) =>
    stepOutcome(did, { from, to }, stopped, {
      state,
      has: false,
      had: false,
      others: false,
      ...who,
    });
  // Whoever has it goes on, wherever it stands; whoever has not is refused.
  assert.equal(at('keeps', 'repair', { has: true }), 'goesOn');
  assert.equal(at('keeps', 'repair', { has: true, others: true }), 'goesOn');
  assert.equal(at('keeps', 'repair'), 'wrongState');
  assert.equal(at('keeps', 'free'), 'wrongState');
  // Two jobs on one machine; not one hire's second step onto another's unit.
  assert.equal(at('keeps', 'check', { others: true }), 'alreadyMoved');
  assert.equal(at('keeps', 'check', { others: true, had: true }), 'held');
  // Letting go is never refused.
  assert.equal(at('lets', 'free', { has: true }), 'free');
  assert.equal(at('lets', 'repair', { has: true }), 'elsewhere');
  assert.equal(at('lets', 'out', { has: true, others: true }), 'stillHeld');
  assert.equal(
    at('lets', 'out', { others: true }, ['out', 'free']),
    'stillHeld',
  );
  // One that has nothing passes it on as it did before holds were stored.
  assert.equal(at('lets', 'out', { others: true }), 'move');
});

test('a step that lets go says so, and never that this record has to come back', () => {
  const said = (extra: Partial<Parameters<typeof linkedMoveLine>[0]>) =>
    linkedMoveLine(
      {
        kind: 'move',
        stepId: 's',
        operationId: 'o',
        targetEntityId: 'e',
        targetRecordId: 'r',
        outcome: 'letGo',
        fromStateId: 'Out',
        toStateId: 'Checking',
        currentStateId: 'In repair',
        ...extra,
      },
      {
        step: 'Take back',
        target: 'Unit',
        targetName: 'U-1',
        state: String,
        heldBy: ['Job B'],
      },
    );
  assert.equal(
    said({ outcome: 'stillHeld' }),
    "Unit U-1 stays In repair: Job B still holds it. Confirming finishes this record's step all the same; Unit U-1 does not move with it.",
  );
  assert.match(said({ stays: 'noMove' }), /this record no longer holds it\.$/u);
  assert.equal(
    said({ outcome: 'wrongState', heldBy: [{ entityId: 'j', recordId: 'b' }] }),
    "Unit U-1 is In repair: Job B still holds it, so this record can't take it again (Take back). Finish that first.",
  );
  const heldBy = [{ entityId: 'j', recordId: 'b' }];
  assert.equal(
    said({ outcome: 'goesOn' }),
    'Unit U-1 stays In repair, not Checking: it was moved from Out in the meantime. Confirming goes on with this record, which still has it.',
  );
  assert.match(
    said({ outcome: 'alreadyMoved', heldBy }),
    / Job B still holds it: Unit U-1 comes back when every one of them has let it go\.$/u,
  );
});

// A holder "Case" and the bookable "Thing" it takes in and gives back.
type Edge = readonly [label: string, from: string, to: string, extra?: Row];
const design = (cases: readonly Edge[], things: readonly Edge[]) => {
  const machine = (of: string, initial: string, edges: readonly Edge[]) => ({
    machineId: `t.x:machine.${of}`,
    entity: { targetId: of },
    initialState: { targetId: initial },
    states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map(
      (stateId) => ({ stateId, label: stateId }),
    ),
    transitions: edges.map(([name, from, to, extra]) => ({
      transitionId: `${of}.${name}`,
      label: name,
      fromState: { targetId: from },
      toState: { targetId: to },
      ...extra,
    })),
  });
  const owned = { companyOwnership: 'entityOwned' };
  const get = (of: string) => ({
    queryId: `get.${of}`,
    queryType: 'get',
    tier: 'q0',
    sourceEntity: { targetId: of },
  });
  const link = (relationId: string, from: string, to: string) => ({
    relationId,
    cardinality: 'manyToOne',
    sourceEntity: { targetId: from },
    targetEntity: { targetId: to },
  });
  const press = (of: string) => (edge: Edge) => ({
    operationId: `${of}.${edge[0]}`,
    effect: { transition: { targetId: `${of}.${edge[0]}` } },
  });
  return {
    entities: [
      { entityId: 'Case', label: 'Case', ...owned },
      { entityId: 'Thing', label: 'Thing', ...owned },
    ],
    queries: [get('Case'), get('Thing')],
    relations: [link('uses', 'Case', 'Thing'), link('for', 'Thing', 'Case')],
    stateMachines: [
      machine('Case', cases[0]![1], cases),
      machine('Thing', things[0]![1], things),
    ],
    operations: [
      ...cases.map(press('Case')),
      ...things.map(press('Thing')),
      {
        operationId: 'book',
        booking: {
          resourceEntity: 'Thing',
          resourceBlocks: {
            fieldId: 't.x:derived_state_field.machine.Thing',
            values: ['In', 'Checked', 'Scrapped'],
          },
        },
      },
    ],
  };
};
const wait = (relationId: string, ...stateIds: string[]) => ({
  conditions: [{ kind: 'linkedIn', relationId, stateIds, otherwise: 'refuse' }],
});
const does = (operationId: string) => ({
  linkedSteps: [{ operationKind: 'move', relationId: 'uses', operationId }],
});
const takes: Edge = ['Take', 'Open', 'Working', does('Thing.Send')];
const gives: Edge = ['Give', 'Ready', 'Closed', does('Thing.Back')];
const things: readonly Edge[] = [
  ['Send', 'Free', 'In'],
  ['Check', 'In', 'Checked'],
  ['Back', 'In', 'Free'],
  ['Scrap', 'In', 'Scrapped'],
];

test('records that would wait for each other for good are refused; a wait that can end is not', () => {
  const ready = (extra: Row = {}): Edge => ['Ready', 'Working', 'Ready', extra];
  const problem = (cases: readonly Edge[], other = things) =>
    mutualWaits(design(cases, other))[0]?.rule ?? null;
  assert.equal(problem([takes, ready(), gives]), null);
  // An earlier move of the holder waits for what only its last one does.
  assert.match(
    problem([takes, ready(wait('uses', 'Free')), gives]) ?? 'accepted',
    /^“Ready” on Case waits until the linked Thing is Free, but the linked step of “Give” on Case is what lets the Thing go from In\. Neither could ever be done\./u,
  );
  // A stage the thing reaches while it is held; a scrapped thing is a dead
  // end of its own, not two records waiting for each other.
  assert.equal(problem([takes, ready(wait('uses', 'Checked')), gives]), null);
  // The thing's own move waits for a stage the holder is not in by then, and
  // the thing has no other way on.
  const backWaits = (...stages: string[]): Edge[] => [
    ['Send', 'Free', 'In'],
    ['Back', 'In', 'Free', wait('for', ...stages)],
  ];
  assert.match(
    problem(
      [takes, ready(), gives, ['File', 'Closed', 'Filed']],
      [...backWaits('Filed')],
    ) ?? 'accepted',
    /^“Back” on Thing waits until the linked Case is Filed, but the linked step of “Give” on Case does it while the Case goes to Closed\./u,
  );
  assert.equal(problem([takes, ready(), gives], backWaits('Closed')), null);
  // Given back through a stage that stops bookings too: the same dead end.
  const viaCheck: Edge = ['Give', 'Ready', 'Closed', does('Thing.Check')];
  const checks: readonly Edge[] = [
    ['Send', 'Free', 'In'],
    ['Check', 'In', 'Checked'],
    ['Pass', 'Checked', 'Free'],
  ];
  assert.equal(problem([takes, ready(), viaCheck], checks), null);
  assert.match(
    problem([takes, ready(wait('uses', 'Free')), viaCheck], checks) ??
      'accepted',
    /^“Ready” on Case waits until the linked Thing is Free, but the linked step of “Give” on Case is what lets the Thing go from In\./u,
  );
  // Two plain rules, no step at all.
  const plain = (stage: string) =>
    problem(
      [['Close', 'Open', 'Closed', wait('uses', 'Paid')]],
      [
        ['Send', 'Free', 'Sent'],
        ['Pay', 'Sent', 'Paid', wait('for', stage)],
      ],
    );
  assert.equal(
    plain('Closed'),
    '“Close” on Case waits until the linked Thing is Paid, and “Pay” on Thing waits until the linked Case is Closed. Neither could ever be done. Change one of the two rules.',
  );
  assert.equal(plain('Open'), null);
});

/** The company with a check after a repair that the job itself waits for; a
 * unit waiting for it cannot be booked either. */
const withCheck = () => {
  const inRepair = `${NS}:state.${TYPES.unit}_in_repair`;
  const design = JSON.parse(
    JSON.stringify(
      authored(
        apply(
          {
            kind: 'extendLifecycle',
            entity: `${NS}:entity.${TYPES.unit}`,
            states: [{ label: 'Awaiting check', role: 'attention' }],
            transitions: [
              {
                label: 'Send to check',
                from: 'In repair',
                to: 'Awaiting check',
              },
              { label: 'Checked', from: 'Awaiting check', to: 'Available' },
            ],
          },
          {
            kind: 'extendLifecycle',
            entity: `${NS}:entity.${TYPES.job}`,
            states: [{ label: 'In check', role: 'inProgress' }],
            transitions: [
              {
                label: 'Send for check',
                from: 'Unit in repair',
                to: 'In check',
              },
              { label: 'Check passed', from: 'In check', to: 'Closed' },
            ],
          },
        ),
      ),
    ),
    (key, value: unknown) =>
      key === 'values' && JSON.stringify(value) === JSON.stringify([inRepair])
        ? [inRepair, `${NS}:state.${TYPES.unit}_awaiting_check`]
        : value,
  ) as Row;
  design.package = composed.base.package;
  return design;
};
/** What the approver reads about a change of `design`. */
const approverReads = (design: Row, change: Row) => {
  const next = authored(
    applyCustomizationPatches(design, [
      change as unknown as CustomizationPatch,
    ]) as ReturnType<typeof apply>,
  );
  const [from, to] = [design, { ...next, package: design.package }].map((of) =>
    normalizeApplicationPackage(structuredClone(of) as never),
  );
  return renderReleaseDiff({
    diff: { changes: diffSemanticModels(from!, to!) } as never,
    from: from as never,
    storage: [],
    to: to as never,
  }).text;
};

test('the assistant and the form draft the same two changes from the listed choices', async () => {
  const targets = customizationTargets(composed.authored as never);
  const assistant = async (kind: string, input: Row, offered = targets) => {
    const answers = [
      { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
      { tool: DRAFT_CUSTOMIZATION_TOOL, input: { kind, ...input } },
    ];
    let turn = 0;
    const proposal = await draftPatchFromRequest(
      {
        modelId: 'booking-edges-scripted',
        next() {
          const answer = answers[turn++];
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer
              ? [
                  {
                    id: `c${String(turn)}`,
                    input: answer.input,
                    name: answer.tool,
                  },
                ]
              : [],
          });
        },
      },
      'As the owner asked',
      offered,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    return (proposal as { patch: Row }).patch;
  };
  const screen = async (
    submission: Record<string, string>,
    offered = targets,
  ) => {
    const drafts: Row[] = [];
    const { html } = await renderCustomizeScreen(
      {
        status: () =>
          Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
          }),
        targets: () => Promise.resolve(offered),
        draft: (patch: Row) => {
          drafts.push(patch);
          return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
      } as unknown as Parameters<typeof renderCustomizeScreen>[0],
      '/?customize',
      { action: 'draft', ...submission },
    );
    return { drafts, html };
  };
  const form = async (
    submission: Record<string, string>,
    offered = targets,
  ) => {
    const { drafts } = await screen(submission, offered);
    assert.equal(drafts.length, 1);
    return drafts[0]!;
  };
  const move = `${NS}:operation.${TYPES.unit}_action_back_in_service`;
  const entity = `${NS}:entity.${TYPES.unit}`;
  const rule = await assistant('guardMove', {
    entity,
    action: move,
    notBooked: true,
    otherwise: 'warn',
  });
  assert.deepEqual(rule, {
    kind: 'guardMove',
    entity,
    action: 'Back in service',
    requires: { kind: 'notBooked' },
    otherwise: 'warn',
  });
  assert.deepEqual(
    await form({
      kind: 'guardMove',
      entityId: entity,
      operationId: move,
      notBooked: 'yes',
      otherwise: 'warn',
    }),
    rule,
  );
  const slotId = slotPeriodTargets(composed.authored)[0]!.slotId;
  const dates = await assistant('addBookingSlotTasks', {
    bookingSlotTasks: { action: 'leavePeriod', slotId },
  });
  assert.deepEqual(dates.choices, { period: null });
  assert.deepEqual(
    await form({
      kind: 'addBookingSlotTasks',
      slotId,
      periodAction: 'leavePeriod',
    }),
    dates,
  );
  // Round 5: who has the unit after a step between two stopped stages.
  assert.equal(
    targets.linkedSteps?.some((t) => t.steps.some((s) => s.asksKeeps)),
    false,
    'asked where nothing is to be said',
  );
  const further = customizationTargets(withCheck() as never);
  const step = {
    entity: `${NS}:entity.${TYPES.job}`,
    action: 'Send for check',
    link: `${NS}:relation.${TYPES.job}_fleet_unit`,
    operation: `${NS}:operation.${TYPES.unit}_action_send_to_check`,
  };
  const submitted = {
    kind: 'addLinkedStep',
    entity: step.entity,
    move: step.action,
    step: `${step.link} ${step.operation}`,
  };
  for (const keeps of [true, false]) {
    const drafted = await assistant(
      'addLinkedStep',
      { ...step, keeps },
      further,
    );
    assert.deepEqual(drafted, {
      kind: 'addLinkedStep',
      ...step,
      ...(keeps ? { keeps: true } : {}),
    });
    assert.deepEqual(
      await form({ ...submitted, keeps: keeps ? 'yes' : 'no' }, further),
      drafted,
    );
    const told = approverReads(withCheck(), drafted);
    assert.ok(
      told.includes(
        keeps
          ? 'After this the jobs still has the fleet units: the fleet units cannot be booked until the jobs lets it go.'
          : 'After this the jobs no longer has the fleet units: it passes it on as it stands, for whoever may bring it back.',
      ),
      told,
    );
  }
  // Unsaid, the form asks before anything is drafted. No later action of the
  // job moves the unit, so no is proposed: a finished job would keep it.
  const alone = await screen(submitted, further);
  assert.equal(alone.drafts.length, 0, 'drafted without the owner’s word');
  assert.doesNotMatch(
    alone.html,
    /value="yes" checked/u,
    'a finished record is proposed to keep its unit',
  );
  assert.match(alone.html, /value="no" checked/u);
  assert.match(alone.html, /With yes, the Jobs has it until/u);
  // With “Check passed” bringing it back, yes.
  const gives = authored(
    applyCustomizationPatches(withCheck(), [
      {
        kind: 'addLinkedStep',
        ...step,
        action: 'Check passed',
        operation: `${NS}:operation.${TYPES.unit}_action_checked`,
      } as unknown as CustomizationPatch,
    ]) as ReturnType<typeof apply>,
  );
  const asked = await screen(submitted, customizationTargets(gives as never));
  assert.equal(asked.drafts.length, 0, 'drafted without the owner’s word');
  assert.match(
    asked.html,
    /After this, does this record still have the Fleet units\?/u,
  );
  assert.match(asked.html, /value="yes" checked/u);
  assert.doesNotMatch(asked.html, /value="no" checked/u);

  // Round 6: the list of stages that stop bookings, changed while a step
  // between two of them is in use: one question for it, then the change.
  const used = authored(
    applyCustomizationPatches(withCheck(), [
      { kind: 'addLinkedStep', ...step } as unknown as CustomizationPatch,
    ]) as ReturnType<typeof apply>,
  );
  const inRepair = `${NS}:state.${TYPES.unit}_in_repair`;
  const check = `${NS}:state.${TYPES.unit}_awaiting_check`;
  const narrow = JSON.parse(JSON.stringify(used), (key, value: unknown) =>
    key === 'values' &&
    JSON.stringify(value) === JSON.stringify([inRepair, check])
      ? [inRepair]
      : value,
  ) as Row;
  const offered = customizationTargets(narrow as never);
  const block = offered.bookingRules!.blocks.find(
    (one) => one.resourceEntity === entity,
  )!;
  const chosen = {
    kind: 'declareResourceBlock',
    resourceEntity: entity,
    statusField: block.current!.predicate!.fieldId,
    [`status:${inRepair}`]: 'on',
    [`status:${check}`]: 'on',
  };
  const question = await screen(chosen, offered);
  assert.equal(question.drafts.length, 0, 'the list was drafted unasked');
  assert.match(
    question.html,
    /Send for check on Jobs: After this, does this record still have the Fleet units\?/u,
  );
  assert.match(question.html, /name="keeps:0" value="no" checked/u);
  const answer = {
    entity: step.entity,
    action: step.action,
    link: step.link,
    keeps: true,
  };
  const answeredList = (await form(
    {
      ...chosen,
      'step:0': `${step.entity} ${step.link} ${step.action}`,
      'keeps:0': 'yes',
    },
    offered,
  )) as { patches: { choices: Row | null }[] };
  assert.equal(answeredList.patches[0]!.choices, null);
  assert.deepEqual(answeredList.patches[1]!.choices!.steps, [answer]);
  // The assistant names the same step; without an answer nothing is drafted.
  const free = JSON.parse(JSON.stringify(narrow), (key, value: unknown) =>
    key === 'resourceBlocks' ? undefined : value,
  ) as Row;
  const resourceBlock = {
    action: 'declare',
    resourceEntity: entity,
    fieldId: chosen.statusField,
    values: [inRepair, check],
  };
  const byAssistant = await assistant(
    'declareResourceBlock',
    { resourceBlock: { ...resourceBlock, steps: [answer] } },
    customizationTargets(free as never),
  );
  assert.deepEqual(
    byAssistant.choices,
    answeredList.patches[1]!.choices,
    'the assistant and the form draft two different changes',
  );
  const unanswered = customizationTargets(free as never);
  assert.throws(
    () =>
      draftResourceBlock(unanswered.bookingRules!, {
        kind: 'declareResourceBlock',
        resourceBlock,
      }),
    /“Send for check” on Jobs .* Say yes or no for it\./u,
  );
  await assert.rejects(
    assistant('declareResourceBlock', { resourceBlock }, unanswered),
    /"status":"invalid"/u,
  );
});
