/**
 * BOOKS-REPORT-1: runs a report over a source of the shared catalogue. The
 * block asks every right the source and each column rests on; the engine's own
 * gate is asked again in the database. Rows, the start and the end come out of
 * one read-only snapshot. More than the limit is a refusal, never a part.
 */
import type { Pool, PoolClient } from 'pg';

import type {
  EngineRests,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import {
  hasPeriod,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  addSourceDays,
  comparedPeriod,
  composeSourceReport,
  sortSourceLevels,
  sortSourceRows,
  type SortedLevel,
  type SourcePeriod,
  type SourceReading,
  type SourceReportPart,
  type SourceSorted,
} from '../../canonical-model/src/source-report-read.js';
import { usedSourceColumns } from '../../canonical-model/src/source-report-body.js';
import {
  testedColumns,
  withDays,
} from '../../canonical-model/src/source-test.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  sourceReportAsk,
  type SourceReport,
  type SourceReportPage,
} from '../../runtime/src/source-report.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  engineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import './books-source-read.js';
import './record-source-read.js';
import './stock-source-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withReportSnapshot } from './report-read-snapshot.js';
import {
  NOT_SHOWN_TO_YOU,
  sortLevelStatement,
  sortSourceStatement,
} from './source-report-sql.js';

export interface SourceRun {
  readonly pool: Pool;
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly storage: (client: PoolClient) => Promise<StorageTargetPayloadV1>;
  /** Whether this person may read all of it in this company. */
  readonly readable: (rests: EngineRests) => Promise<boolean>;
  readonly queries: SemanticQueryGateway;
  readonly remaining: () => number;
  /** Lines and groups one page shows. */
  readonly groups: number;
}

/** What this person may see of a source: the parts, and the columns kept. */
async function seen(run: SourceRun, source: ProvidedSource) {
  const partIds: string[] = [];
  for (const { partId, rests } of source.parts)
    if (await run.readable(rests)) partIds.push(partId);
  // Many columns rest on one list: it is asked once.
  const answers = new Map<string, Promise<boolean>>();
  const ask = (rests: EngineRests) => {
    const key = JSON.stringify([rests.queryIds, rests.fieldIds]);
    const known = answers.get(key) ?? run.readable(rests);
    answers.set(key, known);
    return known;
  };
  const kept = new Set<string>();
  for (const { columnId, rests, fieldIds } of source.columns)
    if (
      (rests && !(await ask(rests))) ||
      (fieldIds?.length && !(await ask({ queryIds: [], fieldIds })))
    )
      kept.add(columnId);
  return { partIds, kept };
}

/** Whether there is anything of the source for this person here. */
export async function sourceReadable(
  run: SourceRun,
  { source, stood }: SourceReport,
): Promise<boolean> {
  for (const one of [source, ...(stood ? [stood] : [])])
    if (!(await seen(run, one)).partIds.length) return false;
  return true;
}

const figureIds = (choices: SourceReportChoices) =>
  new Set(choices.figures.map((f) => f.columnId));
/** Columns a kept answer would tell by which rows stand, or where. */
const sortedBy = ({ keep, rows, day }: SourceReportChoices) => [
  ...testedColumns(keep),
  ...(day === undefined ? [] : [day]),
  ...(rows.kind === 'lines'
    ? rows.lines.flatMap((line) =>
        line.kind === 'sorted' ? testedColumns(line.when) : [],
      )
    : []),
];

/** Nothing is told: why, in the block's word or in the engine's own. */
type None =
  | { readonly kind: 'narrow' | 'hidden' }
  | { readonly kind: 'refused'; readonly why: string };
const NARROW: None = { kind: 'narrow' };
const none = (
  relation: Exclude<EngineRelation, { kind: 'statement' | 'rows' }>,
): None =>
  relation.kind === 'tooMany'
    ? { kind: 'narrow' }
    : relation.kind === 'hidden'
      ? { kind: 'hidden' }
      : { kind: 'refused', why: relation.why };

export async function runSourceReport(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): Promise<
  Omit<SourceReportPage, 'resultDigest'> | None | { readonly kind: 'days' }
