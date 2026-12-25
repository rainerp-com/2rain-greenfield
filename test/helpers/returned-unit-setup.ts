/**
 * GREEN-TAG-1: the company of THREE-IN-ONE-1 with the whole circle of a
 * rented unit added as design data: its return opens a check with the
 * questions of its kind, the check's outcome opens a repair with what failed,
 * and the repair lets the unit go when its parts, clocks and re-checks are
 * settled. Every opened record is drafted by the function the Builder's form and
 * the assistant call; checks, kinds and repairs are words of this test only.
 */
import assert from 'node:assert/strict';

import {
  draftOpenedRecord,
  guardMoveTargets,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import {
  composeSteps,
  entity,
  initialOf,
  link,
  normalized,
  recordType,
  relation,
  set,
  STEPS,
  TYPES,
  type Step,
  type ThreeInOne,
} from './three-in-one-setup.js';

const NS = 'northstar.app';
export const CHECK_TYPES = {
  kind: 'custom_unit_kinds',
  check: 'custom_unit_checks',
} as const;
const { unit, rental, job } = TYPES;
/** Only in the company with a second stage that cannot be booked. */
export const LOOK = 'custom_second_looks';
const { kind, check } = CHECK_TYPES;
const UNIT_MOVE = {
  out: `${NS}:operation.${unit}_action_send_to_repair`,
  outNoted: `${NS}:operation.${unit}_action_take_noted_unit_in`,
  back: `${NS}:operation.${unit}_action_back_in_service`,
  note: `${NS}:operation.${unit}_action_release_with_a_note`,
  clear: `${NS}:operation.${unit}_action_clear_the_note`,
} as const;

/** A move that also moves the unit it links to; `keeps`: the owner's word on a
 * step between two stages in which the unit cannot be booked. */
const alsoMoves = (
  from: string,
  action: string,
  operation: string,
  keeps?: true,
) => ({
  kind: 'addLinkedStep',
  entity: entity(from),
  action,
  link: relation(`${from}_fleet_unit`),
  operation,
  ...(keeps && { keeps }),
});

/** The stages in which a unit cannot be booked, as the form drafts the list. */
const stopsBookings = (...stages: readonly [string, ...string[]]): Step => ({
  name: `Units cannot be booked while ${stages.join(' or ')}`,
  draft: (authored) => {
    const offers = bookingRuleTargets(normalized(authored) as never);
    const block = offers.blocks.find((b) => b.resourceEntity === entity(unit));
    assert.ok(block?.current?.predicate);
    return {
      kind: 'changeSet',
      patches: draftResourceStatusChange(
        offers,
        entity(unit),
        {
          fieldId: block.current.predicate.fieldId,
          values: stages.map((one) => `${NS}:state.${unit}_${one}`) as [
            string,
            ...string[],
          ],
        },
        [],
      ),
    };
  },
});

/** A step that opens a record, chosen by what the form shows. */
export const opening = (given: {
  readonly from: string;
  readonly action: string | RegExp;
  readonly opens: string;
  /** Each field of the new record by its label, and the label copied. */
  readonly copies: Readonly<Record<string, string>>;
  readonly lines?: {
    readonly table: RegExp;
    readonly copies: Readonly<Record<string, string>>;
    readonly only?: readonly [choice: string, answer: string];
  };
  readonly moves?: readonly string[];
}): Step => ({
  name: `${String(given.action)} opens ${given.opens}`,
  draft: (authored) => {
    const targets = openedRecordTargets(normalized(authored));
    const target = targets.find(
      (t) =>
        t.entityId === entity(given.from) &&
        t.opens.id === entity(given.opens) &&
        (typeof given.action === 'string'
          ? t.action === given.action
          : given.action.test(t.action)),
    );
    assert.ok(
      target,
      `${String(given.action)}: ${targets.map((t) => `${t.label} ${t.action} -> ${t.opens.label}`).join(' | ')}`,
    );
    const pairs = (
      fills: (typeof target)['header'],
      wanted: Readonly<Record<string, string>>,
    ) =>
      Object.entries(wanted).map(([to, from]) => {
        const fill = fills.find((one) => one.label === to);
        const source = fill?.from.find((one) => one.label === from);
        assert.ok(
          fill && source,
          `${to} from ${from}: ${JSON.stringify(fills)}`,
        );
        return { to: fill.id, from: source.id };
      });
    const table =
      given.lines &&
      target.lines.find((one) => given.lines!.table.test(one.fromLabel));
    assert.ok(
      !given.lines || table,
      `no such lines: ${target.lines.map((l) => l.fromLabel).join(' | ')}`,
    );
    const [choice, answer] = given.lines?.only ?? [];
    const only = table?.choices.find((c) => c.label === choice);
    return draftOpenedRecord(targets, target.operation, {
      record: target.opens.id,
      link: target.links[0]!.id,
      ...(target.bookedLinks[0]
        ? { bookedLink: target.bookedLinks[0].id }
        : {}),
      copies: pairs(target.header, given.copies),
      ...(table && {
        lines: {
          key: table.key,
          copies: pairs(table.fills, given.lines!.copies),
          ...(only && {
            only: {
              field: only.id,
              answers: only.options
                .filter((o) => o.label === answer)
                .map((o) => o.id),
            },
          }),
        },
      }),
      ...(given.moves && {
        moves: given.moves.map((label) => {
          const move = target.moves.find((m) => m.label === label);
          assert.ok(move, `${label}: ${JSON.stringify(target.moves)}`);
          return move.id;
        }),
      }),
    });
  },
});

/** A line is answered by its own moves, one press each, while its record is
 * in work; an answer can be changed until the record leaves that stage. */
const answers = (lines: string, given: readonly string[]) => ({
  kind: 'declareLifecycle',
  entity: entity(lines),
  initial: 'Open',
  states: [
    { label: 'Open' },
    ...given.map((label) => ({
      label,
      role: label === 'Fail' ? 'blocked' : 'success',
    })),
  ],
  transitions: ['Open', ...given].flatMap((from) =>
    given
      .filter((to) => to !== from)
      .map((to) => ({
        label: from === 'Open' ? to : `${to} after ${from.toLowerCase()}`,
        from,
        to,
      })),
  ),
});

const rule = (
  type: string,
  action: string,
  requires: Readonly<Record<string, unknown>>,
): Step => ({
  name: `${action} waits: ${String(requires.kind)}`,
  draft: () => ({ kind: 'guardMove', entity: entity(type), action, requires }),
});
/** Lines that must be answered, chosen by the labels the form shows. */
const answered = (
  type: string,
  action: string,
  given: {
    readonly table: string;
    readonly when?: string;
    readonly choice: string;
    readonly answers: readonly string[];
    readonly whenNone?: 'allow';
  },
): Step => ({
  name: `${action} waits for ${given.choice}`,
  draft: (authored) => {
    const target = guardMoveTargets(authored as never).find(
      (one) => one.entityId === entity(type),
    );
    const table = target?.lineAnswers?.find((t) => t.label === given.table);
    const answer = table?.choices.find((c) => c.label === given.choice);
    const flag = table?.flags.find((f) => f.label === given.when);
    assert.ok(table && answer && (!given.when || flag), JSON.stringify(target));
    return {
      kind: 'guardMove',
      entity: entity(type),
      action,
      requires: {
        kind: 'linesIn',
        lines: table.relationId,
        ...(flag && { when: flag.fieldId }),
        field: answer.fieldId,
        answers: given.answers,
        ...(given.whenNone && { whenNone: given.whenNone }),
      },
    };
  },
});

/** An outcome of a check that opens a job with what failed on it. */
const openedJob = (action: string, moves: readonly string[]): Step =>
  opening({
    from: check,
    action,
    opens: job,
    copies: {
      Name: 'Name',
      Customer: 'Customer',
      Currency: 'Currency',
      Location: 'Location',
      'Fleet unit': 'Fleet unit',
      'Rental order': 'Rental order',
    },
    lines: {
      table: /^Answers/u,
      copies: { Finding: 'Question' },
      only: ['Stage', 'Fail'],
    },
    moves,
  });

export const RETURNED_UNIT_STEPS: readonly Step[] = [
  {
    name: 'Kinds of units and their questions',
    draft: () =>
      set([
        recordType('Unit kinds', [
          { label: 'Name', type: 'text', required: true },
        ]),
        {
          kind: 'addLineTable',
          entity: entity(kind),
          label: 'Questions',
          fields: [
            { label: 'Question', type: 'text', required: true },
            { label: 'Must pass', type: 'yesNo' },
          ],
        },
        link(entity(unit), 'Kind', entity(kind), false),
        {
          kind: 'extendLifecycle',
          entity: entity(unit),
          states: [{ label: 'Usable with a note', role: 'attention' }],
          transitions: [
            {
              label: 'Release with a note',
              from: 'In repair',
              to: 'Usable with a note',
            },
            {
              label: 'Clear the note',
              from: 'Usable with a note',
              to: 'Available',
            },
            {
              label: 'Take noted unit in',
              from: 'Usable with a note',
              to: 'In repair',
            },
          ],
        },
      ]),
  },
  {
    name: 'Unit checks',
    draft: () =>
      set([
        recordType('Unit checks', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        // Optional: a release is refused when a required link carries a step
        // that moves the linked record (its witness needs a record without one).
        link(entity(check), 'Fleet unit', entity(unit), false),
        link(entity(check), 'Rental order', entity(rental)),
        link(entity(check), 'Customer', entity('party')),
        link(entity(check), 'Location', entity('location')),
        {
          kind: 'addLineTable',
          entity: entity(check),
          label: 'Answers',
          fields: [
            { label: 'Question', type: 'text', required: true },
            { label: 'Must pass', type: 'yesNo' },
          ],
        },
        answers(`${check}_lines`, ['Pass', 'Fail', 'Not applicable']),
        {
          kind: 'declareLifecycle',
          entity: entity(check),
          initial: 'New',
          states: [
            { label: 'New' },
            { label: 'Being checked', role: 'inProgress' },
            { label: 'Ready', role: 'success' },
            { label: 'Usable with a note', role: 'success' },
            { label: 'Not usable', role: 'blocked' },
          ],
          transitions: [
            { label: 'Start check', from: 'New', to: 'Being checked' },
            {
              label: 'Start check of a noted unit',
              from: 'New',
              to: 'Being checked',
            },
            { label: 'Ready', from: 'Being checked', to: 'Ready' },
            {
              label: 'Usable with a note',
              from: 'Being checked',
              to: 'Usable with a note',
            },
            { label: 'Not usable', from: 'Being checked', to: 'Not usable' },
          ],
        },
        alsoMoves(check, 'Start check', UNIT_MOVE.out),
        alsoMoves(check, 'Start check of a noted unit', UNIT_MOVE.outNoted),
        alsoMoves(check, 'Ready', UNIT_MOVE.back),
        alsoMoves(check, 'Usable with a note', UNIT_MOVE.note),
      ]),
  },
  ...['Ready', 'Usable with a note'].map((action) =>
    answered(check, action, {
      table: 'Answers',
      when: 'Must pass',
      choice: 'Stage',
      answers: ['Pass', 'Not applicable'],
    }),
  ),
  {
    name: 'What a job repairs, and its re-checks',
    draft: () =>
      set([
        link(entity(job), 'Unit check', entity(check), false),
        link(entity(job), 'Rental order', entity(rental), false),
        {
          kind: 'addLineTable',
          entity: entity(job),
          label: 'Findings',
          fields: [{ label: 'Finding', type: 'text', required: true }],
        },
        answers(`${job}_findings`, ['Pass', 'Fail']),
        {
          kind: 'extendLifecycle',
          entity: entity(job),
          states: [],
          // The parts a repair needs are found while the unit is in.
          editableIn: ['Unit in repair'],
          transitions: [
            {
              label: 'Open with the unit in',
              from: 'Draft',
              to: 'Unit in repair',
            },
            {
              label: 'Take noted unit in',
              from: 'Open',
              to: 'Unit in repair',
            },
            {
              label: 'Finish and clear the note',
              from: 'Open',
              to: 'Closed',
            },
          ],
        },
        alsoMoves(job, 'Open with the unit in', UNIT_MOVE.out),
        alsoMoves(job, 'Take noted unit in', UNIT_MOVE.outNoted),
        alsoMoves(job, 'Finish and clear the note', UNIT_MOVE.clear),
      ]),
  },
  rule(job, 'Return unit to service', { kind: 'partsTaken' }),
  rule(job, 'Return unit to service', { kind: 'clocksStopped' }),
  answered(job, 'Return unit to service', {
    table: 'Findings',
    choice: 'Stage',
    answers: ['Pass'],
    whenNone: 'allow',
  }),
  opening({
    from: rental,
    action: /^Return/u,
    opens: check,
    copies: {
      Name: 'Name',
      Customer: 'Customer',
      Currency: 'Currency',
      Location: 'Kept at of the Fleet units',
    },
    lines: {
      table: /^Questions of the Kind/u,
      copies: { Question: 'Question', 'Must pass': 'Must pass' },
    },
    moves: ['Start check', 'Start check of a noted unit'],
  }),
  openedJob('Not usable', ['Open with the unit in']),
  openedJob('Usable with a note', ['Open']),
];

let composed: ThreeInOne | undefined;
export const composeReturnedUnit = (): ThreeInOne =>
  (composed ??= composeSteps([...STEPS, ...RETURNED_UNIT_STEPS]));
/** The same company whose units are no stock, for tests without a purchase:
 * its hand-over and Return run the booking engine alone. */
export const composeUnstocked = (): ThreeInOne =>
  composeSteps(
    [...STEPS, ...RETURNED_UNIT_STEPS].filter(
      (step) => step.name !== 'Hand over and Return move the unit in stock',
    ),
  );
/**
 * The unstocked company of an owner who went on: a unit waits for its repair
 * in a second stage that cannot be booked, and a check can also be handed to
 * the workshop, whose job is opened by an ordinary first move.
 */
export const composeSecondStop = (): ThreeInOne =>
  composeSteps([
    ...[...STEPS, ...RETURNED_UNIT_STEPS].filter(
      (step) =>
        ![
          'Hand over and Return move the unit in stock',
          `Not usable opens ${job}`,
        ].includes(step.name),
    ),
    {
      name: 'A second stage that cannot be booked, and the workshop',
      draft: () =>
        set([
          {
            kind: 'extendLifecycle',
            entity: entity(unit),
            states: [{ label: 'Awaiting repair', role: 'blocked' }],
            transitions: [
              {
                label: 'Queue for repair',
                from: 'In repair',
                to: 'Awaiting repair',
              },
              {
                label: 'Begin repair',
                from: 'Awaiting repair',
                to: 'In repair',
              },
            ],
          },
          {
            kind: 'extendLifecycle',
            entity: entity(check),
            states: [{ label: 'With the workshop' }],
            transitions: [
              {
                label: 'Hand to the workshop',
                from: 'Being checked',
                to: 'With the workshop',
              },
            ],
          },
          {
            kind: 'extendLifecycle',
            entity: entity(job),
            states: [
              { label: 'Given up', role: 'blocked' },
              { label: 'Second look' },
            ],
            transitions: [
              {
                label: 'Open with a queued unit',
                from: 'Draft',
                to: 'Unit in repair',
              },
              // Finished without a word on the unit.
              { label: 'Give up', from: 'Open', to: 'Given up' },
              // Not finished, and still without the unit from then on.
              {
                label: 'Ask for a second look',
                from: 'Open',
                to: 'Second look',
              },
              { label: 'Go on', from: 'Second look', to: 'Open' },
            ],
          },
        ]),
    },
    stopsBookings('in_repair', 'awaiting_repair'),
    {
      name: 'The check passes the unit on, and the job keeps it',
      draft: () =>
        set([
          alsoMoves(
            check,
            'Not usable',
            `${NS}:operation.${unit}_action_queue_for_repair`,
          ),
          alsoMoves(
            job,
            'Open with a queued unit',
            `${NS}:operation.${unit}_action_begin_repair`,
            true,
          ),
        ]),
    },
    {
      name: 'A second look, whose record has no step on the unit at all',
      draft: () =>
        set([
          recordType('Second looks', [
            { label: 'Name', type: 'text', required: true },
          ]),
          link(entity(LOOK), 'Job', entity(job), false),
          link(entity(LOOK), 'Fleet unit', entity(unit), false),
          {
            kind: 'declareLifecycle',
            entity: entity(LOOK),
            initial: 'New',
            states: ['New', 'Looking', 'Seen'].map((label) => ({ label })),
            transitions: [
              { label: 'Look', from: 'New', to: 'Looking' },
              { label: 'Seen', from: 'Looking', to: 'Seen' },
            ],
          },
        ]),
    },
    opening({
      from: job,
      action: 'Ask for a second look',
      opens: LOOK,
      copies: { Name: 'Name', 'Fleet unit': 'Fleet unit' },
    }),
    openedJob('Not usable', ['Open with a queued unit']),
    opening({
      from: check,
      action: 'Hand to the workshop',
      opens: job,
      copies: {
        Name: 'Name',
        Customer: 'Customer',
        Currency: 'Currency',
        Location: 'Location',
        'Fleet unit': 'Fleet unit',
      },
      moves: ['Open'],
    }),
  ]);
/**
 * The unstocked company whose owner asks for approvals: extra work agreed on a
 * job is approved line by line, and a unit goes to repair only with one.
 * `opened`: jobs are also edited while their unit is in repair, which Customize
 * refuses beside an approved line; without it the owner took that away.
 */
export const EXTRA_WORK = `${job}_extra_work`;
export const composeApprovals = (opened: boolean): ThreeInOne =>
  composeSteps([
    ...[...STEPS, ...RETURNED_UNIT_STEPS]
      .filter(
        (step) => step.name !== 'Hand over and Return move the unit in stock',
      )
      .map((step) =>
        opened || step.name !== 'What a job repairs, and its re-checks'
          ? step
          : {
              ...step,
              draft: (authored: Parameters<Step['draft']>[0]) =>
                set(
                  (step.draft(authored) as ReturnType<typeof set>).patches.map(
                    (patch) => {
                      const { editableIn, ...rest } = patch as {
                        editableIn?: unknown;
                      };
                      return editableIn ? rest : patch;
                    },
                  ),
                ),
            },
      ),
    {
      name: 'Extra work, approved line by line',
      draft: () =>
        set([
          {
            kind: 'addLineTable',
            entity: entity(job),
            label: 'Extra work',
            fields: [
              { label: 'Work', type: 'text', required: true },
              {
                label: 'Agreed charge',
                type: 'exactDecimal',
                precision: 12,
                scale: 2,
              },
            ],
          },
          {
            kind: 'declareLifecycle',
            entity: entity(EXTRA_WORK),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Agreed', role: 'success' }],
            transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
          },
          {
            kind: 'requireApproval',
            entity: entity(EXTRA_WORK),
            action: 'Agree',
          },
        ]),
    },
    {
      name: 'A unit goes to repair only with an approval',
      draft: () => ({
        kind: 'requireApproval',
        entity: entity(unit),
        action: 'Send to repair',
      }),
    },
  ]);
export const returnedUnitInitial = () => initialOf(composeReturnedUnit());
