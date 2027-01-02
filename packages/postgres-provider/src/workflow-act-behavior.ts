/**
 * PICK-2, first half: what a workflow asks a person for, the yes to it, and a wait
 * for a day, as choices (`act-behavior.ts`) that give what happens today. It is
 * reached from tests alone: no engine, page or company meets it yet.
 *
 * Who says yes, and that it is taken only where programs are open, is stated
 * already (`config-blocks-flow.ts`) and taken from there. What is said here is what
 * the worker and the page do beside that: which of two ways a run goes on, and how
 * what it asks stands. It ends at the same functions of the database, whose guards
 * stay whole: a plan is made there, and only the act's own receipt says “done”.
 */
import {
  completeAct,
  heldBehaviors,
  BehaviorRefusal,
  type ActContract,
  type BehaviorValues,
  type ChosenBehaviors,
} from '../../canonical-model/src/act-behavior.js';
import { ANSWERS_OPEN } from '../../canonical-model/src/config-blocks-flow.js';
import { together } from '../../canonical-model/src/config-check.js';
import { CALENDAR } from '../../canonical-model/src/config-contract.js';
import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import {
  flowFirstMet,
  flowTwin,
  type FlowBranch,
  type FlowCall,
  type FlowMet,
  type FlowPast,
  type FlowStanding,
  type FlowTicket,
} from '../../canonical-model/src/workflow-flow.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { NO_CALENDAR } from './workflow-execution.js';

/** What a run stops with when its code calls something in no possible way. */
const NO_CALL = 'permanent-guest-failure';
/** What the worker writes down when nobody could answer what it asks. */
const NOT_POSSIBLE = 'proposal-not-possible';
/** What the record writer says of a box that is left empty. */
const EMPTY = 'MODULE_REQUIRED_FIELD_MISSING';
const named = { from: [], mayFail: false } as const;
const must = (value: string) => ({ value, must: true });

// ------------------------------------------------------- a workflow asks for it

/** The code of a workflow puts an act before a person. */
export const ASKS: ActContract = {
  act: 'workflow.propose',
  label: 'A workflow asks a person for an act',
  values: {
    record: 'the record the act is for, as it stands in the company of the run',
    says: 'the words beside it',
    ticket: 'the ticket by which the workflow knows it again',
  },
  programs: ['opens', 'givesTheSame'],
  always: [
    {
      id: 'asks',
      label: 'asking for an act',
      shows: [must('says')],
      needs: [{ value: 'says', refusal: NO_CALL }],
    },
  ],
  choices: [
    {
      id: 'asked',
      label:
        'Whether this run asks for the very same already, and nobody answered it',
      width: 'press',
      answers: [
        {
          id: 'no',
          label: 'no: it is put before a person',
          shows: [must('record')],
          needs: [{ value: 'record', refusal: NOT_POSSIBLE }],
          fills: [{ value: 'ticket', with: 'theNextTicket', ...named }],
          runs: ['opens'],
        },
        {
          id: 'yes',
          // The record is not looked at again: it may be gone by now.
          label: 'yes: a person is asked once',
          fills: [{ value: 'ticket', with: 'theOneThatIsOpen', ...named }],
          runs: ['givesTheSame'],
        },
      ],
    },
  ],
};

// ------------------------------------------------------------- a wait for a day

/** The code of a workflow waits for a day, alone or for something else too. */
export const WAITS_FOR_A_DAY: ActContract = {
  act: 'workflow.waitForADay',
  label: 'A workflow waits for a day',
  values: {
    day: 'the day it waits for',
    today: 'the day that the company has now',
    came: 'what came first of all it waits for',
  },
  programs: ['goesOn', 'waitsOn'],
  always: [
    {
      id: 'waits',
      label: 'waiting for a day',
      shows: [must('day')],
      needs: [{ value: 'day', refusal: NO_CALL }],
    },
  ],
  choices: [
    {
      id: CALENDAR.id,
      label: 'Whether the company has a business calendar',
      width: 'company',
      answers: [
        {
          id: 'yes',
          label: 'yes',
          fills: [{ value: 'today', with: 'theBusinessDay', ...named }],
        },
        { id: 'no', label: 'no: nobody can say which day it is' },
      ],
    },
    {
      id: 'beside',
      label: 'Whether it waits for something else too',
      width: 'press',
      answers: [
        {
          id: 'no',
          label: 'no: for days alone',
          needs: [{ value: 'today', refusal: NO_CALENDAR }],
        },
        { id: 'yes', label: 'yes: that can still come without a calendar' },
      ],
    },
    {
      id: 'came',
      label: 'Whether any of it has come',
      width: 'press',
      after: 'day',
      answers: [
        { id: 'no', label: 'no', runs: ['waitsOn'] },
        {
          id: 'yes',
          label: 'yes',
          fills: [{ value: 'came', with: 'whatCameFirst', ...named }],
          runs: ['goesOn'],
        },
      ],
    },
  ],
};

// ------------------------------------------------------------------- the yes to it

