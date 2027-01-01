/**
 * BOOKS-REPORT-1: runs a report over a source of the shared catalogue. The
 * block asks every right the source and each column rests on; the engine's own
 * gate is asked again in the database. What an engine works out by a step of its
 * own comes first; then rows, the start and the end come out of one read-only
 * snapshot. More than the limit is a refusal, never a part.
 */
import type { Pool, PoolClient } from 'pg';

import type { WorkedOutMark } from '../../canonical-model/src/company-code.js';
import {
  keptWithTheirUnits,
  NOT_ALL_COUNTED,
  type ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import {
  hasPeriod,
  unsaidChoice,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  addSourceDays,
  comparedPeriod,
  composeSourceReport,
  type SortedLevel,
  type SourcePeriod,
  type SourceReading,
  type SourceReportPart,
  type SourceSorted,
} from '../../canonical-model/src/source-report-read.js';
import { storedLinkColumn } from '../../canonical-model/src/record-sources.js';
import { usedSourceColumns } from '../../canonical-model/src/source-report-body.js';
import {
  conditionColumns,
  withDays,
} from '../../canonical-model/src/source-condition.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  companiesWith,
  isAway,
  withoutThePart,
  withoutWords,
} from '../../runtime/src/part-reads.js';
import type { restsAsker } from '../../runtime/src/engine-rests.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { SourceReport } from '../../canonical-model/src/source-report-body.js';
import {
  sourceReportAsk,
  type SourceReportPage,
} from '../../runtime/src/source-report.js';
import {
  bookYearStart,
  firstDayMoved,
} from '../../runtime/src/report-period.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { companyBookYear } from './company-book-year.js';
import { companyDays } from './condition-sql.js';
import {
  activeReportCompanies,
  activeReportCompany,
} from './grouped-report.js';
import {
  engineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import './books-source-read.js';
import './accounts-source-read.js';
import './record-source-read.js';
import './stock-source-read.js';
import './tax-source-read.js';
import './together-source-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { personOf } from './engine-read-common.js';
import { namedUnder } from './record-tree-rows.js';
import { rowsUnder } from '../../runtime/src/tree-asked.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  withoutReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';
import {
  askedCauses,
  explainIdle,
  linesOfTimes,
} from '../../canonical-model/src/source-explain.js';
import { runBeside } from './source-beside-run.js';
import { explainLines } from './source-explain-run.js';
import { causesOfTimes, timesAtOnce } from './source-explain-sql.js';
import {
  listSourceRows,
  sortLevelStatement,
  sortSourceStatement,
  type SqlInput,
} from './source-report-sql.js';
import {
  takingColumns,
  type SourceTaking,
} from '../../canonical-model/src/source-ask.js';
import type { SourceRowsPage } from '../../runtime/src/sources-answer.js';

export interface SourceRun {
  readonly pool: Pool;
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly storage: (client: PoolClient) => Promise<StorageTargetPayloadV1>;
  /** What this person may have of what something rests on, in this company. */
  readonly ask: ReturnType<typeof restsAsker>;
  /** The same in another company of the same person. */
  readonly askIn: (company: string) => ReturnType<typeof restsAsker>;
  readonly queries: SemanticQueryGateway;
  readonly remaining: () => number;
  /** Lines and groups one page shows. */
  readonly groups: number;
  /** EXPLAIN-1: a file holds the figures alone, so nothing is taken apart. */
  readonly figuresOnly?: true;
}

/** What this person may see of a source: the parts, and the columns kept. */
export async function seen(
  {
    ask,
    view,
    company,
  }: Pick<SourceRun, 'ask'> & Partial<Pick<SourceRun, 'view' | 'company'>>,
  source: ProvidedSource,
) {
  // PARTS-2: what this company does not have is not told, and not said either. Of
  // several companies those that have it are asked alone (`runSourceReport`).
  const away =
    view && company && isAway(view, 'reads', source.sourceId, [company]);
  const partIds: string[] = [];
  const own = new Map<string, readonly OwnRecordsPlan[]>();
  const names = new Set<string>();
  for (const { partId, rests } of away ? [] : source.parts) {
    const may = await ask(rests);
    if (!may) continue;
    partIds.push(partId);
    may.own.forEach((plans, queryId) => own.set(queryId, plans));
    may.hidden.forEach((fieldId) => names.add(fieldId));
  }
  const kept = new Set<string>();
  // Columns that are worked out from records of which the person has their own.
  const limited = new Set<string>();
  for (const { columnId, rests } of source.columns) {
    const may = rests ? await ask(rests) : undefined;
    if (may === null) kept.add(columnId);
    if (may && [...may.own.values()].some((plans) => plans.length))
      limited.add(columnId);
  }
  return {
    partIds,
    own,
    names,
    limited,
    kept: keptWithTheirUnits(source.columns, kept),
    partly: partIds.length < source.parts.length,
  };
}
export type Seen = Awaited<ReturnType<typeof seen>>;

/**
 * TOGETHER-1: a source of several companies is asked in each company by itself.
 * A company in which a part is not this person's is none of theirs here, and
 * that there is one is said; a
 * column that is kept in one of the others is kept in all, because its figures
 * would be added to those of that one.
 */
async function seenInEach(
  { askIn }: SourceRun,
  source: ProvidedSource,
  companies: readonly string[],
): Promise<{
  readonly ids: readonly string[];
  readonly kept: Set<string>;
  readonly limited: Set<string>;
  /** There is a company here in which this person lacks one of the rights. By
   * the rights alone: nothing of such a company is ever read. */
  readonly partly: boolean;
}> {
  const ids: string[] = [];
  const kept = new Set<string>();
  const limited = new Set<string>();
  for (const company of companies) {
    const may = await seen({ ask: askIn(company) }, source);
    if (may.partly || [...may.own.values()].some((plans) => plans.length))
      continue;
    ids.push(company);
    may.kept.forEach((columnId) => kept.add(columnId));
    may.limited.forEach((columnId) => limited.add(columnId));
  }
  return { ids, kept, limited, partly: ids.length < companies.length };
}

/** Whether there is anything of the source for this person here. */
export async function sourceReadable(
  run: SourceRun,
  { source, stood, theirs }: SourceReport,
): Promise<boolean> {
  for (const one of [
    source,
    ...(stood ? [stood] : []),
    ...(theirs ? [theirs] : []),
  ])
    if (!(await seen(run, one)).partIds.length) return false;
  return true;
}

/** CASH-BASIS-1: what every reader of a report is told of its choices. */
export const chosenOf = ({ chosen = [] }: SourceReportChoices) =>
  Object.fromEntries(
    chosen.map(({ choiceId, optionId }) => [choiceId, optionId]),
  );
const figureIds = (choices: SourceReportChoices) =>
  new Set(choices.figures.map((f) => f.columnId));
/** Columns a kept answer would tell by which rows stand, or where. */
export const sortedBy = ({ keep, rows, day }: SourceReportChoices) => [
  ...conditionColumns(keep),
  ...(day === undefined ? [] : [day]),
  ...(rows.kind === 'lines'
    ? rows.lines.flatMap((line) =>
        line.kind === 'sorted' ? conditionColumns(line.when) : [],
      )
    : []),
];

/** Nothing is told: why, in the block's word or in the engine's own. */
export type None =
  | { readonly kind: 'narrow' | 'hidden' }
  | { readonly kind: 'refused'; readonly why: string };
export const NARROW: None = { kind: 'narrow' };
export const none = (
  relation: Exclude<EngineRelation, { kind: 'statement' | 'rows' }>,
): None =>
  relation.kind === 'tooMany'
    ? NARROW
    : relation.why === undefined
      ? { kind: 'hidden' }
      : { kind: 'refused', why: relation.why };

/** The furthest day a source of now goes back, when its rows grow for good; a
 * list over it goes back no further either. */
export const reachedDay = (
  { reaches }: ProvidedSource,
  today: string,
): string | undefined => reaches && addSourceDays(today, 1 - reaches.most);

/** One look within a snapshot, with everything a reader of it needs. */
interface SourceLook {
  readonly client: PoolClient;
  /** What the rows were read by, for whoever asks more of the same rows. */
  readonly inputs: SqlInput[];
  readonly reading: <T>(
    time: SourcePeriod | undefined,
    before: EngineRelation | null,
    read: (input: SqlInput) => Promise<T | null>,
  ) => Promise<T | None>;
  readonly level: (day: string) => Promise<SortedLevel[] | None>;
  readonly answered: () => Omit<SourceRead, 'kind' | 'readings'> & {
    readonly times: readonly SourcePeriod[];
  };
}
interface SourceRead {
  readonly kind: 'read';
  readonly readings: readonly SourceReading[];
  /** Something was left out of the rows, whoever left it out. */
  readonly partly: boolean;
  readonly today: string;
  readonly made: string;
  readonly said: readonly string[];
  readonly workedOut: WorkedOutMark | undefined;
}
type Answered = ReturnType<SourceLook['answered']>;
/** What the page of a report shows: its lines with what is said beside them, or
 * the single rows. */
type SourcePageRead =
  | ({
      readonly kind: 'listed';
      readonly listed: NonNullable<Awaited<ReturnType<typeof listSourceRows>>>;
    } & Answered)
  | ({
      readonly kind: 'read';
      readonly parts: readonly SourceReportPart[];
      readonly explained: Awaited<ReturnType<typeof explainLines>> | undefined;
      readonly changedOnly: boolean;
    } & Answered);
interface Prepared {
  readonly report: SourceReport;
  /** With the days within which the reader looks. */
  readonly choices: SourceReportChoices;
  readonly asked: NonNullable<ReturnType<typeof sourceReportAsk>>;
  readonly times: readonly SourcePeriod[];
  /** The first day the source goes back to, when its rows grow for good. */
  readonly since: string | undefined;
  /** A part of the source is kept from this person. */
  readonly partly: boolean;
  /** Columns the report uses, and figures of it, that are kept from them. */
  readonly kept: ReadonlySet<string>;
  readonly hidden: ReadonlySet<string>;
  /** The lines alone, as a paper needs them. */
  readonly read: (snapshot: ReportSnapshot) => Promise<SourceRead | None>;
  readonly page: (snapshot: ReportSnapshot) => Promise<SourcePageRead | None>;
}
/** One read in the snapshot of whoever asks: the page opens its own; whoever
 * reads more beside the report hands in the one that all of it is read in. */
export type ReportSnapshot = <T>(
  read: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export type Time = Pick<EngineReadAt, 'day' | 'period'>;
export const timeOf = (
  source: ProvidedSource,
  time: SourcePeriod | undefined,
  today: string,
): Time => {
  const since = reachedDay(source, today);
  const { speaksOf } = source;
  // Its reader needs a first day; which rows count in a period the block asks.
  return since === undefined
    ? atTime(speaksOf, time)
    : { period: { from: since, to: today } };
};
const atTime = (
  speaksOf: ProvidedSource['speaksOf'],
  time: SourcePeriod | undefined,
): Time => ({
  ...(time &&
    speaksOf === 'period' && {
      period: { from: time.from, to: time.through },
    }),
  ...(time && speaksOf === 'day' && { day: time.through }),
});

/** The storage of the release, the company's own day, and where its fiscal year
 * begins; no day where the company is closed. */
export async function openCompany(
  run: Pick<SourceRun, 'pool' | 'view' | 'company' | 'storage'>,
  from: string | undefined,
) {
  const { pool, view, company } = run;
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const target = await run.storage(client);
      // A company that was closed has no reports, as it has no lists.
      const open = await withModuleRuntimeRole(client, () =>
        activeReportCompany(
          client,
          target.entities,
          view.tenantId,
          view.environmentId,
          company,
        ),
      );
      return {
        storage: target,
        now: open ? (await companyDays(client, [company]))[0] : undefined,
        // Only a first day somebody gave can lie after the last one.
        yearFrom:
          open && from !== undefined
            ? await companyBookYear(client, company)
            : 1,
      };
    },
  );
}
/** The days a report shows first, and what is said where the first was moved. */
export function firstPeriod(
  { opens }: SourceReportChoices,
  asked: { readonly from?: string; readonly through?: string },
  today: string,
  yearFrom: number,
): { readonly period: SourcePeriod; readonly moved: readonly string[] } {
  const through = asked.through ?? today;
  const given =
    asked.from ??
    (opens === 'today'
      ? through
      : `${opens === 'thisYear' ? `${through.slice(0, 4)}-01` : through.slice(0, 7)}-01`);
  const from = given > through ? bookYearStart(through, yearFrom) : given;
  const period = { from, through };
  return {
    period,
    moved: from === given ? [] : [firstDayMoved('From', given, period)],
  };
}

