/**
 * TIME-RULES-1, behind the catalogue: what is still to be filled in on a time,
 * a break that counts again, and hours that are approved for a period. The
 * entry is read as this person's own Time list shows it; `platform.time_apply`
 * and `platform.time_periods` decide every right again, and the approval
 * compares the hours of each person under the lock their clock takes too.
 */
import type { Pool } from 'pg';
import {
  clockAsksOf,
  endedPeriods,
} from '../../canonical-model/src/clock-asks.js';
import { ownRecordsFor } from '../../runtime/src/role-reads.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  askedWords,
  askKind,
  correctedRecordWords,
  correctionNotes,
  correctTimeOperation,
  designOf,
  entityWords,
  hours,
  timeClockSentence,
  timeSpanWords,
  wallDay,
  wallTime,
} from '../../runtime/src/time-words.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  FormReceipts,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { timeEntryOf } from './time-correction-action.js';

interface Options {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly receipts: FormReceipts;
  readonly pool: Pool;
  readonly policy: CurrentPolicyGateway;
}
type Reading = ReturnType<StepEngine['read']>;

const NOT_HERE: StepRefused = { kind: 'refused', reason: 'notFound' };
/** What the writer refuses because somebody was there first. */
const MOVED = new Set([
  'timeClock.entryChanged',
  'timeClock.hoursChanged',
  'timeClock.nothingToFillIn',
  'timeClock.alreadyApproved',
]);

const clockOutOf = (view: RequestRuntimeView, entityId: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (op) =>
      op.lifecycle === 'active' &&
      'timeClock' in op &&
      op.timeClock?.operation === 'clockOut' &&
      op.timeClock.entityId === entityId,
  );

const eligible = async (
  { operationGateway }: Options,
  view: RequestRuntimeView,
  operationId: string | undefined,
  company: string | null,
) =>
  operationId !== undefined &&
  (await operationGateway.previewTaskEligibility(
    view,
    [operationId],
    company,
  )) === 'eligible';

/** One act of the clock's writer, and its refusal in words. */
async function press(
  { operationGateway, mediation }: Options,
  view: RequestRuntimeView,
  thing: StepThing,
  operationId: string,
  recordId: string,
  args: Record<string, unknown>,
  requestKey: string,
  says: readonly string[],
) {
  try {
    const done = await operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: { recordId, arguments: args } as never,
        idempotencyKey: requestKey,
        confirmationGrant: null,
      },
      mediation.issueInvocation(view, 'UI', thing.company ?? undefined),
    );
    return done.outcome === 'succeeded'
      ? { kind: 'done' as const, says }
      : NOT_HERE;
  } catch (error) {
    if (
      error instanceof Error &&
      /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(error.message)
    ) {
      const { said } = error as { said?: Readonly<Record<string, string>> };
      return {
        kind: 'refused' as const,
        reason: MOVED.has(error.message) ? 'changed' : 'refused',
        sentence: timeClockSentence(error.message, {
          name: null,
          typeLabel: entityWords(thing.entityId!),
          ...(said?.by
            ? { approved: { by: said.by, at: said.at! } }
            : said?.name && {
                inWay: { name: said.name, from: said.from!, to: said.to! },
              }),
        }),
      };
    }
    throw error;
  }
}

/** What is still to be filled in on a time, by the person whose time it is or
 * by whoever may correct it. */
