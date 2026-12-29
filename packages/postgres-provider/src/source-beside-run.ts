/**
 * REPORT-TWO-1: runs a report with two sides. Each side is asked and read
 * exactly as a report on it alone (`source-report-run.ts`): its parts, its
 * columns, its own records. Then one statement in one snapshot adds both up. A
 * part of a side is never set against the other as if it were the whole.
 */
import type { PoolClient } from 'pg';

import {
  besideSide,
  type SourceBeside,
} from '../../canonical-model/src/source-beside.js';
import {
  composeBeside,
  hiddenFigure,
  type BesideInput,
  type Side,
} from '../../canonical-model/src/source-beside-read.js';
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import {
  asksTime,
  hasPeriod,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import type { SourcePeriod } from '../../canonical-model/src/source-report-read.js';
import {
  opensBy,
  usedSourceColumns,
  type SourceReport,
} from '../../canonical-model/src/source-report-body.js';
import { withDays } from '../../canonical-model/src/source-condition.js';
import {
  OPENED_ROWS,
  sourceReportAsk,
  type SourceReportPage,
} from '../../runtime/src/source-report.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { personOf } from './engine-read-common.js';
import {
  engineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withoutReadSnapshot } from './request-context.js';
import {
  besideAnswers,
  besideStatement,
  openedStatement,
  type BesideSql,
} from './source-beside-sql.js';
import {
  firstPeriod,
  NARROW,
  none,
  openCompany,
  seen,
  sortedBy,
  timeOf,
  type None,
  type Seen,
  type SourceRun,
} from './source-report-run.js';
import type { SqlInput } from './source-report-sql.js';

/** Answers a reader may choose among, of one column. */
const MOST_ANSWERS = 500;

interface Half {
  readonly side: Side;
  readonly source: ProvidedSource;
  readonly choices: SourceReportChoices;
  readonly may: Seen;
  /** Figure columns this person may not see. */
  readonly hidden: ReadonlySet<string>;
}

/** One side as this person may have it; null: there is no such report. */
async function halfOf(
  run: SourceRun,
  side: Side,
  source: ProvidedSource,
  choices: SourceReportChoices,
): Promise<Half | null> {
  const may = await seen(run, source);
  const { rows, figures } = choices;
  const decides = [
    ...sortedBy(choices),
    ...(rows.kind === 'by' ? rows.columns.map((c) => c.columnId) : []),
  ];
  // By a name that is kept nothing can meet, and what met would tell it.
  if (!may.partIds.length || decides.some((id) => may.kept.has(id)))
    return null;
  return {
    side,
    source,
    choices,
    may,
    hidden: new Set(
      figures.map((f) => f.columnId).filter((id) => may.kept.has(id)),
    ),
  };
}

export async function runBeside(
  run: SourceRun,
  report: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): Promise<
  Omit<SourceReportPage, 'resultDigest'> | None | { readonly kind: 'days' }
> {
  const { source, theirs } = report;
  const asked = sourceReportAsk(report, parameters);
  if (!asked) return { kind: 'days' };
  const choices: SourceReportChoices =
    asked.days === null || !report.choices.keep
      ? report.choices
      : { ...report.choices, keep: withDays(report.choices.keep, asked.days) };
  const { beside, rows } = choices;
  if (!beside || !theirs || rows.kind !== 'by') return { kind: 'hidden' };
  const ours = await halfOf(run, 'ours', source, choices);
  const other = await halfOf(run, 'theirs', theirs, besideSide(beside));
  if (!ours || !other) return { kind: 'hidden' };
  const halves = [ours, other] as const;

  const { pool, view, company, remaining, queries } = run;
  const context = trustedContextForRequestRuntimeView(view);
  const { storage, now, yearFrom } = await openCompany(run, asked.from);
  if (!now) return { kind: 'hidden' };
  const first = asksTime(report)
    ? firstPeriod(choices, asked, now.day, yearFrom)
    : null;
  if (first && first.period.from < '0001-01-01') return { kind: 'days' };
  const period: SourcePeriod | undefined = first?.period;

  // Whoever is kept to their own records of a side has a part of it.
  const partly = new Set<Side>(
    halves
      .filter(
        ({ may }) =>
          may.partly || [...may.own.values()].some((plans) => plans.length > 0),
      )
      .map(({ side }) => side),
  );
  const answers = Object.fromEntries([...asked.also].map((id) => [id, 'yes']));
  const told = ({ source: of, choices: chosen, may, hidden }: Half) => {
    const used = usedSourceColumns(of, chosen);
    const names = opensBy(of);
    return {
      view,
      answers,
      own: may.own,
      hidden: may.names,
      // What only opens a row is read when rows are opened.
      declared: {
        ...of,
        columns: of.columns.filter(
          ({ columnId }) =>
            !hidden.has(columnId) &&
            (asked.open !== null || used.has(columnId) || !names.has(columnId)),
        ),
      },
      remaining,
      ...timeOf(of, period),
    };
  };
  // An engine's own step first, while nobody holds a connection.
  const ready: (EngineRelation | null)[] = [];
  for (const half of halves) {
    const { prepare } = engineSourceReader(half.source.provider);
    ready.push(
      prepare
        ? await withoutReadSnapshot(async () =>
            prepare({
              ...told(half),
              company,
              pool,
              queryGateway: queries,
              sourceId: half.source.sourceId,
              partIds: half.may.partIds,
            }),
          )
        : null,
    );
  }
  const budget = async (client: PoolClient) => {
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(Math.max(1, Math.floor(remaining())))],
    );
  };
  const kept = new Set(
    halves.flatMap(({ side, choices: { figures }, hidden }) =>
      figures.flatMap(({ columnId }, i) =>
        hidden.has(columnId) ? [hiddenFigure(side, i)] : [],
      ),
    ),
  );
  const answer = await withReportReadSnapshot(pool, context, async (client) => {
    await budget(client);
    const person = await personOf(client);
    return withModuleRuntimeRole(client, async () => {
      const said: string[] = [];
      let workedOut: SourceReportPage['workedOut'];
      const inputs: SqlInput[] = [];
      for (const [i, half] of halves.entries()) {
        const { source: of, choices: chosen, may, hidden, side } = half;
        const reader = engineSourceReader(of.provider);
        if (!ready[i] && !reader.source)
          throw new Error(`${of.sourceId} has no reader`);
        const relation =
          ready[i] ??
          (await reader.source!(
            { client, storage, companies: [now], person, ...told(half) },
            of.sourceId,
            may.partIds,
          ));
        if (relation.kind !== 'statement' && relation.kind !== 'rows')
          return none(relation);
        said.push(...(relation.said ?? []));
        if (relation.kind === 'rows') {
          if (relation.partly || relation.unread || relation.more)
            partly.add(side);
          workedOut ??= relation.workedOut;
        }
        inputs.push({
          source: told(half).declared,
          choices: chosen,
          now,
          relation,
          kept: may.kept,
          hidden,
          most: 0,
          ...(chosen.day !== undefined && { day: chosen.day, period }),
        });
      }
      // By a figure that is kept, or a part of a side, nothing is left out:
      // which rows stand would tell the one, and is not known of the other.
      const asks: SourceBeside['differs'] | null =
        partly.size ||
        kept.has(hiddenFigure('ours', 0)) ||
        kept.has(hiddenFigure('theirs', 0)) ||
        asked.more === 'all' ||
        !beside.differs
          ? null
          : { ...beside.differs, ...(asked.more && { more: asked.more }) };
      const only = new Map(
        rows.columns.flatMap(({ columnId }, i) => {
          const chosen = asked.only.get(columnId);
          return chosen?.length ? [[i, chosen] as const] : [];
        }),
      );
      const input: BesideSql = {
        ours: inputs[0]!,
        theirs: inputs[1]!,
        choices,
        differs: asks,
        only,
        // Each row has a line for every figure, and for every currency of it.
        most: run.groups * 4 * choices.figures.length,
      };
      const { rows: clock } = await client.query<{ made: string }>(
        `SELECT to_char(clock_timestamp() AT TIME ZONE $1,'YYYY-MM-DD HH24:MI') AS made`,
        [now.zone],
      );
      await budget(client);
      const { open } = asked;
      const opened =
        open && !kept.has(hiddenFigure(open.side, open.pair))
          ? await openedStatement(client, input, open, {
              from: open.from,
              most: OPENED_ROWS,
            })
          : null;
      // A figure that is kept has no rows for this person either.
      if (open && !opened) return { kind: 'hidden' } as const;
      const reading = open ? null : await besideStatement(client, input);
      if (!open && !reading) return NARROW;
      const answersOf = [];
      if (reading)
        for (const columnId of rows.ask ?? []) {
          await budget(client);
          answersOf.push({
            columnId,
            answers: await besideAnswers(
              client,
              input,
              rows.columns.findIndex((c) => c.columnId === columnId),
              MOST_ANSWERS,
            ),
          });
        }
      return {
        kind: 'read',
        reading: reading && {
          ...reading,
          ...(answersOf.length && { asks: answersOf }),
        },
        opened,
        differs: asks,
        made: `${clock[0]!.made} (${now.zone})`,
        said,
        workedOut,
      } as const;
    });
  });
  remaining();
  if (answer.kind !== 'read') return answer;
  const { reading, opened } = answer;
  const composed =
    reading &&
    composeBeside({
      choices,
      ours: source,
      theirs,
      reading,
      partly,
      hidden: kept,
    } satisfies BesideInput);
  if (composed && composed.rows.length > run.groups * 4) return NARROW;
  const oneTime =
    period && hasPeriod(source, choices) !== hasPeriod(theirs, beside)
      ? [
          `Only “${hasPeriod(source, choices) ? beside.ours : beside.theirs}” is of these days; “${hasPeriod(source, choices) ? beside.theirs : beside.ours}” is as it is now.`,
        ]
      : [];
  return {
    kind: 'source',
    parts: [],
    ...(composed && {
      beside: {
        ...composed,
        partly: [...partly],
        differs: answer.differs,
      },
    }),
    ...(opened && asked.open && { opened: { ...opened, at: asked.open } }),
    times: period ? [period] : [],
    at: [source, theirs].every((one) => one.speaksOf === 'day')
      ? 'day'
      : 'period',
    days: asked.days,
    today: now.day,
    made: answer.made,
    chosen: asked.only.size > 0,
    said: [
      ...new Set([
        ...(first?.moved ?? []),
        ...answer.said,
        ...oneTime,
        ...[...partly].map(
          (side) =>
            `Not everything of “${beside[side]}” is shown to you, so nothing is worked out between the two: a difference would be wrong.`,
        ),
      ]),
    ],
    ...(answer.workedOut && { workedOut: answer.workedOut }),
  };
}
