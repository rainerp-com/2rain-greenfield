/**
 * SAY-BOOK: what the engine of clocked time states (`operations.timeClock`):
 * a clock that starts, one that stops, time that is put right, and what an hour
 * of a person costs, as they work today. Every need stands in its code; the place is beside it. `T` is
 * `db/migrations/0398_time_rules.sql` (`time_apply`), `C` its `time_correct`,
 * `S` `time_stage_allows` (0303 and after).
 *
 * What is stated was pressed on PostgreSQL (`config-clock.proof.ts`). A clock
 * that asks something of whoever stops it, that starts with another one, or on
 * work that is named there and then, was not: each is “not known” by its name.
 */
import { clockStageOwners } from './clock-stages.js';
import {
  act,
  boxesOf,
  labelOf,
  live,
  movesOf,
  withLines,
  type OnAct,
  type StatedBooking,
} from './config-blocks-booking.js';
import {
  CALENDAR,
  CLOCK_ROW,
  MINE_BY,
  OWN,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Inside,
  type Need,
  type Statement,
  type Value,
  type Want,
  type Where,
} from './config-contract.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { rows, target, type Json } from './record-fact.js';

/** Whoever clocks in is a worker: their sign-in is tied to the record of one
 * (`staff_linked_record`). It is done for each person, on the page of staff. */
export const LINKED_WORKER = Object.freeze({
  id: 'signInOfWorker',
  label: 'the worker that the sign-in of whoever clocks belongs to',
  is: 'setUp',
  page: 'Staff',
}) satisfies Value;

const clockOf = (op: Json) => op.timeClock as Json | undefined;
const clocks = (design: unknown) =>
  live(design, 'operations').flatMap((op) => {
    const clock = clockOf(op);
    return clock ? [{ op, clock }] : [];
  });
const STATED = ['clockIn', 'clockOut', 'correct', 'setRate'] as const;
type Stated = (typeof STATED)[number];
const LEFT = {
  asks: 'engine: what a clock asks of whoever clocks',
  named: 'engine: work that whoever clocks in names there and then',
  startsWithJob: 'engine: a day that starts with the first job',
  jobAtEnd: 'engine: what the end of a day does with a job',
} as const;
/** What it may ask, each by its own name. */
const ASKED = {
  atEnd: 'what a clock asks of whoever stops it',
  breaks: 'which breaks a clock knows',
  late: 'why somebody is late',
  over: 'why it took longer than was planned',
  approve: 'that hours are approved, and stay as they are from then on',
  wasApproved: 'hours that were approved before, which stay as they are',
} as const;
/** Why this act is not stated; null: it is, and nothing is left out. */
function gapOf(design: unknown, clock: Json): string | null {
  if (!(STATED as readonly string[]).includes(String(clock.operation)))
    return String(clock.operation);
  if (clock.operation === 'setRate')
    return clock.by === undefined ? null : 'by';
  // What the Clock in asks is asked by the others of its block as well, and a
  // day that starts with a job makes itself when a job's clock starts.
  const near = clocks(design).filter(
    ({ clock: one }) =>
      one.blockId === clock.blockId || one.startsWithJob !== undefined,
  );
  return (
    Object.keys(LEFT).find((key) =>
      near.some(({ clock: one }) => one[key] !== undefined),
    ) ?? null
  );
}
/** Whether a clock runs on the record is a row beside its stages (`CLOCK_ROW`),
 * where every clock on it is stated: that of whoever looks at the page. */
const followed = (design: unknown, entityId: string): boolean =>
  clocks(design)
    .filter(({ clock }) => clock.entityId === entityId)
    .every(({ clock }) => gapOf(design, clock) === null);
type Stage = 'none' | 'runs';
const stageId = (entityId: unknown, stage: Stage) =>
  `${String(entityId)} ${CLOCK_ROW} ${stage}`;
/** What a condition finds of “my” clock (`timeClockValue`,
 * `apps/web/src/surface-composition.ts`). */
const reads = (stage: Stage) =>
  Object.fromEntries(
    MINE_BY.map((name) => [name, stage === 'runs' ? 'its entry' : null]),
  );

