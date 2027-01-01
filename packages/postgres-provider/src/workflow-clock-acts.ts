/**
 * START-1, the server half of the list of clocks (`clock-source.ts`): its rows in
 * words, and the four acts on one of them (`STEP_CATALOG`: Set the clock, Start
 * now, Pause, go on or end, Give it to somebody). The general list, form and
 * review draw them. Who may is the database's answer, asked for every row, every
 * look and every press.
 */
import { NOBODY } from '../../canonical-model/src/run-ends.js';
import {
  CLOCK_COLUMN,
  CLOCK_PROVIDER,
  CLOCK_ROLE,
  CLOCK_STATE,
  CLOCK_WENT,
  CLOCK_YOURS,
} from '../../canonical-model/src/clock-source.js';
import {
  CLOCK_OVERLAPS,
  type ClockOverlap,
} from '../../canonical-model/src/clock-start.js';
import {
  CalendarRecurrenceRuleSchema,
  describeCalendarRecurrence,
  parseCalendarRecurrence,
  type CalendarRecurrenceRule,
} from '../../canonical-model/src/calendar-recurrence.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EngineRow,
} from './engine-source-reads.js';
import type {
  StepAnswers,
  StepChoice,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import type {
  ClockAnswer,
  ClockStanding,
  FileLost,
  WorkflowClocks,
} from './workflow-clocks.js';
import type { Pool } from 'pg';
import { PROGRAMS_CLOSED_LIST, programsHereOf } from './programs-here.js';
import {
  roleWords,
  workflowRoleEngine,
  type WorkflowRoleStanding,
} from './workflow-roles.js';

const byPool = new WeakMap<Pool, WorkflowClocks>();
/** The reading half of a source is registered once for a process, which may hold
 * several servers: each finds its own by its pool. */
export const serveWorkflowClocks = (pool: Pool, clocks: WorkflowClocks) => {
  byPool.set(pool, clocks);
  return clocks;
};

const WEEK = [1, 2, 3, 4, 5, 6, 7] as const;
const WORKED = [1, 2, 3, 4, 5] as const;
const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
type Pattern = CalendarRecurrenceRule['pattern'];
const weekly = (weekdays: readonly number[]): Pattern => ({
  kind: 'weekly',
  weekdays: [...weekdays],
  everyWeeks: 1,
});
const monthly = (
  day: Extract<Pattern, { kind: 'monthly' }>['day'],
): Pattern => ({ kind: 'monthly', day, everyMonths: 1 });
/** What a person can choose, each with the rule it is. */
const DAYS: ReadonlyMap<string, { label: string; pattern: Pattern }> = new Map([
  ['every', { label: 'Every day', pattern: weekly(WEEK) }],
  ['worked', { label: 'Monday to Friday', pattern: weekly(WORKED) }],
  ...DAY_NAMES.map(
    (name, at) =>
      [
        `week${String(at + 1)}`,
        { label: `Every ${name}`, pattern: weekly([at + 1]) },
      ] as const,
  ),
  ['last', { label: 'The last day of the month', pattern: monthly('last') }],
  [
    'lastWorked',
    {
      label:
        'The last working day of the month (Monday to Friday; closed days are not known here)',
      pattern: monthly({ lastOf: [...WORKED] }),
    },
  ],
  ...Array.from(
    { length: 28 },
    (_, at) =>
      [
        `month${String(at + 1)}`,
        {
          label: `Day ${String(at + 1)} of the month`,
          pattern: monthly(at + 1),
        },
      ] as const,
  ),
]);
const daysOf = (rule: unknown): string | null => {
  const wanted = JSON.stringify(parseCalendarRecurrence(rule)?.pattern);
  for (const [id, { pattern }] of DAYS)
    if (JSON.stringify(pattern) === wanted) return id;
  return null;
};
const LATE = { start: 'Start it late, once', leave: 'Leave it out' } as const;
const OVERLAP: Readonly<Record<ClockOverlap, string>> = {
  skip: 'Leave this one out',
  wait: 'Wait until it has ended',
  beside: 'Start beside it',
};
const choices = (of: Readonly<Record<string, string>>): StepChoice[] =>
  Object.entries(of).map(([id, label]) => ({ id, label }));

/** Why a time did not start all it should, in words. */
const WHY: Readonly<Record<string, string>> = {
  stillRuns: 'the last one still ran, so it was left out',
  stale: 'the server was down, and it came too late',
  superseded: 'the server was down, and only the last time was made up for',
  holder:
    'whose clock it is may have none any more: they left the company, or no longer look after it',
  noRight:
    'whose clock it is may not see all of the list it looks for records in',
  viewGone: 'the view it looks for records in is gone',
  workflowGone: 'the live version has no such workflow, or it rests',
  paused: 'the clock was paused',
  suspended: 'the clock stood still',
  ended: 'the clock was ended',
  'attempts.exhausted': 'it was tried three times and did not get through',
};
const missed = ({ last, clock, mail }: ClockStanding): boolean =>
  clock?.state === 'suspended' ||
  (mail?.failed ?? 0) > 0 ||
  (last !== null &&
    (last.dropped > 0 ||
      last.state === 'failed' ||
      last.state === 'withheld' ||
      (last.state === 'skipped' &&
        !['paused', 'ended'].includes(last.why ?? ''))));
const THING = { mail: 'email', file: 'file' } as const;
/** MAIL-2: of a start at a mailbox, or by a file: what they did in the last seven days. */
const mailWords = ({
  of,
  started,
  waiting,
  failed,
}: NonNullable<ClockStanding['mail']>) =>
  [
    `${started === 0 ? `No ${THING[of]}` : started === 1 ? `One ${THING[of]}` : `${String(started)} ${THING[of]}s`} started it in the last seven days`,
    ...(waiting ? [`${String(waiting)} still wait for their turn`] : []),
    ...(failed
      ? [
          `${String(failed)} did not start it, because whose start it is may not any more, or something went wrong`,
        ]
      : []),
  ].join(', ') + '.';
const LOST: Readonly<Record<FileLost, string>> = {
  paused: 'handed in while it was paused',
  ended: 'because the start they waited for ended or was replaced',
  gone: 'taken off before their turn',
  otherVersion: 'because the workflow now asks for another field',
};
/** Of files that started nothing, with each reason; also once no start is left. */
const lostWords = ({ filesLost }: ClockStanding): string | null => {
  const each = (Object.keys(LOST) as FileLost[]).flatMap((why) =>
    filesLost[why] ? [`of ${String(filesLost[why])}, ${LOST[why]}`] : [],
  );
  return each.length
    ? `In the last seven days nothing was made ${each.join('; ')}.`
    : null;
};
const lastWords = (standing: ClockStanding): string | null => {
  const { last, mail } = standing;
  if (mail || !last)
    return (
      [mail && mailWords(mail), lostWords(standing)]
        .filter(Boolean)
        .join(' ') || null
    );
  if (last.state === 'claimed' || last.state === 'due')
    return `${last.day}: it is starting.`;
  if (last.state !== 'done')
    return `${last.day}: it did not start, because ${WHY[last.why ?? ''] ?? 'something went wrong'}.`;
  const some = [
    last.started || (!last.waiting && !last.dropped)
      ? last.started === 0
        ? 'nothing was there to start it for'
        : `${String(last.started)} started`
      : null,
    last.waiting ? `${String(last.waiting)} still wait for their turn` : null,
    last.dropped
      ? `${String(last.dropped)} will not start: a new version came, or too many waited`
      : null,
  ].filter((one) => one !== null);
  return `${last.day}: ${some.join(', ')}${last.late ? ', late' : ''}.`;
};
/** A run that waits is no run that failed: whoever looks after it reads here
 * that somebody has to answer. */
const asksWords = ({ asking }: ClockStanding): string =>
  asking === 0
    ? ''
    : asking === 1
      ? ' One of its runs waits for a yes, which whose clock it is cannot give.'
      : ` ${String(asking)} of its runs wait for a yes, which whose clock it is cannot give.`;
const nobodyWords = ({ onlyThey }: ClockStanding): readonly string[] =>
  onlyThey
    ? [
        'It asks for a yes, and nobody here but you could give it. You cannot say yes to what your own clock asks, so its run would wait until somebody else may.',
      ]
    : [];
const STOPPED: Readonly<Record<string, string>> = {
  holder: `It stopped, because ${WHY.holder!}. Set it again, and it is yours.`,
  calendar: 'It stopped, because the company has no time zone.',
};
const whenWords = ({
  clock,
  byClock,
  byMail,
  byFile,
  mail,
}: ClockStanding): string =>
  mail?.of === 'file' || (byFile && !clock)
    ? !mail
      ? 'Nobody has let it begin, so no file starts it.'
      : clock!.state === 'suspended'
        ? 'It stopped, because whose start it is may have none any more: they left the company, or no longer look after it. Let it begin again, and it is yours.'
        : `When a file is handed in${clock!.state === 'paused' ? ' (paused)' : ''}.`
    : mail || (byMail && !clock)
      ? !mail
        ? 'No mailbox is chosen, so no email starts it.'
        : clock!.state === 'suspended'
          ? 'It stopped, because whose start it is may have none any more: they left the company, or no longer look after it. Choose the mailbox again, and it is yours.'
          : `When an email comes to ${mail.address ?? 'a mailbox that you do not read'}${clock!.state === 'paused' ? ' (paused)' : ''}.`
      : !byClock && !clock
        ? 'It starts by something else.'
        : !clock
          ? 'No clock is set.'
          : clock.state === 'suspended'
            ? (STOPPED[clock.why ?? ''] ??
              'It stopped, because its next time could not be worked out.')
            : `${describeCalendarRecurrence(clock.rule) ?? 'Its rule cannot be read'}${clock.state === 'paused' ? ' (paused)' : ''}.`;

/** The next time is worked out once, ahead: after a change of the company's zone
 * it still comes by the old one, and on a day the clocks change it may move. */
const movedWords = (
  { clock }: ClockStanding,
  today: Awaited<ReturnType<WorkflowClocks['today']>>,
): string => {
  const at = parseCalendarRecurrence(clock?.rule)?.at;
  const comes = clock?.nextAt && today?.timeAt(clock.nextAt);
  return !today || !comes || !at || at === 'businessDayStart' || comes === at
    ? ''
    : ` The next one comes at ${comes} (${today.zone}): the time zone changed since, or the clocks change that day. Set it again if that is not what you want.`;
};

/** ROLE-OUTLIVES-1: a role whose workflow has no row of its own any more. */
const leftRoles = (
  roles: ReadonlyMap<string, WorkflowRoleStanding>,
  standing: readonly ClockStanding[],
) =>
  [...roles.values()]
    .filter((one) =>
      standing.every(({ workflowId }) => workflowId !== one.workflowId),
    )
    .map((one) => ({
      rowId: one.workflowId,
      version: 'without a clock',
      values: {
        [CLOCK_COLUMN.workflow]: one.workflowId,
        [CLOCK_COLUMN.when]: 'Nothing starts it.',
        [CLOCK_COLUMN.next]: null,
        [CLOCK_COLUMN.last]: null,
        [CLOCK_COLUMN.went]: CLOCK_WENT.well,
        [CLOCK_COLUMN.lastAt]: null,
        [CLOCK_COLUMN.state]: CLOCK_STATE.none,
        [CLOCK_COLUMN.clockOf]: null,
        [CLOCK_COLUMN.owner]: NOBODY,
        // Nobody's, so everybody's who is told of it here.
        [CLOCK_COLUMN.yours]: CLOCK_YOURS.yours,
        [CLOCK_COLUMN.role]: roleWords(one),
        [CLOCK_COLUMN.hasRole]: CLOCK_ROLE[one.stands],
      } satisfies EngineRow,
    }));

registerEngineSourceReader({
  provider: CLOCK_PROVIDER,
  async prepare({ pool, view, company, only }) {
    const clocks = byPool.get(pool);
    if (!clocks) throw new Error('The clocks are not set up on this server');
    if (!(await programsHereOf(pool)(view)).open) return PROGRAMS_CLOSED_LIST;
    const standing = await clocks.standing(view, company);
    const roles = await clocks.roles.standing(view, company);
    const today = standing.some(({ clock, mail }) => clock && !mail)
      ? await clocks.today(view, company)
      : null;
    const rows = standing
      .map((one) => ({
        rowId: one.workflowId,
        version: one.clock
          ? `${one.clock.clockId} ${one.clock.state}`
          : 'without a clock',
        values: {
          [CLOCK_COLUMN.workflow]: one.workflowId,
          [CLOCK_COLUMN.when]: `${whenWords(one)}${movedWords(one, today)}`,
          [CLOCK_COLUMN.next]: one.clock?.nextAt ?? null,
          [CLOCK_COLUMN.last]:
            `${lastWords(one) ?? ''}${asksWords(one)}`.trim() || null,
          [CLOCK_COLUMN.went]: missed(one)
            ? CLOCK_WENT.missed
            : CLOCK_WENT.well,
          [CLOCK_COLUMN.lastAt]: one.last?.at ?? one.mail?.lastAt ?? null,
          [CLOCK_COLUMN.state]: one.clock
            ? {
                active: CLOCK_STATE.runs,
                paused: CLOCK_STATE.paused,
                suspended: CLOCK_STATE.stopped,
              }[one.clock.state]
            : one.byClock || one.byMail || one.byFile
              ? CLOCK_STATE.none
              : CLOCK_STATE.other,
          [CLOCK_COLUMN.clockOf]: one.clock?.ownerName ?? null,
          [CLOCK_COLUMN.owner]: one.ownerName ?? NOBODY,
          [CLOCK_COLUMN.yours]:
            // One that is nobody's is everybody's who is told of it here.
            [one.ownerId ?? view.principalId, one.clock?.ownerId].includes(
              view.principalId,
            )
              ? CLOCK_YOURS.yours
              : CLOCK_YOURS.others,
          [CLOCK_COLUMN.role]: roleWords(roles.get(one.workflowId)),
          [CLOCK_COLUMN.hasRole]:
            CLOCK_ROLE[roles.get(one.workflowId)?.stands ?? 'none'],
        } satisfies EngineRow,
      }))
      .concat(leftRoles(roles, standing))
      .filter(({ rowId }) => !only?.rowIds || only.rowIds.includes(rowId));
    return { kind: 'rows', rows };
  },
});

const refused = (reason: string): StepRefused => ({ kind: 'refused', reason });
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;

export function workflowClockEngines(
  clocks: WorkflowClocks,
): readonly StepEngine[] {
  const rowOf = async (view: RequestRuntimeView, thing: StepThing) =>
    thing.rowId && thing.company
      ? ((await clocks.standing(view, thing.company)).find(
          ({ workflowId }) => workflowId === thing.rowId,
        ) ?? null)
      : null;
  const facts = (row: ClockStanding): StepPart => ({
    kind: 'facts',
    rows: [
      { label: 'Workflow', value: row.workflowId },
      { label: 'When', value: whenWords(row) },
      ...(row.clock
        ? [{ label: 'Whose clock', value: row.clock.ownerName ?? 'a person' }]
        : []),
      ...(row.last || row.mail
        ? [
            {
              label: 'The last time',
              value: `${lastWords(row)!}${asksWords(row)}`,
            },
          ]
        : []),
    ],
  });
  const answered = (
    answer: ClockAnswer,
    says: readonly string[],
  ): StepDone | StepRefused =>
    answer === 'done' ? { kind: 'done', says } : refused(answer);
  /** One of the acts on a clock: the same people, the same row. */
  const onClock = (
    kind: string,
    may: (row: ClockStanding) => boolean,
    more: Required<Pick<StepEngine, 'did'>> & {
      readonly read: (
        view: RequestRuntimeView,
        row: ClockStanding,
        company: string,
        given: StepAnswers,
        filled: boolean,
      ) => ReturnType<StepEngine['read']>;
    },
  ): StepEngine => ({
    kind,
    // Without a row yet: whoever is told of one is asked there.
    may: async (view, thing) => {
      if (thing.rowId === null) return true;
      const row = await rowOf(view, thing);
      return row !== null && may(row);
    },
    did: more.did,
    async read(view, thing, given, { filled }) {
      const row = await rowOf(view, thing);
      if (!row) return refused('notFound');
      if (!may(row)) return refused('notAllowed');
      return more.read(view, row, thing.company!, given, filled);
    },
  });
  const under =
    (says: string): NonNullable<StepEngine['did']> =>
    async (view, thing, key) =>
      thing.company && (await clocks.did(view, thing.company, key))
        ? { kind: 'done', says: [says] }
        : null;
  const SET = 'The clock is set, and it is yours.';
  const BEGUN = 'It begins from now on, and the start is yours.';
  const STARTED =
    'It starts within a minute. What it does stands in “What your workflows did”.';

  return [
    workflowRoleEngine(clocks.roles),
    onClock('setClock', (row) => row.maySet, {
      did: under(SET),
      async read(view, row, company, given, filled) {
        if (!row.byClock) return refused('noClock');
        const today = await clocks.today(view, company);
        if (!today) return refused('noCalendar');
        const { clock } = row;
        const now = parseCalendarRecurrence(clock?.rule);
        const ask = (problem: string | null) => ({
          kind: 'ask' as const,
          parts: [facts(row)],
          starts: {
            days: daysOf(clock?.rule) ?? 'worked',
            at: now && now.at !== 'businessDayStart' ? now.at : '07:00',
            late: clock?.leavesOut ? 'leave' : 'start',
            overlap: clock?.overlap ?? 'skip',
          },
          choices: {
            days: [...DAYS].map(([id, { label }]) => ({ id, label })),
            late: choices(LATE),
            overlap: choices(OVERLAP),
          },
          hints: [`Times are those of ${today.zone}.`],
          problem,
        });
        if (!filled) return ask(null);
        const days = DAYS.get(given.days ?? '');
        const overlap = CLOCK_OVERLAPS.find((one) => one === given.overlap);
        if (!TIME.test(given.at ?? ''))
          return ask('Give the time as hours and minutes, such as 07:00.');
        if (
          !days ||
          !overlap ||
          !(given.late === 'start' || given.late === 'leave')
        )
          return ask('Choose the days, and what happens when it cannot start.');
        const rule = CalendarRecurrenceRuleSchema.parse({
          pattern: days.pattern,
          at: given.at,
          start: given.from && given.from > today.day ? given.from : today.day,
        });
        const leavesOut = given.late === 'leave';
        const others = clock && clock.ownerId !== view.principalId;
        return {
          kind: 'review',
          parts: [
            facts(row),
            {
              kind: 'changes',
              rows: [
                {
                  label: 'When',
                  now: whenWords(row),
                  becomes: `${describeCalendarRecurrence(rule)!}.`,
                },
              ],
            },
            {
              kind: 'follows',
              sentences: [
                `${today.next(rule)} (${today.zone}).`,
                'It is your clock from now on: what it starts has your rights of that day, within what was approved for the workflow. If you lose one it needs, it stops and says so.',
                ...nobodyWords(row),
                ...(others
                  ? [`The clock of ${clock.ownerName ?? 'somebody else'} ends.`]
                  : clock
                    ? ['The clock there is now ends.']
                    : []),
                leavesOut
                  ? 'If the server was down, a time that is more than an hour ago is left out, and that is said.'
                  : 'If the server was down, the last time is made up for once, marked late.',
                `If the last one still runs: ${OVERLAP[overlap].toLowerCase()}.`,
              ],
            },
          ],
          agreed: {
            workflow: row.workflowId,
            instead: clock?.clockId ?? null,
            state: clock?.state ?? null,
            rule,
            overlap,
            leavesOut,
            zone: today.zone,
          },
          locks: null,
          run: async ({ requestKey }) =>
            answered(
              await clocks.set(view, company, {
                key: requestKey,
                workflowId: row.workflowId,
                rule,
                overlap,
                leavesOut,
                instead: clock?.clockId ?? null,
              }),
              [SET],
            ),
        };
      },
    }),
    onClock('startNow', (row) => row.maySet, {
      did: under(STARTED),
      async read(view, row, company) {
        if (!row.byClock) return refused('noClock');
        if (!(await clocks.today(view, company))) return refused('noCalendar');
        return {
          kind: 'review',
          parts: [
            facts(row),
            {
              kind: 'follows',
              sentences: [
                'It starts once, now, with your rights within what was approved for the workflow.',
                ...nobodyWords(row),
                ...(row.eachType
                  ? ['It starts one run for each record its view finds.']
                  : []),
              ],
            },
          ],
          agreed: { workflow: row.workflowId, eachType: row.eachType },
          locks: null,
          run: async ({ requestKey }) =>
            answered(
              await clocks.startNow(view, company, {
                key: requestKey,
                workflowId: row.workflowId,
              }),
              [STARTED],
            ),
        };
      },
    }),
    onClock('startAtMailbox', (row) => row.maySet, {
      did: under(BEGUN),
      read(view, row, company, given, filled) {
        const says = (reason: string, sentence?: string): StepRefused => ({
          ...refused(reason),
          ...(sentence && { sentence }),
        });
        const { clock, mail } = row;
        const others = clock && clock.ownerId !== view.principalId;
        const ended = others
          ? [`The start of ${clock.ownerName ?? 'somebody else'} ends.`]
          : mail
            ? ['The start there is now ends.']
            : [];
        // Its field was approved with it: there is nothing to choose.
        if (row.byFile)
          return Promise.resolve({
            kind: 'review' as const,
            parts: [
              facts(row),
              {
                kind: 'changes' as const,
                rows: [
                  {
                    label: 'When',
                    now: whenWords(row),
                    becomes: 'When a file is handed in.',
                  },
                ],
              },
              {
                kind: 'follows' as const,
                sentences: [
                  'It is your start from now on: what it starts has your rights of that day, within what was approved for the workflow, and opens the file because you may. If you lose a right it needs, it stops and says so.',
                  'It starts for what is handed in from now on, once for each file, by whoever may add files there. They get no right by it.',
                  'What it makes of a file is seen by whoever may see that record, also if they may not open the file where it was handed in.',
                  ...nobodyWords(row),
                  ...ended,
                ],
              },
            ],
            agreed: {
              workflow: row.workflowId,
              files: true,
              instead: clock?.clockId ?? null,
              state: clock?.state ?? null,
            },
            locks: null,
            run: async ({ requestKey }: { readonly requestKey: string }) =>
              answered(
                await clocks.byFiles(view, company, {
                  key: requestKey,
                  workflowId: row.workflowId,
                  instead: clock?.clockId ?? null,
                  goesOn: false,
                }),
                [BEGUN],
              ),
          });
        if (!row.byMail)
          return Promise.resolve(
            says(
              'unavailable',
              'No email and no file starts this workflow: its version says that something else does.',
            ),
          );
        if (!row.mailboxes.length)
          return Promise.resolve(
            says(
              'unavailable',
              'You read no mailbox of this company. Whoever connected one names who reads it, on the list of mailboxes.',
            ),
          );
        const chosen = row.mailboxes.find(({ id }) => id === given.mailbox);
        if (!filled || !chosen)
          return Promise.resolve({
            kind: 'ask' as const,
            parts: [facts(row)],
            starts: { mailbox: row.mailboxes[0]!.id },
            choices: {
              mailbox: row.mailboxes.map(({ id, address }) => ({
                id,
                label: address,
              })),
            },
            problem: filled ? 'Choose a mailbox that you read.' : null,
          });
        return Promise.resolve({
          kind: 'review' as const,
          parts: [
            facts(row),
            {
              kind: 'changes' as const,
              rows: [
                {
                  label: 'When',
                  now: whenWords(row),
                  becomes: `When an email comes to ${chosen.address}.`,
                },
              ],
            },
            {
              kind: 'follows' as const,
              sentences: [
                'It is your start from now on: what it starts has your rights of that day, within what was approved for the workflow, and reads the email because you may. If you lose one it needs, it stops and says so.',
                'It starts for what comes from now on, once for each email, and only where all it was approved for fits.',
                'What it makes of an email, such as a field that is filled from it, is seen by whoever may see that record, also if they do not read this mailbox.',
                ...nobodyWords(row),
                ...ended,
              ],
            },
          ],
          agreed: {
            workflow: row.workflowId,
            mailbox: chosen.id,
            instead: clock?.clockId ?? null,
            state: clock?.state ?? null,
          },
          locks: null,
          run: async ({ requestKey }: { readonly requestKey: string }) =>
            answered(
              await clocks.atMailbox(view, company, {
                key: requestKey,
                workflowId: row.workflowId,
                mailbox: chosen.id,
                instead: clock?.clockId ?? null,
              }),
              [BEGUN],
            ),
        });
      },
    }),
    onClock('holdClock', (row) => row.maySet && row.clock !== null, {
      // One that stands as asked says so: there is nothing to do twice.
      did: () => Promise.resolve(null),
      async read(view, row, company, given, filled) {
        const clock = row.clock!;
        const can = {
          ...(clock.state === 'active' && { pause: 'Pause it' }),
          ...(clock.state === 'paused' && { goOn: 'Let it go on' }),
          end: 'End it',
        };
        const what = Object.keys(can).find((one) => one === given.what) as
          'pause' | 'goOn' | 'end' | undefined;
        if (!filled || !what)
          return {
            kind: 'ask',
            parts: [facts(row)],
            starts: { what: Object.keys(can)[0]! },
            choices: { what: choices(can) },
            problem: filled ? 'Choose what should happen.' : null,
          };
        if (what === 'goOn' && clock.ownerId !== view.principalId)
          return refused('notYours');
        const says =
          row.mail?.of === 'file'
            ? {
                pause:
                  'No file starts it until somebody lets it go on. What is handed in meanwhile is not made up for.',
                goOn: 'The next file starts it again. What was handed in in between is not made up for.',
                end: 'No file starts it any more, and what still waits for its turn does not either. Let it begin again to have it back.',
              }[what]
            : row.mail
              ? {
                  pause:
                    'No email starts it until somebody lets it go on. What comes meanwhile is not made up for.',
                  goOn: 'The next email starts it again. What came in between is not made up for.',
                  end: 'No email starts it any more, and what still waits for its turn does not either. Choose a mailbox to begin again.',
                }[what]
              : {
                  pause: 'It starts nothing until somebody lets it go on.',
                  goOn: 'It starts again from its next time on. The times in between are not made up for.',
                  end: 'It starts nothing any more. Set a new clock to begin again.',
                }[what];
        return {
          kind: 'review',
          parts: [facts(row), { kind: 'follows', sentences: [says] }],
          agreed: { clock: clock.clockId, state: clock.state, what },
          locks: null,
          run: async () =>
            answered(
              row.mail?.of === 'file' && what === 'goOn'
                ? await clocks.byFiles(view, company, {
                    key: clock.clockId,
                    workflowId: row.workflowId,
                    instead: null,
                    goesOn: true,
                  })
                : row.mail && what === 'goOn'
                  ? await clocks.atMailbox(view, company, {
                      key: clock.clockId,
                      workflowId: row.workflowId,
                      mailbox: null,
                      instead: null,
                    })
                  : await clocks.hold(view, company, clock.clockId, what),
              [says],
            ),
        };
      },
    }),
    onClock('giveWorkflow', (row) => row.mayOwn !== null, {
      did: () => Promise.resolve(null),
      async read(view, row, company, given, filled) {
        const people = row.mayOwn!;
        const person = people.find(({ id }) => id === given.person);
        const parts: StepPart[] = [
          {
            kind: 'facts',
            rows: [
              { label: 'Workflow', value: row.workflowId },
              { label: 'Who looks after it', value: row.ownerName ?? NOBODY },
            ],
          },
        ];
        if (!filled || !person)
          return {
            kind: 'ask',
            parts,
            starts: { person: row.ownerId ?? '' },
            choices: {
              person: people.map(({ id, name }) => ({ id, label: name })),
            },
            problem: filled ? 'Choose a person of this company.' : null,
          };
        if (person.id === row.ownerId && row.ownerName !== null)
          return {
            kind: 'nothing',
            says: `${person.name} looks after it already.`,
          };
        return {
          kind: 'review',
          parts: [
            ...parts,
            {
              kind: 'follows',
              sentences: [
                `${person.name} is told when it fails, may let it go on, and may set, pause and end its clock.`,
                'They get no right to do what the workflow does.',
              ],
            },
          ],
          agreed: {
            workflow: row.workflowId,
            was: row.ownerId,
            person: person.id,
          },
          locks: null,
          run: async () =>
            (await clocks.own(view, company, row.workflowId, person.id))
              ? {
                  kind: 'done',
                  says: [`${person.name} looks after ${row.workflowId} now.`],
                }
              : refused('changed'),
        };
      },
    }),
  ];
}
