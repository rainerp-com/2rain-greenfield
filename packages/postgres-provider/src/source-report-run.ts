/**
 * BOOKS-REPORT-1: runs a report over what an engine lists. Every row, the start
 * and the end come out of one read-only snapshot; the engine's own read decides
 * who sees anything. More rows than the limit is a refusal, never a part.
 */
import type { Pool } from 'pg';

import {
  comparedPeriod,
  readSourceReport,
  type SourcePeriod,
  type SourceReading,
  type SourceReportPart,
} from '../../canonical-model/src/source-report-read.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import {
  MOST_SOURCE_ROWS,
  sourceReportAsk,
  type SourceReport,
  type SourceReportPage,
} from '../../runtime/src/source-report.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  sourceReadOf,
  type SourceAsk,
  type SourceContext,
} from './report-source-reads.js';

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

/** The columns a report uses, so that a source reads no more names than that. */
function columnsUsed({ keep, rows, figures, balance }: SourceReportChoices) {
  return new Set([
    ...keep.map((one) => one.columnId),
    ...figures.map((one) => one.columnId),
    ...(balance?.by ?? []),
    ...(rows.kind === 'by'
      ? rows.columns.map((one) => one.columnId)
      : [
          ...rows.lines.flatMap((line) =>
            line.kind === 'sorted' ? line.when.map((one) => one.columnId) : [],
          ),
          ...(rows.restBy ? [rows.restBy] : []),
        ]),
  ]);
}

export interface SourceRun {
  readonly pool: Pool;
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly queries: SourceContext['queries'];
  readonly remaining: () => number;
  /** Rows of one page and of one read. */
  readonly groups: number;
}

/** Whether the engine shows this person anything of the source here. */
export async function sourceReadable(
  run: SourceRun,
  { source }: SourceReport,
): Promise<boolean> {
  const read = sourceReadOf(source.sourceId);
  const { pool, view, company, queries } = run;
  return (
    read !== undefined &&
    (await read.days({
      pool,
      view,
      company,
      queries,
      source,
      most: MOST_SOURCE_ROWS,
    })) !== null
  );
}

export async function runSourceReport(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): Promise<
  | Omit<SourceReportPage, 'resultDigest'>
  | { readonly kind: 'narrow' | 'days' | 'hidden' | 'unavailable' }
> {
  const { choices, source, stood } = report;
  const asked = sourceReportAsk(report, parameters);
  if (!asked) return { kind: 'days' };
  const read = sourceReadOf(source.sourceId);
  const level = stood && sourceReadOf(stood.sourceId);
  if (!read || (stood && !level)) return { kind: 'unavailable' };
  const { pool, view, company, queries, remaining } = run;
  const context: SourceContext = {
    pool,
    view,
    company,
    queries,
    source,
    most: MOST_SOURCE_ROWS,
  };
  const answer = await withReportReadSnapshot(
    pool,
    trustedContextForRequestRuntimeView(view),
    async () => {
      const days = await read.days(context);
      if (!days) return { kind: 'hidden' } as const;
      const periods: SourcePeriod[] = [];
      if (source.dayColumnId) {
        const through = asked.through ?? days.today;
        const from = asked.from ?? `${through.slice(0, 7)}-01`;
        if (from > through) return { kind: 'days' } as const;
        const first = { from, through };
        periods.push(first);
        if (choices.compare)
          periods.push(comparedPeriod(first, choices.compare));
      }
      const wanted = columnsUsed(choices);
      // Only the bundles that hold a row that counts can matter here.
      const held =
        choices.rows.kind === 'lines' && choices.rows.against
          ? choices.keep.find((one) => one.kind === 'oneOf')
          : undefined;
      const readings: SourceReading[] = [];
      for (const period of periods.length ? periods : [undefined]) {
        remaining();
        const ask: SourceAsk = {
          wanted,
          ...(period && { from: period.from, through: period.through }),
          ...(held?.kind === 'oneOf' && {
            touching: { columnId: held.columnId, values: held.values },
          }),
        };
        const rows = await read.read(context, ask);
        if (rows.kind !== 'rows') return rows;
        if (!level || !period) {
          readings.push({ rows: rows.rows });
          continue;
        }
        const at = { ...context, source: stood! };
        const opening = await level.read(at, {
          wanted,
          at: dayBefore(period.from),
        });
        const closing = await level.read(at, { wanted, at: period.through });
        if (opening.kind !== 'rows') return opening;
        if (closing.kind !== 'rows') return closing;
        readings.push({
          rows: rows.rows,
          opening: opening.rows,
          closing: closing.rows,
        });
      }
      return { kind: 'read', days, periods, readings } as const;
    },
  );
  remaining();
  if (answer.kind !== 'read') return answer;
  const shown: SourceReportChoices =
    asked.days === null
      ? choices
      : {
          ...choices,
          keep: choices.keep.map((one) =>
            one.kind === 'withinDays' ? { ...one, days: asked.days! } : one,
          ),
        };
  const parts: SourceReportPart[] = readSourceReport({
    source,
    choices: shown,
    today: answer.days.today,
    readings: answer.readings,
  });
  const rows = parts.reduce(
    (all, part) => all + part.rows.length + (part.balances?.[0]?.length ?? 0),
    0,
  );
  if (rows > run.groups) return { kind: 'narrow' };
  return {
    kind: 'source',
    parts,
    periods: answer.periods,
    days: asked.days,
    today: answer.days.today,
    said: answer.days.said,
  };
}