function fillInTime(options: Options): StepEngine {
  return Object.freeze({
    kind: 'fillInTime',
    may: async (view: RequestRuntimeView, thing: StepThing) =>
      (await eligible(
        options,
        view,
        clockOutOf(view, thing.entityId!)?.operationId,
        thing.company,
      )) ||
      eligible(
        options,
        view,
        correctTimeOperation(view, thing.entityId!)?.operationId,
        thing.company,
      ),
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      values: Readonly<Record<string, string>>,
      { filled }: { readonly filled: boolean },
    ): Reading {
      const found = await timeEntryOf(options.queryGateway, view, thing);
      if (!found) return NOT_HERE;
      const { row } = found;
      const own = row.principalId === view.principalId;
      const operation = own
        ? clockOutOf(view, thing.entityId!)
        : correctTimeOperation(view, thing.entityId!);
      if (
        !(await eligible(options, view, operation?.operationId, thing.company))
      )
        return {
          kind: 'refused',
          reason: 'notAllowed',
          sentence:
            'Only the person whose time it is, or somebody who may correct it, fills this in.',
        };
      const owed = row.owed ?? [];
      if (!owed.length)
        return { kind: 'nothing', says: 'Nothing is to be filled in here.' };
      const design = designOf(view);
      const words = (about: string) =>
        askedWords(design, thing.entityId!, about);
      const about = owed.includes(values.about ?? '')
        ? values.about!
        : owed.length === 1
          ? owed[0]!
          : '';
      const { kind, options: choices } = askKind(
        design,
        thing.entityId!,
        about,
      );
      const answer =
        kind === 'choice' ? (values.picked ?? '') : (values.words ?? '').trim();
      const problem = !about
        ? 'Choose what you fill in.'
        : kind === 'choice' && !choices.some(({ id }) => id === answer)
          ? `Choose the answer to “${words(about)}” from the list.`
          : kind === 'text' && !answer
            ? `Say something for “${words(about)}”.`
            : null;
      const who = {
        label: 'Whose time',
        value: `${row.personName}, ${timeSpanWords(row.startedAt, row.endedAt, row.zone, row.seconds)}`,
      };
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [{ kind: 'facts', rows: [who] }],
          starts: { about: about || owed[0]! },
          choices: {
            about: owed.map((one) => ({ id: one, label: words(one) })),
            picked: choices,
          },
          hints: owed.some(
            (one) => askKind(design, thing.entityId!, one).kind === 'photo',
          )
            ? [
                'A picture is added on the record itself, among its files. Then say here that it is there.',
              ]
            : [],
          problem: filled ? problem : null,
        };
      const said =
        kind === 'photo'
          ? 'the picture that was added to the record'
          : kind === 'choice'
            ? choices.find(({ id }) => id === answer)!.label
            : answer;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [who, { label: words(about), value: said }],
          },
          {
            kind: 'follows',
            sentences: ['The hours, the cost and the bills stay as they are.'],
          },
        ],
        locks: null,
        agreed: { entry: row.entryId, about, answer },
        run: ({ requestKey }) =>
          press(
            options,
            view,
            thing,
            operation!.operationId,
            thing.recordId!,
            {
              act: 'fill',
              entryId: row.entryId,
              entryRevision: row.revision,
              answers: { [about]: answer },
            },
            requestKey,
            [`“${words(about)}” is filled in: ${said}.`],
          ),
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) => {
      const ids = [
        clockOutOf(view, thing.entityId!)?.operationId,
        correctTimeOperation(view, thing.entityId!)?.operationId,
      ].filter((id) => id !== undefined);
      return (await options.receipts(view, ids, requestKey))
        ? { kind: 'done' as const, says: ['It is filled in.'] }
        : null;
    },
  });
}