const ARGUMENTS: Readonly<Record<Stated, Readonly<Record<string, string>>>> = {
  clockIn: {},
  clockOut: {
    entryId: 'the clock it is about',
    entryRevision: 'how that clock was read',
    note: 'a note',
  },
  correct: {
    act: 'what is put right',
    workerRecordId: 'whose time it is',
    startedAt: 'from when',
    endedAt: 'until when',
    reason: 'why',
  },
  setRate: {
    workerRecordId: 'whose rate it is',
    effectiveFrom: 'from which day',
    rate: 'what an hour costs',
    currency: 'in which money',
  },
};
type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  where?: Where,
) => void;
interface At {
  readonly design: unknown;
  readonly operationId: string;
  readonly clock: Json;
  readonly ask: Ask;
  readonly keeps: (
    refusal: string,
    says: string,
    cure: string,
    ...values: readonly string[]
  ) => void;
}
const calendar = ({ ask }: At, needed: string) =>
  ask(
    'timeClock.calendarUndeclared',
    needed,
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );

/** The stages in which a clock may start: those that the owner chose, and never
 * one where the work is over (S; `overStagesOf`). */
function stagesOf(design: unknown, clock: Json) {
  const entityId = String(clock.entityId);
  const rules = rows(clock, 'stages');
  return clockStageOwners(design, entityId).map((owner) => {
    const rule = rules.find((one) => one.entityId === owner.entityId);
    return {
      entityId: owner.entityId,
      label: owner.label,
      chosen: rule !== undefined,
      stateIds: owner.stages
        .filter(
          ({ id, over }) =>
            !over &&
            (rule === undefined ||
              (rule.stateIds as readonly string[]).includes(id)),
        )
        .map(({ id }) => id),
    };
  });
}
const BY: Readonly<Record<Stated, (at: At) => void>> = {
  clockIn: (at) => {
    const { design, clock, ask, keeps } = at;
    const entityId = String(clock.entityId);
    calendar(
      at,
      'the day it counts for is told by the calendar of the company',
    );
    ask(
      'worker.notLinked',
      'the sign-in of whoever clocks in has to be linked to a worker',
      { kind: 'filled', value: LINKED_WORKER.id },
      'Link the sign-in of each person who clocks in to a worker, on the page of staff.',
    );
    const other = stagesOf(design, clock).find(
      (one) => one.entityId !== entityId,
    );
    const link = live(design, 'relations').find(
      (one) =>
        one.ownership === 'parentScopedChild' &&
        target(one.sourceEntity) === entityId,
    );
    if (other && link)
      ask(
        // Those that the owner chose, or only that its work is not over (S).
        other.chosen ? 'timeClock.stageNotAllowed' : 'timeClock.recordOver',
        `its ${other.label} has to stand where a clock may start`,
        { kind: 'stage', stateIds: other.stateIds },
        `Let a clock start in a stage that the ${other.label} can reach.`,
        { at: 'linked', relationId: String(link.relationId) },
      );
    const work = clock.openWork as Json | undefined;
    if (work)
      keeps(
        'timeClock.workOpen',
        `while one of its ${labelOf(design, String(work.entityId))} is open the clock starts on that one`,
        'Clock in on that one.',
      );
    keeps(
      'timeClock.alreadyHere',
      'the same person may not be clocked in on it already',
      'Clock out first.',
    );
    keeps(
      'timeClock.alreadyClockedIn',
      clock.day
        ? 'no other day of the same person may still run'
        : 'no other clock of the same person may still run',
      'Clock out there first.',
    );
  },
  clockOut: ({ operationId, ask, keeps }) => {
    for (const argument of ['entryId', 'entryRevision'] as const)
      ask(
        'timeClock.inputRefused',
        `the button has to say ${ARGUMENTS.clockOut[argument]!}`,
        { kind: 'filled', value: act(operationId, argument) },
        'Let the button give the clock of whoever presses it.',
      );
    keeps(
      'timeClock.notYourEntry',
      'a clock is stopped only by the person it belongs to',
      'Let that person clock out, or have the time put right.',
    );
    keeps(
      'timeClock.inputRefused',
      'the note may not be longer than 200 characters',
      'Write a shorter note.',
      act(operationId, 'note'),
    );
  },
  correct: (at) => {
    const { operationId, ask, keeps } = at;
    calendar(at, 'the hours are read by the calendar of the company');
    const box = (argument: string, refusal: string, says: string) =>
      ask(
        refusal,
        says,
        { kind: 'filled', value: act(operationId, argument) },
        'Let the button ask for it, as a must.',
      );
    box(
      'act',
      'timeClock.inputRefused',
      'the button has to say what it puts right',
    );
    box(
      'workerRecordId',
      'timeClock.inputRefused',
      'it has to be said whose time it is',
    );
    box(
      'startedAt',
      'timeClock.statedTimeInvalid',
      'the time it began has to be given',
    );
    box(
      'endedAt',
      'timeClock.statedTimeInvalid',
      'the time it ended has to be given',
    );
    box('reason', 'timeClock.reasonRequired', 'it has to be said why');
    const [from, to] = [
      act(operationId, 'startedAt'),
      act(operationId, 'endedAt'),
    ];
    for (const [refusal, says, cure] of [
      [
        'timeClock.statedTimeBackwards',
        'the end has to be after the start',
        'Type a later end.',
      ],
      [
        'timeClock.statedTimeAhead',
        'the end may not be to come',
        'Type an end that has passed.',
      ],
      [
        'timeClock.statedTimeTwice',
        'an hour that comes twice, on the day the clocks change, cannot be typed',
        'Type a time beside that hour.',
      ],
      [
        'timeClock.overlapsOtherEntry',
        'the hours may not meet other hours of the same person',
        'Type hours beside them, or put the others right first.',
      ],
      [
        'timeClock.booksClosed',
        'the day may not be in a month that is closed in the books',
        'Type a later day, or reopen the books.',
      ],
    ] as const)
      keeps(refusal, says, cure, from, to);
    keeps(
      'worker.notLinkedAt',
      'the person has to have been linked to a sign-in when the time began',
      'Choose a person who was, or a later time.',
      act(operationId, 'workerRecordId'),
      from,
    );
    // The buttons beside each clocked time (`correct`, `remove`) have the page's
    // own boxes; they ask the same, and a time that is there.
    keeps(
      'timeClock.nothingChanged',
      'a time that is put right has to become another one',
      'Type another start or end.',
      from,
      to,
    );
    keeps(
      'timeClock.stillRunning',
      'a clock that still runs is not taken away',
      'Clock out first.',
    );
  },
  // `labour_rate_apply` (0406). It writes a rate, and no time and no entry of
  // the books: what the hours cost is worked out where it is read.
  setRate: ({ operationId, ask, keeps }) => {
    for (const [argument, refusal, says] of [
      ['workerRecordId', 'timeClock.rateRefused', 'whose rate it is'],
      [
        'effectiveFrom',
        'timeClock.rateDateRefused',
        'from which day it counts',
      ],
      ['rate', 'timeClock.rateAmountRefused', 'what an hour costs'],
      ['currency', 'timeClock.rateCurrencyUnknown', 'in which money'],
    ] as const)
      ask(
        refusal,
        `it has to be said ${says}`,
        { kind: 'filled', value: act(operationId, argument) },
        'Let the button ask for it, as a must.',
      );
    keeps(
      'timeClock.rateAmountRefused',
      'the rate is an amount of nothing or more, with at most four decimals',
      'Type such an amount.',
      act(operationId, 'rate'),
    );
    keeps(
      'timeClock.rateCurrencyUnknown',
      'the money has to be one that the books know',
      'Choose another currency.',
      act(operationId, 'currency'),
    );
  },
};

