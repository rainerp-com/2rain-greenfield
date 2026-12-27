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
import {
  engineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import './books-source-read.js';
import './record-source-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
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
  ...keep.map((one) => one.columnId),
  ...(day === undefined ? [] : [day]),
  ...(rows.kind === 'lines'
    ? rows.lines.flatMap((line) =>
        line.kind === 'sorted' ? line.when.map((one) => one.columnId) : [],
      )
    : []),
];

export async function runSourceReport(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): Promise<
  | Omit<SourceReportPage, 'resultDigest'>
  | { readonly kind: 'narrow' | 'days' | 'hidden' }
> {
  const { source, stood } = report;
  const asked = sourceReportAsk(report, parameters);
  if (!asked) return { kind: 'days' };
  // The reader may look within other days than the company wrote down.
  const choices: SourceReportChoices =
    asked.days === null
      ? report.choices
      : {
          ...report.choices,
          keep: report.choices.keep.map((one) =>
            one.kind === 'withinDays' ? { ...one, days: asked.days! } : one,
          ),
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
  const answer = await withReportReadSnapshot(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const budget = async () => {
        await client.query(
          "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
          [String(Math.max(1, Math.floor(remaining())))],
        );
      };
      await budget();
      const storage = await run.storage(client);
      const horizon = await companyAccountHorizon(client, company);
      const today = horizon.businessDate;
      const times: SourcePeriod[] = [];
      if (hasPeriod(source, choices)) {
        const through = asked.through ?? today;
        const from = asked.from ?? `${through.slice(0, 7)}-01`;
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
      return withModuleRuntimeRole(client, async () => {
        const at = (
          of: ProvidedSource,
          time: Partial<Pick<EngineReadAt, 'day' | 'period'>>,
        ): EngineReadAt => ({
          client,
          view,
          storage,
          company,
          today,
          declared: of,
          calendar: { zone: horizon.zone, boundary: horizon.boundary },
          own: new Map(),
          remaining,
          ...time,
        });
        const relationOf = (
          of: ProvidedSource,
          partIds: readonly string[],
          time: Partial<Pick<EngineReadAt, 'day' | 'period'>>,
        ): Promise<EngineRelation> => {
          const reader = engineSourceReader(of.provider);
          if (!reader.source) throw new Error(`${of.sourceId} has no reader`);
          return reader.source(at(of, time), of.sourceId, partIds);
        };
        const sorted = async (
          time: SourcePeriod | undefined,
        ): Promise<SourceSorted | 'narrow' | 'hidden'> => {
          const relation = await relationOf(source, mine.partIds, {
            ...(time &&
              source.speaksOf === 'period' && {
                period: { from: time.from, to: time.through },
              }),
            ...(time && source.speaksOf === 'day' && { day: time.through }),
          });
          await budget();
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
              })) ?? 'narrow'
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
          return relation.kind === 'tooMany' ? 'narrow' : 'hidden';
        };
        const level = async (
          day: string,
        ): Promise<SortedLevel[] | 'narrow' | 'hidden'> => {
          const relation = await relationOf(stood!, theirs!.partIds, { day });
          await budget();
          const on = { source: stood!, choices, today };
          if (relation.kind === 'statement')
            return (
              (await sortLevelStatement(client, {
                ...on,
                relation,
                kept: theirs!.kept,
                hidden: new Set(),
                most,
              })) ?? 'narrow'
            );
          if (relation.kind === 'rows')
            return sortSourceLevels({
              ...on,
              rows: relation.rows.map(({ values }) => values),
            });
          return relation.kind === 'tooMany' ? 'narrow' : 'hidden';
        };
        const readings: SourceReading[] = [];
        for (const time of times.length ? times : [undefined]) {
          const lines = await sorted(time);
          if (typeof lines === 'string') return { kind: lines } as const;
          if (!stood || !time || hidden.size) {
            readings.push({ sorted: lines });
            continue;
          }
          const opening = await level(addSourceDays(time.from, -1));
          const closing = await level(time.through);
          if (typeof opening === 'string') return { kind: opening } as const;
          if (typeof closing === 'string') return { kind: closing } as const;
          readings.push({ sorted: lines, opening, closing });
        }
        const said =
          (await engineSourceReader(source.provider).says?.(
            at(source, {}),
            source.sourceId,
          )) ?? [];
        return { kind: 'read', readings, times, today, said } as const;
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
  });
  const rows = parts.reduce(
    (all, part) => all + part.rows.length + (part.balances?.[0]?.length ?? 0),
    0,
  );
  if (rows > run.groups) return { kind: 'narrow' };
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