/** The break of a time counts as worked again. */
function putBreakBack(options: Options): StepEngine {
  return Object.freeze({
    kind: 'putBreakBack',
    may: (view: RequestRuntimeView, thing: StepThing) =>
      eligible(
        options,
        view,
        correctTimeOperation(view, thing.entityId!)?.operationId,
        thing.company,
      ),
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      values: Readonly<Record<string, string>>,
      { filled }: { readonly filled: boolean },
    ): Reading {
      const operation = correctTimeOperation(view, thing.entityId!);
      const found = operation
        ? await timeEntryOf(options.queryGateway, view, thing)
        : null;
      if (!operation || !found) return NOT_HERE;
      const { row } = found;
      if (row.state === 'open') return { kind: 'refused', reason: 'running' };
      if (row.approved)
        return {
          kind: 'refused',
          reason: 'refused',
          sentence: timeClockSentence('timeClock.hoursApproved', {
            name: null,
            approved: { ...row.approved, zone: row.zone },
          }),
        };
      const off = row.breakSeconds ?? 0;
      if (!off || row.seconds === null)
        return { kind: 'refused', reason: 'noBreak' };
      const reason = (values.reason ?? '').trim();
      const facts = [
        { label: 'Who', value: row.personName },
        {
          label: 'Recorded',
          value: timeSpanWords(
            row.startedAt,
            row.endedAt,
            row.zone,
            row.seconds,
          ),
        },
        { label: 'Taken off as a break', value: hours(off) },
      ];
      if (!filled || !reason)
        return {
          kind: 'ask',
          parts: [{ kind: 'facts', rows: facts }],
          starts: {},
          problem: filled ? 'Say why, in at most 200 characters.' : null,
          problemAt: 'reason',
        };
      const now = hours(row.seconds + off);
      const notes = correctionNotes(
        correctedRecordWords(view, thing.entityId!, found.values),
        'correct',
      );
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [...facts, { label: 'Reason', value: reason }],
          },
          {
            kind: 'changes',
            rows: [{ label: 'Hours', now: hours(row.seconds), becomes: now }],
          },
          { kind: 'follows', sentences: notes },
        ],
        locks: null,
        agreed: {
          entry: [row.entryId, String(row.revision)],
          now,
          notes: [...notes],
        },
        run: ({ requestKey }) =>
          press(
            options,
            view,
            thing,
            operation.operationId,
            thing.recordId!,
            {
              act: 'breakBack',
              entryId: row.entryId,
              entryRevision: row.revision!,
              reason,
            },
            requestKey,
            [`The break counts again: ${row.personName} has ${now} now.`],
          ),
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) =>
      (await options.receipts(
        view,
        [correctTimeOperation(view, thing.entityId!)!.operationId],
        requestKey,
      ))
        ? { kind: 'done' as const, says: ['The break counts again.'] }
        : null,
  });
}

interface Period {
  readonly today: string | null;
  readonly zone: string | null;
  readonly people: readonly {
    readonly principalId: string;
    readonly name: string;
    readonly entries: number;
    readonly seconds: number;
    readonly running: number;
    readonly toFillIn: number;
    readonly record: string;
  }[];
  /** Every period in which an approval stands, the latest first. */
  readonly standing: readonly {
    readonly from: string;
    readonly to: string;
    readonly people: number;
  }[];
  /** How many of the asked days were taken back; `approvals` holds the last. */
  readonly takenBack: number;
  /** Of the asked days: every one that stands, then those taken back. */
  readonly approvals: readonly {
    readonly approvalId: string;
    readonly principalId: string;
    readonly name: string;
    readonly from: string;
    readonly to: string;
    readonly entries: number;
    readonly seconds: number;
    readonly by: string;
    readonly at: string;
    readonly record: string | null;
    readonly backBy?: string;
    readonly backAt?: string;
    readonly reason?: string;
  }[];
}
/** The answer that names nobody by name. */
const EVERYBODY = 'everybody';
/** As many periods back as a person chooses from. */
const PERIODS = 13;
const periodWords = (from: string, to: string) => `${from} to ${to}`;
const periodId = ({ from, to }: { readonly from: string; to: string }) =>
  `${from}/${to}`;

/** The hours of a period, as far as this person may correct time there. */
async function periodOf(
  { pool }: Options,
  view: RequestRuntimeView,
  { entityId, company }: StepThing,
  from: string | null,
  to: string | null,
): Promise<Period | null> {
  if (!company) return null;
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) =>
      (
        await client.query<{ told: Period }>(
          'SELECT platform.time_periods($1,$2,$3,$4,$5) AS told',
          [view.release.releaseId, entityId, company, from, to],
        )
      ).rows[0]!.told,
  ).catch((error: unknown) => {
    if (error instanceof Error && error.message === 'timeClock.readRefused')
      return null;
    throw error;
  });
}
const when = (at: string, zone: string | null) =>
  `${wallDay(at, zone)} ${wallTime(at, zone)}`;