const right = (permissionId: unknown): ActRight => ({
  permissionId: String(permissionId),
  to: 'inside',
});
/** Right beside the button's own (T, C: `time_holds`). */
function insideOf(op: Json, clock: Json): Inside {
  return {
    contract: {
      act: `clock.${String(clock.operation)}`,
      label: String(op.label ?? clock.operation),
      values: {},
      rights: [
        right(clock.recordReadPermission),
        ...(clock.operation === 'correct'
          ? [right(clock.timeReadPermission)]
          : clock.operation === 'setRate'
            ? [right(clock.rateReadPermission)]
            : []),
      ],
      ...{ always: [], choices: [] },
    },
    answers: [{ chosen: {} }],
  };
}
/** Where an act on a clock begins and ends. */
function whereOf(design: unknown, clock: Json) {
  const does = clock.operation as Stated;
  const entityId = String(clock.entityId);
  const at = (stage: Stage) => stageId(entityId, stage);
  const own =
    does === 'clockIn'
      ? stagesOf(design, clock).find((one) => one.entityId === entityId)
      : undefined;
  return {
    ...(own ? { from: own.stateIds } : {}),
    ...(followed(design, entityId) && ['clockIn', 'clockOut'].includes(does)
      ? {
          beside: [
            does === 'clockIn'
              ? // Another person can clock in beside the first.
                {
                  ...{ row: CLOCK_ROW, to: at('runs') },
                  from: [at('none'), at('runs')],
                }
              : { row: CLOCK_ROW, from: [at('runs')], to: at('none') },
          ],
        }
      : {}),
  };
}
export function statedClockAct(
  design: unknown,
  op: Json,
): StatedBooking | undefined {
  const clock = clockOf(op);
  if (!clock || gapOf(design, clock) !== null) return undefined;
  const operationId = String(op.operationId);
  const does = clock.operation as Stated;
  const entityId = String(clock.entityId);
  const needs: Need[] = [];
  const ask: Ask = (refusal, says, want, cure, where = OWN) =>
    needs.push({
      ...{ block: 'clock', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  BY[does]({
    ...{ design, operationId, clock, ask },
    keeps: (refusal, says, cure, ...values) =>
      ask(refusal, says, { kind: 'limit', values }, cure),
  });
  const { buttons, shows, fills } = boxesOf(design, operationId);
  if (!buttons.length)
    ask(
      'no button',
      `a button has to press “${String(op.label ?? operationId)}”`,
      {
        kind: 'open',
        why: 'No page of the design has one; what else presses it is not followed.',
      },
      'Give the page of the record a button for it.',
    );
  return {
    block: 'clock',
    act: {
      ...{ entityId, label: String(op.label ?? operationId) },
      ...whereOf(design, clock),
      ...{ shows, fills, needs, inside: insideOf(op, clock) },
    } satisfies Pick<Act, 'entityId' | 'label'> & Partial<Act>,
    // Whoever puts time right, or sets a rate, chooses whose it is.
    sees:
      clock.workerEntityId === undefined ? [] : [String(clock.workerEntityId)],
  };
}

/** SAY-BOOK-CURE: a record does not end, and is not called off, while somebody is
 * clocked in on it or on its lines (`finishRefusal`, record-finish.ts:633); but
 * for an action that waits for the clocks itself, which asks by its own rule. */
function keptClocked(design: unknown): readonly OnAct[] {
  const outs = clocks(design).filter(
    ({ clock }) => clock.operation === 'clockOut',
  );
  const merged = mergedSteps(design);
  return live(design, 'stateMachines').flatMap((machine) => {
    const entityId = target(machine.entity);
    const here = withLines(design, entityId)
      .map((one) => ({
        ...one,
        by: outs
          .filter(({ clock }) => clock.entityId === one.entityId)
          .map(({ op }) => String(op.operationId)),
      }))
      .filter(({ by }) => by.length);
    if (!here.length) return [];
    return movesOf(design, entityId).flatMap(({ move, acts, ends }) => {
      if (!ends && move.meaning !== 'cancels') return [];
      if (
        rows(move, 'conditions').some(
          (one) =>
            one.kind === 'clocksStopped' &&
            one.otherwise === 'refuse' &&
            one.askedWhen === undefined,
        )
      )
        return [];
      const steps = stepsOfMove(
        merged,
        rows(merged, 'stateMachines')
          .flatMap((one) => rows(one, 'transitions'))
          .find((one) => one.transitionId === move.transitionId),
      );
      return here.flatMap(({ entityId: of, where, by }) => {
        // STEPS-1: an action may stop the clock of whoever presses it by itself.
        const own = steps.some(
          (step) =>
            step.operationKind === 'action' &&
            !step.relationId &&
            by.includes(step.operationId),
        );
        const need: Need = {
          ...{ block: 'clock', where, otherwise: 'refuse' },
          says: `nobody${own ? ' else' : ''} may still be clocked in on ${of === entityId ? 'it' : `one of its ${labelOf(design, of)}`}`,
          // Whose clock else may run is no row of anybody who looks at it.
          want:
            own || !followed(design, of)
              ? { kind: 'settled', by }
              : {
                  ...{ kind: 'stage', row: CLOCK_ROW },
                  stateIds: [stageId(of, 'none')],
                },
          cure: 'Let whoever is clocked in press Clock out first.',
          refusal: 'MODULE_RECORD_STILL_HAS',
        };
        return acts.map((actId) => ({ actId, need }));
      });
    });
  });
}

/** The acts stand with those of all engines (`engine act`). */
registerConfigBlock({
  block: 'clock',
  nature: {
    // The hours are billed and cost money, and a right of its own is brought.
    ...{ money: true, stock: false, givesRight: true },
    changed: {
      by: ['setTimeClockRules', 'declareClockStages', 'declareClockAsks'],
      but: 'on which records people clock',
    },
    takenOff: { none: 'No change takes a clock off a live design.' },
  },
  reads: {
    operations: `operationId label lifecycle=active|retired
      timeClock(operation=${STATED.join('|')} blockId entityId day
        recordReadPermission timeReadPermission rateReadPermission
        workerEntityId
        stages(entityId stateIds) openWork(entityId))`,
    timeClockRules: '',
    relations: `relationId sourceEntity@ref ownership=parentScopedChild|reference
      lifecycle=active|retired`,
    entities: 'entityId label lifecycle=active|retired',
    stateMachines: `machineId entity@ref initialState@ref
      lifecycle=active|retired stateField(fieldId) states(stateId label)
      transitions(transitionId fromState@ref toState@ref meaning=cancels
        linkedSteps(operationKind=action relationId operationId)
        conditions:clocksStopped(otherwise=refuse askedWhen))`,
    surfaces: `lifecycle=active|retired composition(actions(
      inputs(inputId required) steps(operation@ref bindings(path value@given))))`,
  },
  quiet: {
    'how it is kept, and only told on a page': {
      operations: `timeClock(bindingVersion=time.entry/v1 stages(stateFieldId)
        openWork(stateFieldId stateIds relationId))`,
      timeClockRules: `overlap=refuse revision flagOpenAfterHours
        selfCorrect=none|ownOpenEnd|ownUnapproved`,
    },
  },
  open: {
    ...Object.fromEntries(
      Object.entries(LEFT)
        // Named part by part below.
        .filter(([key]) => key !== 'asks')
        .map(([key, why]) => [`operations.timeClock.${key}`, why]),
    ),
    ...Object.fromEntries(
      Object.entries(ASKED).map(([key, why]) => [
        `operations.timeClock.asks.${key}`,
        `engine: ${why}`,
      ]),
    ),
    'operations.timeClock.by': 'engine: a rate that stands for a sort of work',
    'timeClockRules.overlap=switch': 'engine: a clock that moves with a person',
    'timeClockRules.overlap=allow': 'engine: several clocks of one person',
  },
  touches: (design) => [
    ...new Set(clocks(design).map(({ clock }) => String(clock.entityId))),
  ],
  states: (design): Statement => {
    const all = clocks(design).filter(
      ({ clock }) => gapOf(design, clock) === null,
    );
    const values: Value[] = [CALENDAR, LINKED_WORKER];
    const stages: NonNullable<Statement['stages']>[number][] = [];
    for (const { op, clock } of all) {
      const entityId = String(clock.entityId);
      for (const [argument, label] of Object.entries(
        ARGUMENTS[clock.operation as Stated],
      ))
        values.push({
          ...{ id: act(String(op.operationId), argument), label, entityId },
          is: 'inAct',
        });
      if (
        clock.operation !== 'clockIn' ||
        !followed(design, entityId) ||
        stages.some((one) => one.entityId === entityId)
      )
        continue;
      stages.push({
        ...{ row: CLOCK_ROW, label: 'the clock', entityId },
        initial: stageId(entityId, 'none'),
        states: [
          {
            ...{ stateId: stageId(entityId, 'none'), label: 'not running' },
            ...{ end: true, reads: reads('none') },
          },
          {
            ...{ stateId: stageId(entityId, 'runs'), label: 'running' },
            reads: reads('runs'),
          },
        ],
      });
    }
    return {
      ...{ values, stages, needs: keptClocked(design) },
      // Without the rules of the whole business no clock starts (T).
      open:
        all.length && (design as Json).timeClockRules === undefined
          ? [
              {
                block: 'clock',
                subject: 'timeClockRules',
                why: 'There are clocks, and no rules of the business for them.',
                entityIds: all.map(({ clock }) => String(clock.entityId)),
              },
            ]
          : [],
    };
  },
});