/** Everything before the figures: rights, days, and an engine's own step. No
 * snapshot is open while it works, so none of it can end one. What BOOKS-ASK-1
 * takes out of a report is said here too, for it moves what has to be told. */
export async function prepareSourceReport(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
  taking: SourceTaking = {},
): Promise<Prepared | None | { readonly kind: 'days' }> {
  const { source, stood } = report;
  const asked = sourceReportAsk(report, parameters);
  if (!asked) return { kind: 'days' };
  const unsaid = unsaidChoice(source, report.choices, report.theirs);
  if (unsaid !== null)
    return {
      kind: 'refused',
      why: `This report shows nothing yet. ${unsaid} It is said in Customize, on the form of this report.`,
    };
  // The reader may look within other days than the company wrote down.
  const choices: SourceReportChoices =
    asked.days === null || !report.choices.keep
      ? report.choices
      : {
          ...report.choices,
          keep: withDays(report.choices.keep, asked.days),
        };
  const here = await seen(run, source);
  const theirs = stood && (await seen(run, stood));
  // RECORD-TREE-1: the company at work alone says what stands where.
  if (taking.under && source.companies === 'several')
    return {
      kind: 'refused',
      why: 'This adds up several companies, so it cannot be kept to what stands under one record.',
    };
  const under =
    taking.under &&
    (await rowsUnder(run.ask, run.view, source.columns, taking.under));
  if (under === null) return { kind: 'hidden' };
  const named =
    under &&
    storedLinkColumn(
      source.columns.find(({ columnId }) => columnId === under.columnId)!,
    );
  const { pool, view, company, remaining, queries } = run;
  const context = trustedContextForRequestRuntimeView(view);
  const all =
    source.companies === 'several' && here.partIds.length
      ? await withTrustedRequestRead(pool, context, async (client) => {
          const { entities } = await run.storage(client);
          return withModuleRuntimeRole(client, () =>
            activeReportCompanies(client, entities, view),
          );
        })
      : undefined;
  const ids = all?.map(({ id }) => id) ?? [];
  // PARTS-2: of several companies those that do not have the part are none of
  // its figures, and a line says which of this person's they are.
  const without = withoutThePart(view, 'reads', source.sourceId, ids);
  const several =
    all &&
    (await seenInEach(
      run,
      source,
      companiesWith(view, 'reads', source.sourceId, ids) ?? ids,
    ));
  const mine: Seen = several
    ? {
        ...here,
        kept: new Set([...here.kept, ...several.kept]),
        limited: new Set([...here.limited, ...several.limited]),
      }
    : here;
  const by = [...sortedBy(choices), ...takingColumns(taking, conditionColumns)];
  const used = new Set([
    ...usedSourceColumns(source, choices),
    ...by,
    // Single rows show all there is to a row.
    ...(taking.rows ? source.columns.map((c) => c.columnId) : []),
  ]);
  const kept = new Set([...mine.kept].filter((id) => used.has(id)));
  if (
    !mine.partIds.length ||
    (theirs && !theirs.partIds.length) ||
    by.some((id) => kept.has(id))
  )
    return { kind: 'hidden' };
  const hidden = new Set([...figureIds(choices)].filter((id) => kept.has(id)));
  const budget = async (client: PoolClient) => {
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(Math.max(1, Math.floor(remaining())))],
    );
  };
  const { storage, now, yearFrom } = await openCompany(run, asked.from);
  if (!now) return { kind: 'hidden' };
  const times: SourcePeriod[] = [];
  const moved: string[] = without
    ? [
        withoutWords(
          without.companies.map(
            (one) => all!.find(({ id }) => id === one)!.name,
          ),
          without.part,
        ),
      ]
    : [];
  if (hasPeriod(source, choices)) {
    const first = firstPeriod(choices, asked, now.day, yearFrom);
    const { from } = first.period;
    moved.push(...first.moved);
    times.push(first.period);
    if (taking.against) times.push(taking.against);
    else if (choices.compare)
      times.push(
        // What stands at a day is set beside the day before the period.
        source.speaksOf === 'day' && choices.compare === 'before'
          ? { from, through: addSourceDays(from, -1) }
          : comparedPeriod(first.period, choices.compare),
      );
  }
  // Nothing stands before the year 1: no day to compare with or to start from.
  if (
    times.some(({ from }) => from < '0001-01-01') ||
    (stood && times.some(({ from }) => from === '0001-01-01'))
  )
    return { kind: 'days' };
  const since = reachedDay(source, now.day);
  if (since !== undefined)
    moved.push(
      `“${source.label}” goes back to ${since}: nothing before that day is counted here.`,
    );
  if (under && (times.length > 0 || since !== undefined))
    moved.push(
      `“${under.tree.label}” is taken as it stands today: what stood under the record then and was moved since is not in here.`,
    );
  // A part is never shown as the whole.
  const keptParts =
    mine.partly ||
    theirs?.partly === true ||
    several?.partly === true ||
    under?.partly === true;
  const answers = Object.fromEntries([...asked.also].map((id) => [id, 'yes']));
  const chosen = chosenOf(choices);
  /** What every reader is told, whichever step it is asked in. */
  const told = (of: ProvidedSource, may: Seen, time: Time) => ({
    view,
    answers,
    chosen,
    own: may.own,
    hidden: may.names,
    // A figure that is kept from this person is not worked out at all.
    declared: {
      ...of,
      columns: [
        ...of.columns.filter((c) => !hidden.has(c.columnId)),
        ...(of === source && named && named.columnId !== under.columnId
          ? [named]
          : []),
      ],
    },
    remaining,
    ...time,
  });
  // An engine's own step first, while nobody holds a connection.
  const { prepare } = engineSourceReader(source.provider);
  const ready: (EngineRelation | null)[] = [];
  for (const time of times.length ? times : [undefined])
    ready.push(
      prepare
        ? await withoutReadSnapshot(async () =>
            prepare({
              ...told(source, mine, timeOf(source, time, now.day)),
              company,
              pool,
              queryGateway: queries,
              sourceId: source.sourceId,
              partIds: mine.partIds,
              ...(several && { companies: several.ids }),
            }),
          )
        : null,
    );
  /** One look at the books, for whoever reads them: the page of a report, or the
   * papers of its rows. */
  const within = async <T>(
    snapshot: ReportSnapshot,
    work: (at: SourceLook) => Promise<T | None>,
  ): Promise<T | None> => {
    let partly = keptParts;
    // An engine's own refusal in the database, in its own words.
    const refusals = new Map<string, string>();
    return snapshot(async (client): Promise<T | None> => {
      await budget(client);
      const person = await personOf(client);
      return withModuleRuntimeRole(client, async () => {
        const there =
          under && (await namedUnder(client, storage, company, under));
        if (there && 'why' in there) return { kind: 'refused', why: there.why };
        const relationOf = (
          of: ProvidedSource,
          may: Seen,
          time: Time,
        ): Promise<EngineRelation> => {
          const reader = engineSourceReader(of.provider);
          if (!reader.source) throw new Error(`${of.sourceId} has no reader`);
          return reader.source(
            {
              client,
              storage,
              companies: [now],
              person,
              ...told(of, may, time),
            },
            of.sourceId,
            may.partIds,
          );
        };
        const on = (
          of: ProvidedSource,
          relation: SqlInput['relation'],
          may: Seen,
        ) => ({
          source: of,
          choices,
          now,
          relation,
          kept: may.kept,
          hidden,
          most: run.groups * 10,
          ...(of === source && {
            taking,
            under: there && named && { column: named, names: there.names },
          }),
        });
        const said: string[] = [];
        let workedOut: WorkedOutMark | undefined;
        const reading = async <T>(
          time: SourcePeriod | undefined,
          before: EngineRelation | null,
          read: (input: SqlInput) => Promise<T | null>,
        ): Promise<T | None> => {
          const relation =
            before ??
            (await relationOf(source, mine, timeOf(source, time, now.day)));
          if (relation.kind !== 'statement' && relation.kind !== 'rows')
            return none(relation);
          said.push(...(relation.said ?? []));
          if (relation.kind === 'statement')
            for (const [code, why] of Object.entries(relation.refusals ?? {}))
              refusals.set(code, why);
          if (
            relation.partly ||
            (relation.kind === 'rows' && relation.unread?.length)
          )
            partly = true;
          if (relation.kind === 'rows') workedOut ??= relation.workedOut;
          await budget(client);
          return (
            (await read({
              ...on(source, relation, mine),
              ...(choices.day !== undefined && {
                day: choices.day,
                period: time,
              }),
            })) ?? NARROW
          );
        };
        const level = async (day: string): Promise<SortedLevel[] | None> => {
          const relation = await relationOf(stood!, theirs!, { day });
          if (relation.kind !== 'statement' && relation.kind !== 'rows')
            return none(relation);
          await budget(client);
          return (
            (await sortLevelStatement(client, on(stood!, relation, theirs!))) ??
            NARROW
          );
        };
        const { rows: clock } = await client.query<{ made: string }>(
          `SELECT to_char(clock_timestamp() AT TIME ZONE $1,'YYYY-MM-DD HH24:MI') AS made`,
          [now.zone],
        );
        return work({
          client,
          inputs: [],
          reading,
          level,
          answered: () => ({
            times,
            partly,
            today: now.day,
            made: `${clock[0]!.made} (${now.zone})`,
            // The same is said once, whichever time it was said of.
            said: [
              ...new Set([
                ...moved,
                ...said,
                ...(partly ? [NOT_ALL_COUNTED] : []),
              ]),
            ],
            workedOut,
          }),
        });
      });
    }).catch((error: unknown): None => {
      const why =
        error instanceof Error ? refusals.get(error.message) : undefined;
      if (why === undefined) throw error;
      return { kind: 'refused', why };
    });
  };
  const allOf = async (
    at: SourceLook,
  ): Promise<readonly SourceReading[] | None> => {
    const readings: SourceReading[] = [];
    for (const [nth, before] of ready.entries()) {
      const time = times[nth];
      const lines: SourceSorted | None = await at.reading(
        time,
        before,
        (input) => {
          at.inputs.push(input);
          return sortSourceStatement(at.client, input);
        },
      );
      if ('kind' in lines) return lines;
      if (!stood || !time || hidden.size) {
        readings.push({ sorted: lines });
        continue;
      }
      const opening = await at.level(addSourceDays(time.from, -1));
      const closing = await at.level(time.through);
      if ('kind' in opening) return opening;
      if ('kind' in closing) return closing;
      readings.push({ sorted: lines, opening, closing });
    }
    return readings;
  };
  return {
    report,
    choices,
    asked,
    times,
    since,
    partly: keptParts,
    kept,
    hidden,
    read: (snapshot) =>
      within(snapshot, async (at): Promise<SourceRead | None> => {
        const readings = await allOf(at);
        return 'kind' in readings
          ? readings
          : { kind: 'read', readings, ...at.answered() };
      }),
    page: (snapshot) =>
      within(snapshot, async (at): Promise<SourcePageRead | None> => {
        if (taking.rows) {
          const listed = await at.reading(times[0], ready[0]!, (input) =>
            listSourceRows(at.client, input),
          );
          return 'kind' in listed
            ? listed
            : ({ kind: 'listed', listed, ...at.answered() } as const);
        }
        const keeps = (id: string) =>
          // A name of which this person has only their own is kept, too.
          mine.kept.has(id) || mine.limited.has(id);
        const partsOf = (from: readonly SourceReading[]) =>
          composeSourceReport({
            source,
            choices,
            readings: from,
            hidden,
            only: asked.only,
          });
        // EXPLAIN-1: the changes alone, on a page of their own.
        // Where they are not said any more, the report says so on its own page.
        if (
          asked.changed &&
          choices.explain &&
          times.length === 2 &&
          explainIdle(source, choices.explain, choices) === null
        ) {
          for (const [nth, before] of ready.entries()) {
            const found = await at.reading(times[nth], before, (input) => {
              at.inputs.push(input);
              return Promise.resolve({ found: true });
            });
            if ('kind' in found) return found;
          }
          const { explain } = choices;
          const { asked: by } = askedCauses(explain, keeps);
          await budget(at.client);
          const [now, before] = at.inputs;
          const all = await timesAtOnce(at.client, [now!, before!], {
            explain,
            asked: by,
          });
          if (all) {
            const parts = partsOf(all.readings);
            const explained = await explainLines(at.client, {
              source,
              choices,
              lines: linesOfTimes(parts),
              kept: keeps,
              remaining,
              known: true,
              read: ({ over }) => Promise.resolve(all.found(over)),
            });
            return {
              kind: 'read',
              parts,
              explained,
              changedOnly: true,
              ...at.answered(),
            } as const;
          }
          at.inputs.length = 0;
        }
        const began = performance.now();
        const readings = await allOf(at);
        if ('kind' in readings) return readings;
        const parts: SourceReportPart[] = partsOf(readings);
        const [one, two] = at.inputs;
        const explained =
          run.figuresOnly || !one || !two
            ? undefined
            : await explainLines(at.client, {
                source,
                choices,
                lines: linesOfTimes(parts),
                kept: keeps,
                remaining,
                spent: performance.now() - began,
                read: (asks) => causesOfTimes(at.client, [one, two], asks),
              });
        return {
          kind: 'read',
          parts,
          explained,
          changedOnly: false,
          ...at.answered(),
        } as const;
      }),
  };
}