/** Who may correct time there, and is not kept to their own records of the type
 * (READ-SCOPE-1): the hours of a period are everybody's. */
async function approves(
  options: Options,
  view: RequestRuntimeView,
  { entityId, company }: StepThing,
): Promise<boolean> {
  return (
    company !== null &&
    (await eligible(
      options,
      view,
      correctTimeOperation(view, entityId!)?.operationId,
      company,
    )) &&
    !(await ownRecordsFor(options.policy, view, [company])).has(entityId!)
  );
}

/** The rows of what was approved in a period and taken back again. */
const history = (told: Period) => {
  const back = told.approvals.filter((one) => one.backAt).length;
  return [
    ...(told.approvals.length
      ? [
          {
            kind: 'table' as const,
            title: 'Approved before in this period',
            columns: ['Who', 'Hours', 'Approved', 'Taken back'].map(
              (label) => ({
                label,
              }),
            ),
            rows: told.approvals.map((one) => [
              one.name,
              hours(one.seconds),
              `${one.by}, ${when(one.at, told.zone)}`,
              one.backAt
                ? `${one.backBy!}, ${when(one.backAt, told.zone)}: ${one.reason!}`
                : '',
            ]),
          },
        ]
      : []),
    ...(told.takenBack > back
      ? [
          {
            kind: 'withheld' as const,
            says: `Of the ${String(told.takenBack)} approvals of this period that were taken back, the last ${String(back)} are shown.`,
          },
        ]
      : []),
  ];
};