> {
  const { source, stood } = report;
  const asked = sourceReportAsk(report, parameters);
  if (!asked) return { kind: 'days' };
  // The reader may look within other days than the company wrote down.
  const choices: SourceReportChoices =
    asked.days === null || !report.choices.keep
      ? report.choices
      : {
          ...report.choices,
          keep: withDays(report.choices.keep, asked.days),
        };
  const mine = await seen(run, source);
  const theirs = stood && (await seen(run, stood));
  const used = usedSourceColumns(source, choices);
  const kept = new Set([...mine.kept].filter((id) => used.has(id)));
  // A figure without the currency it stands in says nothing either.
  if (
    !mine.partIds.length ||
    (theirs && !theirs.partIds.length) ||
    sortedBy(choices).some((id) => kept.has(id))
  )
    return { kind: 'hidden' };
  const hidden = new Set([...figureIds(choices)].filter((id) => kept.has(id)));
  const { pool, view, company, remaining } = run;
  const most = run.groups * 10;
  const budget = async (client: PoolClient) => {
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(Math.max(1, Math.floor(remaining())))],
    );
  };
  const answer = await withReportSnapshot(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (read) => {
      const { storage, horizon } = await read(async (client) => {
        await budget(client);
        return {
          storage: await run.storage(client),
          horizon: await companyAccountHorizon(client, company),
        };
      });
      const today = horizon.businessDate;
      const times: SourcePeriod[] = [];
      if (hasPeriod(source, choices)) {
        const through = asked.through ?? today;
        const from =
          asked.from ??
          (choices.opens === 'today'
            ? through
            : `${choices.opens === 'thisYear' ? `${through.slice(0, 4)}-01` : through.slice(0, 7)}-01`);
        if (from > through) return { kind: 'days' } as const;
        const first = { from, through };
        times.push(first);
        if (choices.compare)
          times.push(
            // What stands at a day is set beside the day before the period.
            source.speaksOf === 'day' && choices.compare === 'before'
              ? { from, through: addSourceDays(from, -1) }
              : comparedPeriod(first, choices.compare),
          );
      }
      type Time = Partial<Pick<EngineReadAt, 'day' | 'period' | 'prepared'>>;
      const timeOf = (
        of: ProvidedSource,
        time: SourcePeriod | undefined,
      ): Time => ({
        ...(time &&
          of.speaksOf === 'period' && {
            period: { from: time.from, to: time.through },
          }),
        ...(time && of.speaksOf === 'day' && { day: time.through }),
      });
      const at = (
        of: ProvidedSource,
        time: Time,
      ): Omit<EngineReadAt, 'client'> => ({
        view,
        storage,
        company,
        today,
        // A figure that is kept from this person is not worked out at all.
        declared: {
          ...of,
          columns: of.columns.filter((c) => !hidden.has(c.columnId)),
        },
        calendar: { zone: horizon.zone, boundary: horizon.boundary },
        own: new Map(),
        asked: asked.also,
        remaining,
        ...time,
      });
      /** The time, with what the engine works out by this person's reads. */
      const ready = async (
        of: ProvidedSource,
        partIds: readonly string[],
        time: Time,
      ): Promise<Time> => {
        const { prepare } = engineSourceReader(of.provider);
        return prepare
          ? {
              ...time,
              prepared: await prepare(
                { ...at(of, time), pool, queries: run.queries },
                of.sourceId,
                partIds,
              ),
            }
          : time;
      };
      const reads: {
        readonly time: SourcePeriod | undefined;
        readonly main: Time;
        readonly opening?: Time;
        readonly closing?: Time;
      }[] = [];
      for (const time of times.length ? times : [undefined])
        reads.push({
          time,
          main: await ready(source, mine.partIds, timeOf(source, time)),
          ...(stood &&
            time &&
            !hidden.size && {
              opening: await ready(stood, theirs!.partIds, {
                day: addSourceDays(time.from, -1),
              }),
              closing: await ready(stood, theirs!.partIds, {
                day: time.through,
              }),
            }),
        });
      return read(async (client) => {
        await budget(client);
        return withModuleRuntimeRole(client, async () => {
          const relationOf = (
            of: ProvidedSource,
            partIds: readonly string[],
            time: Time,
          ): Promise<EngineRelation> => {
            const reader = engineSourceReader(of.provider);
            if (!reader.source) throw new Error(`${of.sourceId} has no reader`);
            return reader.source(
              { client, ...at(of, time) },
              of.sourceId,
              partIds,
            );
          };
          const sorted = async (
            time: SourcePeriod | undefined,
            main: Time,
          ): Promise<SourceSorted | None> => {
            const relation = await relationOf(source, mine.partIds, main);
            await budget(client);
            const on = {
              source,
              choices,
              today,
              ...(choices.day !== undefined && {
                day: choices.day,
                period: time,
              }),
            };
            if (relation.kind === 'statement')
              return (
                (await sortSourceStatement(client, {
                  ...on,
                  relation,
                  kept,
                  hidden,
                  most,
                })) ?? NARROW
              );
            if (relation.kind === 'rows')
              return sortSourceRows({
                ...on,
                rows: relation.rows.map(({ values }) => ({
                  ...values,
                  ...Object.fromEntries(
                    [...kept]
                      .filter((id) => !hidden.has(id))
                      .map((id) => [id, NOT_SHOWN_TO_YOU]),
                  ),
                  ...Object.fromEntries([...hidden].map((id) => [id, null])),
                })),
              });
            return none(relation);
          };
          const level = async (time: Time): Promise<SortedLevel[] | None> => {
            const relation = await relationOf(stood!, theirs!.partIds, time);
            await budget(client);
            const on = { source: stood!, choices, today };
            if (relation.kind === 'statement')
              return (
                (await sortLevelStatement(client, {
                  ...on,
                  relation,
                  kept: theirs!.kept,
                  hidden: new Set(),
                  most,
                })) ?? NARROW
              );
            if (relation.kind === 'rows')
              return sortSourceLevels({
                ...on,
                rows: relation.rows.map(({ values }) => values),
              });
            return none(relation);
          };
          const readings: SourceReading[] = [];
          for (const one of reads) {
            const lines = await sorted(one.time, one.main);
            if ('kind' in lines) return lines;
            if (!one.opening || !one.closing) {
              readings.push({ sorted: lines });
              continue;
            }
            const opening = await level(one.opening);
            const closing = await level(one.closing);
            if ('kind' in opening) return opening;
            if ('kind' in closing) return closing;
            readings.push({ sorted: lines, opening, closing });
          }
          const said =
            (await engineSourceReader(source.provider).says?.(
              { client, ...at(source, reads[0]!.main) },
              source.sourceId,
            )) ?? [];
          return { kind: 'read', readings, times, today, said } as const;
        });
      });
    },
  );
  remaining();
  if (answer.kind !== 'read') return answer;
  const parts: SourceReportPart[] = composeSourceReport({
    source,
    choices,
    readings: answer.readings,
    hidden,
    only: asked.only,
  });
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
    said: answer.said,
  };
}
