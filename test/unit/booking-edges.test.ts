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
  slotPeriodTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { stillHeldBy } from '../../packages/canonical-model/src/linked-step.js';
import {
  compiledMoveConditions,
  MOVE_CONDITION_SENTENCES,
} from '../../packages/canonical-model/src/move-condition.js';
import {
  holdStates,
  mutualWaitProblem,
} from '../../packages/canonical-model/src/record-hold.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import { billedPeriodWords } from '../../packages/canonical-model/src/billed-period.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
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
  // does not wait (the next test reads what is compiled).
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

const JOB = `${NS}:entity.${TYPES.job}`;
const UNIT_LINK = `${NS}:relation.${TYPES.job}_fleet_unit`;
/** Every job move, with what it still waits for once compiled. */
const waitsOf = (of: Row) => {
  const machine = (of.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === JOB,
  )!;
  return Object.fromEntries(
    (machine.transitions as Row[]).map((t) => [
      t.label,
      compiledMoveConditions(of, machine as never, t)?.length ?? 0,
    ]),
  );
};
const placed = (name: string) =>
  composed.changes.findIndex((change) => change.name === name);
const RULE_AT = placed('A job does not close while its unit is in repair');
const STEP_AT = placed('Take unit in moves the unit too');
const GIVE = 'Return unit to service';
const closeRule = chain[RULE_AT]!;
/** The same changes, with this rule before the two linked steps. */
const ruleFirst = (rule: unknown) => {
  const rest = chain.filter((_, index) => index !== RULE_AT);
  return applyCustomizationPatches(composed.base, [
    ...rest.slice(0, STEP_AT),
    rule as CustomizationPatch,
    ...rest.slice(STEP_AT),
  ]);
};

test('a rule on a move and a linked step on it give the same design, whichever came first', () => {
  const first = authored(ruleFirst(closeRule));
  assert.equal(
    waitsOf(first)[GIVE],
    0,
    'the job waits for the unit it alone can bring back',
  );
  assert.deepEqual(waitsOf(first), waitsOf(composed.authored));
  assert.deepEqual(waitsOf(first), {
    Open: 0,
    Close: 1,
    Cancel: 0,
    'Take unit in': 0,
    [GIVE]: 0,
  });
  assert.deepEqual(first.stateMachines, composed.authored.stateMachines);
});

test('taking the step off keeps the owner’s rule on that move, and says so', () => {
  const off = authored(
    apply({ kind: 'addLinkedStep', entity: JOB, action: GIVE, remove: true }),
  );
  assert.equal(
    waitsOf(off)[GIVE],
    1,
    'the rule was dropped with the step: the job closes while its unit is in repair',
  );
  assert.deepEqual(
    moveConditionLines(composed.authored as never, off as never),
    [
      `Close and ${GIVE} on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected.`,
    ],
  );
  const without = authored(
    applyCustomizationPatches(composed.base, chain.slice(0, RULE_AT)),
  );
  assert.deepEqual(
    moveConditionLines(without as never, composed.authored as never),
    [
      `Close on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected. ${GIVE} on Jobs does not wait: its own linked step makes the Fleet units Available. If that step is taken off, it waits too.`,
    ],
  );
});

test('a rule that stops the giving-back move itself is refused in either order, naming both changes', () => {
  const always = {
    kind: 'guardMove',
    entity: JOB,
    action: 'Close',
    requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
  };
  const said = (outcome: ReturnType<typeof apply>) => {
    assert.equal(outcome.status, 'refused', 'a dead end was accepted');
    return (outcome as { message: string }).message;
  };
  const after = said(apply(always));
  assert.equal(said(ruleFirst(always)), after);
  assert.equal(
    after,
    `“${GIVE}” on Jobs waits until the linked Fleet units is Available, but the linked step of “${GIVE}” on Jobs is what lets the Fleet units go from In repair. Neither could ever be done. Make the rule leave out a record with no Fleet units linked: then it does not stop the action that brings the Fleet units there itself.`,
  );
});

test('the compiler refuses the dead end too, whatever wrote it', () => {
  // The rule as it would stand, had nobody looked when it was drafted.
  const always = authored(
    applyCustomizationPatches(composed.base, [
      ...chain.slice(0, STEP_AT),
      {
        kind: 'guardMove',
        entity: JOB,
        action: 'Close',
        requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
      },
    ]),
  );
  const tampered = structuredClone(composed.authored);
  tampered.formulaRules = always.formulaRules;
  assert.throws(
    () =>
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        tampered,
        customPermissionBindings(tampered),
      ),
    /“Return unit to service” on Jobs waits until the linked Fleet units is Available, but/u,
    'the compiler accepted a design in which two records wait for each other',
  );
});

test('a cancelled record lets go; one that waits before it gives back still holds', () => {
  const move = (from: string, to: string, cancels = false) => ({
    from,
    to,
    cancels,
  });
  const [take, give] = [move('open', 'in'), move('ready', 'closed')];
  const moves = [
    take,
    move('in', 'ready'),
    give,
    move('in', 'cancelled', true),
    move('cancelled', 'in'),
  ];
  assert.deepEqual([...holdStates([take], [give], moves)].sort(), [
    'in',
    'ready',
  ]);
  assert.deepEqual(holdStates([take], [], moves), []);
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
    mutualWaitProblem(design(cases, other))?.rule ?? null;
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

test('the assistant and the form draft the same two changes from the listed choices', async () => {
  const targets = customizationTargets(composed.authored as never);
  const assistant = async (kind: string, input: Row) => {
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
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    return (proposal as { patch: Row }).patch;
  };
  const form = async (submission: Record<string, string>) => {
    const drafts: Row[] = [];
    await renderCustomizeScreen(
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
        targets: () => Promise.resolve(targets),
        draft: (patch: Row) => {
          drafts.push(patch);
          return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
      } as unknown as Parameters<typeof renderCustomizeScreen>[0],
      '/?customize',
      { action: 'draft', ...submission },
    );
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
});