function approveHours(options: Options): StepEngine {
  return Object.freeze({
    kind: 'approveHours',
    may: (view: RequestRuntimeView, thing: StepThing) =>
      approves(options, view, thing),
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      values: Readonly<Record<string, string>>,
      { filled }: { readonly filled: boolean },
    ): Reading {
      const operation = correctTimeOperation(view, thing.entityId!);
      const rule = clockAsksOf(designOf(view), thing.entityId!)?.approve;
      const bare = await periodOf(options, view, thing, null, null);
      if (!operation || !rule || !bare)
        return { kind: 'refused', reason: 'notAllowed' };
      if (!bare.today)
        return {
          kind: 'refused',
          reason: 'refused',
          sentence: timeClockSentence('timeClock.calendarUndeclared', {
            name: null,
          }),
        };
      const periods = endedPeriods(rule, bare.today, PERIODS);
      const chosen =
        periods.find(({ from }) => from === values.period) ?? periods[0]!;
      const told = (await periodOf(
        options,
        view,
        thing,
        chosen.from,
        chosen.to,
      ))!;
      // An approval of other days that lie in this period, from before the
      // company changed how long a period is, is in the way of all of it.
      const standing = new Map(
        told.approvals
          .filter((one) => !one.backAt)
          .map((one) => [one.principalId, one]),
      );
      const inWay = [...standing.values()].filter(
        ({ from, to }) => from !== chosen.from || to !== chosen.to,
      );
      const open = told.people.filter(
        (one) =>
          !standing.has(one.principalId) &&
          (one.entries > 0 || one.running > 0),
      );
      const picked = Object.entries(values).flatMap(([key, value]) =>
        /^people\.\d+\.person$/u.test(key) && value ? [value] : [],
      );
      const everybody = picked.includes(EVERYBODY);
      const asked = !everybody
        ? open.filter((one) => picked.includes(one.principalId))
        : open;
      const running = asked.filter((one) => one.running > 0);
      const approving = asked.filter((one) => one.running === 0);
      const stopped = inWay.filter(
        (one) => everybody || picked.includes(one.principalId),
      );
      const inWayWords = stopped
        .map((one) => `${one.name}, ${periodWords(one.from, one.to)}`)
        .join('; ');
      const before = told.people.filter(
        (one) =>
          standing.has(one.principalId) &&
          picked.includes(one.principalId) &&
          !stopped.some((each) => each.principalId === one.principalId),
      );
      const unknown =
        !picked.length ||
        picked.some(
          (id) =>
            id !== EVERYBODY &&
            !told.people.some((one) => one.principalId === id),
        );
      const problem = unknown
        ? 'Choose whose hours, from the list of this period.'
        : new Set(picked).size !== picked.length
          ? 'Choose each person once.'
          : !approving.length || (stopped.length && !everybody)
            ? stopped.length
              ? `Some days of this period are approved already: ${inWayWords}. Take that approval back first; then all of ${periodWords(chosen.from, chosen.to)} can be approved.`
              : running.length
                ? `${running.map((one) => one.name).join(', ')}: a clock of this period is still running. It has to end first.`
                : before.length
                  ? `The hours of ${before.map((one) => one.name).join(', ')} are approved for this period already.`
                  : `There are no hours to approve from ${periodWords(chosen.from, chosen.to)}.`
            : null;
      const table = {
        kind: 'table' as const,
        title: `Hours from ${periodWords(chosen.from, chosen.to)}`,
        columns: [
          { label: 'Who' },
          { label: 'Entries', figures: true as const },
          { label: 'Hours', figures: true as const },
          { label: 'To be filled in', figures: true as const },
          { label: 'Now' },
        ],
        rows: (filled && !problem ? asked : told.people).map((one) => [
          one.name,
          String(one.entries),
          hours(one.seconds),
          one.toFillIn ? String(one.toFillIn) : '',
          standing.has(one.principalId)
            ? inWay.some((each) => each.principalId === one.principalId)
              ? `Approved for ${periodWords(standing.get(one.principalId)!.from, standing.get(one.principalId)!.to)}: in the way`
              : 'Approved'
            : one.running
              ? 'A clock is running: left out'
              : '',
        ]),
      };
      if (!filled || problem)
        return {
          kind: 'ask',
          parts: [...(told.people.length ? [table] : []), ...history(told)],
          starts: { period: chosen.from },
          choices: {
            period: periods.map(({ from, to }) => ({
              id: from,
              label: periodWords(from, to),
            })),
            'people.person': [
              { id: EVERYBODY, label: 'Everybody who has hours then' },
              ...told.people
                .filter(
                  (one) =>
                    open.includes(one) ||
                    inWay.some((each) => each.principalId === one.principalId),
                )
                .map((one) => ({
                  id: one.principalId,
                  label: `${one.name}, ${hours(one.seconds)}`,
                })),
            ],
          },
          ...(inWay.length && {
            instead: {
              action: 'takeHoursBack' as const,
              answers: {
                period: periodId(stopped[0] ?? inWay[0]!),
                approval: (stopped[0] ?? inWay[0]!).approvalId,
              },
              says: `In the way of this period: ${(stopped[0] ?? inWay[0]!).name}, ${periodWords((stopped[0] ?? inWay[0]!).from, (stopped[0] ?? inWay[0]!).to)}.`,
            },
          }),
          problem: filled ? problem : null,
        };
      const people = approving.map(({ principalId, entries, seconds }) => ({
        principalId,
        entries,
        seconds,
      }));
      return {
        kind: 'review',
        parts: [
          table,
          ...history(told),
          {
            kind: 'follows',
            sentences: [
              `After your yes no hour of ${approving.map((one) => one.name).join(', ')} on ${entityWords(thing.entityId!)} from ${periodWords(chosen.from, chosen.to)} is added, changed or removed. Whoever tries is told that you approved them, and when.`,
              ...(running.length
                ? [
                    `Left out, because a clock of this period is still running: ${running.map((one) => one.name).join(', ')}.`,
                  ]
                : []),
              ...(stopped.length
                ? [
                    `Left out, because some of their days are approved already: ${inWayWords}. Take that approval back first.`,
                  ]
                : []),
              ...(approving.some((one) => one.toFillIn > 0)
                ? [
                    'What is still to be filled in can be filled in afterwards; it changes no hour.',
                  ]
                : []),
              'The approval can be taken back, with a reason. Both stay readable.',
            ],
          },
        ],
        locks: null,
        agreed: {
          period: [chosen.from, chosen.to],
          people,
          running: running.map((one) => one.principalId),
          inWay: stopped.map((one) => one.approvalId),
        },
        run: ({ requestKey }) =>
          press(
            options,
            view,
            thing,
            operation.operationId,
            approving[0]!.record,
            { act: 'approve', from: chosen.from, to: chosen.to, people },
            requestKey,
            [
              `Approved from ${periodWords(chosen.from, chosen.to)}: ${approving.map((one) => `${one.name} ${hours(one.seconds)}`).join(', ')}.`,
            ],
          ),
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) =>
      (await options.receipts(
        view,
        [correctTimeOperation(view, thing.entityId!)!.operationId],
        requestKey,
      ))
        ? { kind: 'done' as const, says: ['These hours are approved.'] }
        : null,
  });
}

