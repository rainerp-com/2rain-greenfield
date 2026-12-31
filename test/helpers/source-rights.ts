/**
 * BATCH-283-NOTES 54: one general test instead of one hole at a time. For every
 * source of the catalogue and every column of it, a person who may read
 * everything runs a report; then each right to a list is taken away in turn and
 * the same report runs again. Either the figures are the same, or the column
 * reads "Not shown to you" with its figures whole, or the report is refused in
 * words, or it says that a part is missing. Never another figure without a word.
 * It knows no engine: a new source is in it by itself.
 */
import assert from 'node:assert/strict';
import pg, { type Pool } from 'pg';

import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  engineSourceIndex,
  NOT_ALL_COUNTED,
  type EngineColumnDeclaration,
  type ProvidedSource,
} from '../../packages/canonical-model/src/engine-sources.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { recordColumnPath } from '../../packages/canonical-model/src/record-sources.js';
import {
  isFigureColumn,
  ROWS_COLUMN,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import type { SourceReportRow } from '../../packages/canonical-model/src/source-report-read.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { createWorkflowAnswers } from '../../packages/postgres-provider/src/workflow-answers.js';
import { runSourceReport } from '../../packages/postgres-provider/src/source-report-run.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NOT_SHOWN = 'Not shown to you';
type Row = Record<string, unknown>;
const AT_ONCE = 6;

const figuresOf = ({ columns }: ProvidedSource) => [
  ROWS_COLUMN,
  ...columns
    // Worked out for one page only: no report may name it.
    .filter((c) => c.adds && c.known !== 'shown')
    .slice(0, 5)
    .map((c) => c.columnId),
];
const byOne = (
  source: ProvidedSource,
  { columnId }: EngineColumnDeclaration,
): SourceReportChoices => ({
  sourceId: source.sourceId,
  // CASH-BASIS-1: what a source asks of every report, answered one way.
  ...(source.chooses && {
    chosen: source.chooses.map(({ choiceId, options }) => ({
      choiceId,
      optionId: options[0]!.optionId,
    })),
  }),
  rows: { kind: 'by', columns: [{ columnId }] },
  figures: figuresOf(source).map((id) => ({
    columnId: id,
    label: id,
    show: 'net',
  })),
  total: 'Total',
  csv: false,
});

interface Answer {
  readonly kept: boolean;
  readonly told: Told;
}
type Told =
  | { readonly refused: string }
  | {
      readonly rows: readonly SourceReportRow[];
      readonly said: readonly string[];
    };
/** A cell in one word; `null`: it is kept from the person, and says so. */
const cellsOf = (row: SourceReportRow) =>
  row.cells
    .flat()
    .map((cell) =>
      cell.hidden
        ? null
        : JSON.stringify([
            cell.unknown,
            cell.amounts
              .map(({ value, per }) => `${value} ${String(per)}`)
              .toSorted(),
          ]),
    );
const total = (rows: readonly SourceReportRow[]) =>
  rows.find(({ kind }) => kind === 'total');

/** Null, or what is told wrongly once a right is gone. */
export function wronglyTold(
  whole: Told,
  now: Told,
  kept: boolean,
): string | null {
  if ('refused' in now || 'refused' in whole) return null;
  if (now.said.includes(NOT_ALL_COUNTED)) return null;
  const same = (
    a: SourceReportRow | undefined,
    b: SourceReportRow | undefined,
  ) => {
    const [was, is] = [a, b].map((row) => (row ? cellsOf(row) : []));
    return (
      was!.length === is!.length &&
      is!.every((cell, i) => cell === null || cell === was![i])
    );
  };
  if (!same(total(whole.rows), total(now.rows)))
    return 'the whole is another figure';
  const groups = now.rows.filter(({ kind }) => kind !== 'total');
  if (kept)
    return groups.every((row) => row.keys[0] === NOT_SHOWN)
      ? null
      : 'a column that is kept is told';
  const before = whole.rows.filter(({ kind }) => kind !== 'total');
  if (groups.length !== before.length) return 'other rows than before';
  for (const row of groups) {
    const was = before.find(({ keys }) => keys[0] === row.keys[0]);
    if (!was) return `a row “${String(row.keys[0])}” that was not there`;
    if (!same(was, row)) return `“${String(row.keys[0])}” is another figure`;
  }
  return null;
}

export async function everyColumnToldTruly({
  runtime,
  pool,
  authored,
  company,
}: {
  readonly runtime: ComposedApplicationRuntime;
  readonly pool: Pool;
  readonly authored: Row;
  readonly company: string;
}) {
  const definition = normalizeApplicationPackage(
    structuredClone(authored) as never,
  );
  const sources = engineSourceIndex(definition);
  const { tenantId } = runtime.identity;
  // The reports read as the application does, never as the owner of the tables.
  const { host, port, database } = pool.options;
  const read = new pg.Pool({
    ...(host && { host }),
    ...(port && { port }),
    ...(database && { database }),
    user: 'north_star_runtime',
    max: AT_ONCE,
  });
  // What waits for a person is read through the answers of a server, which are
  // found by its pool; these reports have a pool of their own.
  createWorkflowAnswers({
    pool: read,
    operations: runtime.operationGateway,
    mediation: runtime.operationMediation,
    queries: runtime.queryGateway,
    readStep: () => Promise.resolve(null),
    mayReadEngine: () => Promise.resolve(true),
    mayReadThen: () => Promise.resolve(true),
  });
  try {
    return await everyColumn();
  } finally {
    await read.end();
  }
  async function everyColumn() {
    const told = (
      source: ProvidedSource,
      column: EngineColumnDeclaration,
    ): Promise<Answer> =>
      runtime.entry.run(MANAGER, async (view) => {
        const queries = runtime.queryGateway;
        const ask = queries.askRests(view as never, company);
        const kept = column.rests ? !(await ask(column.rests)) : false;
        const answer = await runSourceReport(
          {
            pool: read,
            view,
            company,
            storage: () => storageOf(read, view),
            ask,
            askIn: () => ask,
            queries,
            remaining: () => 60_000,
            groups: 100_000,
          },
          { choices: byOne(source, column), source },
          source.speaksOf === 'now'
            ? {}
            : { from: '2000-01-01', through: '2100-01-01' },
        );
        return {
          kept,
          told: (answer.kind === 'source'
            ? { rows: answer.parts.flatMap((p) => p.rows), said: answer.said }
            : { refused: answer.kind }) as Told,
        };
      });

    // What a person who may read everything is told.
    const wholes: {
      readonly source: ProvidedSource;
      readonly column: EngineColumnDeclaration;
      readonly told: Told;
    }[] = [];
    for (const { sourceId } of sources.names) {
      const source = sources.of(sourceId);
      if (!source) continue;
      // A list of the company is read by one reader for all: of the fields it
      // reaches by one way of links, one stands for the others.
      const ways = new Set<string>();
      const asked = source.columns.filter((c) => {
        if (isFigureColumn(c)) return false;
        // Worked out for one page only: no report may name it.
        if (c.known === 'shown') return false;
        if (!sources.ofCompany(sourceId)) return true;
        const way = recordColumnPath(c.columnId).via.join(' ');
        return !ways.has(way) && Boolean(ways.add(way));
      });
      for (const column of asked) {
        const first: Answer = await told(source, column).catch(
          (error: unknown) => {
            throw new Error(
              `${sourceId} by ${column.columnId}: ${String(error)}`,
            );
          },
        );
        assert.equal(
          first.kept,
          false,
          `${column.columnId} is kept from a manager`,
        );
        if (!('refused' in first.told) && first.told.rows.length)
          wholes.push({ source, column, told: first.told });
      }
    }
    const lists = new Set(
      ((definition as unknown as { queries: Row[] }).queries ?? [])
        .filter((q) => ['list', 'get'].includes(String(q.queryType)))
        .map((q) => String((q.permission as Row | undefined)?.targetId)),
    );
    const epoch = () =>
      pool.query(
        'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
        [tenantId],
      );
    const wrong: string[] = [];
    let taken = 0;
    for (const permission of lists) {
      const { rows } = await pool.query<{ at: string }>(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL RETURNING revoked_at::text AS at`,
        [tenantId, permission],
      );
      if (!rows.length) continue;
      await epoch();
      taken += 1;
      const left = [...wholes];
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          for (;;) {
            const one = left.pop();
            if (!one) return;
            const { source, column, told: whole } = one;
            const now = await told(source, column);
            const found = wronglyTold(whole, now.told, now.kept);
            if (found)
              wrong.push(
                `${source.sourceId} by ${column.columnId} without ${permission}: ${found}`,
              );
          }
        }),
      );
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
        WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at::text=ANY($3)`,
        [tenantId, permission, rows.map(({ at }) => at)],
      );
      await epoch();
    }
    return {
      wrong: wrong.toSorted(),
      taken,
      /** The columns that had rows, by source. */
      seen: new Map(
        wholes.map(({ source }) => [
          source.sourceId,
          wholes
            .filter((one) => one.source === source)
            .map(({ column }) => column.columnId),
        ]),
      ),
    };
  }
}