/** The yes to one act of one workflow. Null where the act is not described here:
 * one of an engine, one that makes a record or moves others too, or one that the
 * design has not. */
export function yesTo(
  design: unknown,
  workflowId: string,
  act: string,
): ActContract | null {
  const live = (section: string) => rows(design, section).filter(active);
  const op = live('operations').find(({ operationId }) => operationId === act);
  const effect = op?.effect as Json | undefined;
  const stated = together(design).acts.get(`workflow ${workflowId} ${act}`);
  if (effect?.kind !== 'transitionStateEffect' || !stated) return null;
  const move = live('stateMachines')
    .flatMap((machine) => rows(machine, 'transitions'))
    .find(({ transitionId }) => transitionId === target(effect.transition));
  // What moves other records too is read over in a review of its own.
  if (rows(move, 'linkedSteps').length > 0) return null;
  const asked = rows(move, 'argumentFields').map(({ targetId }) => {
    const field = live('fields').find(({ fieldId }) => fieldId === targetId);
    return {
      id: String(targetId),
      label: `“${String(field?.label)}”`,
      must: mustBeGiven(field),
    };
  });
  const not = (id: string, label: string, refusal: string) => ({
    ...{ id, label },
    refuses: [{ value: 'proposal', refusal }],
  });
  return {
    act: 'workflow.yes',
    label: stated.label,
    values: {
      proposal: 'what the workflow asks for',
      read: 'what was read beside “Say yes”',
      [ANSWERS_OPEN.id]: ANSWERS_OPEN.label,
      ...Object.fromEntries(asked.map(({ id, label }) => [id, label])),
    },
    rights: stated.by.kind === 'person' ? stated.by.rights : [],
    always: [],
    choices: [
      {
        id: 'programs',
        label: 'Whether the workflows of a company are open here',
        width: 'company',
        answers: [
          {
            id: 'open',
            label: 'yes',
            fills: [
              { value: ANSWERS_OPEN.id, with: 'thatTheyAreOpen', ...named },
            ],
          },
          {
            id: 'closed',
            label: 'no: people sign in here',
            needs: stated.needs.flatMap(({ want, refusal }) =>
              want.kind === 'filled' &&
              want.value === ANSWERS_OPEN.id &&
              refusal
                ? [{ value: want.value, refusal }]
                : [],
            ),
          },
        ],
      },
      {
        id: 'stands',
        label: 'How what it asks for stands',
        width: 'press',
        answers: [
          {
            id: 'open',
            label: 'nobody answered yet',
            shows: [
              must('proposal'),
              ...asked.map((one) =>
                one.must
                  ? must(one.id)
                  : {
                      value: one.id,
                      must: false,
                      empty: 'it is left as it is',
                      usedBy: 'open',
                    },
              ),
              must('read'),
            ],
            needs: [
              { value: 'proposal', refusal: 'answered' },
              ...asked
                .filter((one) => one.must)
                .map(({ id }) => ({ value: id, refusal: EMPTY })),
              // Read again: the yes is to what is there now.
              { value: 'read', refusal: 'changed' },
            ],
          },
          not(
            'answered',
            'somebody answered it, or the run is over',
            'answered',
          ),
          not(
            'withheld',
            'the workflow read something that this person may not read',
            'withheld',
          ),
          not(
            'gone',
            'a record that it rests on is not there any more',
            'gone',
          ),
        ],
      },
    ],
  };
}

// ------------------------------------------------------- how a run goes on with it

/** What the worker holds of a run while it does one call, in its transaction. */
export interface RunDoors {
  /** Whether the record of the act is there, in the company of the run. */
  readonly stands: () => Promise<boolean>;
  /** The database makes the plan and puts it before a person. False: it was not. */
  readonly open: () => Promise<boolean>;
  readonly note: (reason: string) => Promise<void>;
  readonly answer: (value: unknown) => Promise<void>;
  readonly begin: () => Promise<void>;
  /** When the wait began, and the day of the company; null: it has no calendar. */
  readonly clock: () => Promise<{
    readonly now: Date;
    readonly began: Date;
    readonly today: string | null;
  }>;
  readonly tickets: () => Promise<ReadonlyMap<number, FlowTicket>>;
  /** Whether the record that this branch names was saved since. */
  readonly changed: (branch: FlowBranch) => boolean;
  readonly goOn: () => Promise<void>;
  readonly waitOn: () => Promise<void>;
  readonly stop: (reason: string) => Promise<void>;
}

/** The one question that nobody is asked when a workflow asks for an act. */
export const chosenForAsking = (
  call: Extract<FlowCall, { kind: 'propose' }>,
  past: FlowPast,
): { readonly chosen: ChosenBehaviors; readonly same: number | null } => {
  const same = flowTwin(call, past);
  return { chosen: { asked: same === null ? 'no' : 'yes' }, same };
};

/** What a workflow asks for. Where nobody could ever answer it that is written
 * down, and its code is told no more than of anything nobody answers. */