export type SourceRunAnswer =
  Omit<SourceReportPage, 'resultDigest'> | None | { readonly kind: 'days' };

/** A report as a person opens it. */
export const runSourceReport = (
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): Promise<SourceRunAnswer> =>
  runSource(run, report, parameters, {}) as Promise<SourceRunAnswer>;

/** The same, or what BOOKS-ASK-1 takes out of it: one line, other days, the
 * single rows. The rights, the snapshot and the reading are these alone. */
export async function runSource(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
  taking: SourceTaking,
): Promise<SourceRunAnswer | SourceRowsPage> {
  if (report.choices.beside) {
    // Two sides are read by a run of their own; what is not said yet stands first.
    if (!sourceReportAsk(report, parameters)) return { kind: 'days' };
    if (unsaidChoice(report.source, report.choices, report.theirs) === null)
      return runBeside(run, report, parameters);
  }
  const prepared = await prepareSourceReport(run, report, parameters, taking);
  if ('kind' in prepared) return prepared;
  const { source } = report;
  const { asked, kept } = prepared;
  const answer = await prepared.page((read) =>
    withReportReadSnapshot(
      run.pool,
      trustedContextForRequestRuntimeView(run.view),
      read,
    ),
  );
  run.remaining();
  if (answer.kind === 'listed') {
    const { listed, times, today, made, said, workedOut } = answer;
    return {
      kind: 'rows',
      ...listed,
      kept: [...kept],
      times,
      today,
      made,
      said,
      ...(workedOut && { workedOut }),
    };
  }
  if (answer.kind !== 'read') return answer;
  const { parts, explained } = answer;
  const rows = parts.reduce(
    (all, part) => all + part.rows.length + (part.balances?.[0]?.length ?? 0),
    0,
  );
  // A list of an engine's rows is read line by line, sums between them.
  if (rows > run.groups * 4) return { kind: 'narrow' };
  return {
    kind: 'source',
    parts,
    times: answer.times,
    at: source.speaksOf === 'day' ? 'day' : 'period',
    days: asked.days,
    today: answer.today,
    made: answer.made,
    chosen: asked.only.size > 0,
    said: answer.said,
    ...(answer.workedOut && { workedOut: answer.workedOut }),
    ...(explained && { explained }),
    ...(answer.changedOnly && { changedOnly: true as const }),
  };
}