function takeHoursBack(options: Options): StepEngine {
  return Object.freeze({
    kind: 'takeHoursBack',
    may: (view: RequestRuntimeView, thing: StepThing) =>
      approves(options, view, thing),
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      values: Readonly<Record<string, string>>,
      { filled }: { readonly filled: boolean },
    ): Reading {
      const operation = correctTimeOperation(view, thing.entityId!);
      const all = await periodOf(options, view, thing, null, null);
      if (!operation || !all) return { kind: 'refused', reason: 'notAllowed' };
      if (!all.standing.length)
        return { kind: 'nothing', says: 'No hours are approved here.' };
      // Every period in which one stands is offered, however old it is.
      const chosen =
        all.standing.find((each) => periodId(each) === values.period) ??
        all.standing[0]!;
      const told = (await periodOf(
        options,
        view,
        thing,
        chosen.from,
        chosen.to,
      ))!;
      const standing = told.approvals.filter(
        (one) => !one.backAt && periodId(one) === periodId(chosen),
      );
      const one = standing.find(
        ({ approvalId }) => approvalId === values.approval,
      );
      const reason = (values.reason ?? '').trim();
      if (!filled || !one || !reason)
        return {
          kind: 'ask',
          parts: [],
          starts: { period: periodId(chosen) },
          choices: {
            period: all.standing.map((each) => ({
              id: periodId(each),
              label: `${periodWords(each.from, each.to)}, ${String(each.people)} ${each.people === 1 ? 'person' : 'people'}`,
            })),
            approval: standing.map((each) => ({
              id: each.approvalId,
              label: `${each.name}, ${periodWords(each.from, each.to)}, ${hours(each.seconds)}`,
            })),
          },
          problem: !filled
            ? null
            : one
              ? 'Say why, in at most 200 characters.'
              : 'Choose whose hours, from the list of this period.',
        };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'Who', value: one.name },
              { label: 'Period', value: periodWords(one.from, one.to) },
              { label: 'Hours', value: hours(one.seconds) },
              {
                label: 'Approved',
                value: `${one.by}, ${when(one.at, told.zone)}`,
              },
              { label: 'Reason', value: reason },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              'These hours can be added, changed and removed again by whoever may correct them. An issued invoice does not change.',
            ],
          },
        ],
        locks: null,
        agreed: { approval: one.approvalId },
        run: ({ requestKey }) =>
          press(
            options,
            view,
            thing,
            operation.operationId,
            one.record!,
            { act: 'takeBack', approvalId: one.approvalId, reason },
            requestKey,
            [
              `The approval of ${one.name}, ${periodWords(one.from, one.to)}, is taken back.`,
            ],
          ),
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) =>
      (await options.receipts(
        view,
        [correctTimeOperation(view, thing.entityId!)!.operationId],
        requestKey,
      ))
        ? { kind: 'done' as const, says: ['The approval is taken back.'] }
        : null,
  });
}

/** The four acts of a company's own rules on clocked time. */
export const timeRuleEngines = (options: Options): readonly StepEngine[] => [
  fillInTime(options),
  putBreakBack(options),
  approveHours(options),
  takeHoursBack(options),
];