export async function pressAsks(
  doors: RunDoors,
  call: Extract<FlowCall, { kind: 'propose' }>,
  cursor: number,
  past: FlowPast,
): Promise<void> {
  const { chosen, same } = chosenForAsking(call, past);
  const given = {
    says: call.says,
    record:
      same === null && (await doors.stands())
        ? String(call.input.recordId)
        : undefined,
  };
  let ticket = cursor;
  try {
    const values = await completeAct(ASKS, chosen, given, {
      theNextTicket: () => cursor,
      theOneThatIsOpen: () => same,
    });
    ticket = values.ticket as number;
    if (
      heldBehaviors(ASKS, chosen).runs.includes('opens') &&
      !(await doors.open())
    )
      await doors.note(NOT_POSSIBLE);
  } catch (error) {
    if (!(error instanceof BehaviorRefusal)) throw error;
    await doors.note(error.code);
  }
  await doors.answer(ticket);
}

/** How all it waits for stands now, and which of these choices that makes. */
export async function chosenForWaiting(
  doors: Pick<RunDoors, 'clock' | 'tickets' | 'changed'>,
  branches: readonly FlowBranch[],
): Promise<{
  readonly chosen: ChosenBehaviors;
  readonly today: string | null;
  readonly first: FlowMet | null;
}> {
  const { now, began, today } = await doors.clock();
  const tickets = await doors.tickets();
  const first = flowFirstMet(
    branches.map((one): FlowStanding => {
      if ('ticket' in one)
        return {
          ticket: tickets.get(one.ticket) ?? {
            ...{ ticket: one.ticket, answer: 'lapsed', recordId: null },
          },
        };
      if ('milliseconds' in one)
        return { met: now.getTime() >= began.getTime() + one.milliseconds };
      if ('day' in one) return { met: today !== null && today >= one.day };
      return { met: doors.changed(one) };
    }),
  );
  return {
    chosen: {
      [CALENDAR.id]: today === null ? 'no' : 'yes',
      beside: branches.every((one) => 'day' in one) ? 'no' : 'yes',
      came: first ? 'yes' : 'no',
    },
    today,
    first,
  };
}

/** A wait, looked at once: it goes on, waits on, or stops where nobody can say
 * which day it is. */
export async function pressWaits(
  doors: RunDoors,
  branches: readonly FlowBranch[],
  begun: boolean,
): Promise<void> {
  if (!begun) await doors.begin();
  const { chosen, today, first } = await chosenForWaiting(doors, branches);
  const [day] = branches
    .flatMap((one) => ('day' in one ? [one.day] : []))
    .toSorted();
  try {
    const values = await completeAct(
      WAITS_FOR_A_DAY,
      chosen,
      { day },
      { theBusinessDay: () => today, whatCameFirst: () => first },
    );
    if (heldBehaviors(WAITS_FOR_A_DAY, chosen).runs.includes('goesOn')) {
      await doors.answer(values.came);
      await doors.goOn();
    } else await doors.waitOn();
  } catch (error) {
    if (!(error instanceof BehaviorRefusal)) throw error;
    await doors.stop(error.code);
  }
}

// -------------------------------------------------------- how a person answers it

export type Given = Readonly<Record<string, ImmutableJsonValue>>;
/** What is read of one thing that is asked for, as `WorkflowAnswers` gives it. */
export interface YesDoors<Done> {
  /** Whether programs are open here. */
  readonly open: () => Promise<boolean>;
  /** Null: this person is told of no such thing. */
  readonly read: (
    proposalId: string,
    given: Given,
  ) => Promise<{ readonly status: string; readonly digest?: string } | null>;
  /** The yes of today. */
  readonly yes: (
    proposalId: string,
    digest: string,
    given: Given,
  ) => Promise<Done>;
}
const NO_YES = ['answered', 'withheld', 'gone'];

export async function chosenForYes(
  doors: Pick<YesDoors<unknown>, 'open' | 'read'>,
  proposalId: string,
  digest: string,
  given: Given,
): Promise<{
  readonly chosen: ChosenBehaviors;
  /** What was read, if it is still so. */
  readonly read: string | undefined;
} | null> {
  const seen = await doors.read(proposalId, given);
  if (!seen) return null;
  return {
    chosen: {
      programs: (await doors.open()) ? 'open' : 'closed',
      stands: NO_YES.includes(seen.status) ? seen.status : 'open',
    },
    // An act that refuses shows nothing to agree to: it says so itself.
    read:
      seen.digest === undefined || seen.digest === digest ? digest : undefined,
  };
}

/** The yes: what holds, what is missing, and then the yes of today. */
export async function pressYes<Done>(
  doors: YesDoors<Done>,
  contract: ActContract,
  press: {
    readonly proposalId: string;
    readonly digest: string;
    readonly given: Given;
  },
): Promise<Done | null> {
  const { proposalId, digest, given } = press;
  const found = await chosenForYes(doors, proposalId, digest, given);
  if (!found) return null;
  await completeAct(
    contract,
    found.chosen,
    { ...(given as BehaviorValues), proposal: proposalId, read: found.read },
    { thatTheyAreOpen: () => 'yes' },
  );
  return doors.yes(proposalId, digest, given);
}
