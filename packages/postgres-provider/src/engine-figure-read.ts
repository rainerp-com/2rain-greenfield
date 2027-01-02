/**
 * RECORD-PARTS-1: the figures engines declare, of ONE record, for the part of
 * its page that shows them. Like the list over a source it names no engine: it
 * takes the declarations out of the release, asks the person's rights to all
 * they rest on, and lets each provider's reader answer, all in one read-only
 * snapshot. One that is known for shown records only is asked for this record
 * after it, by itself.
 */
import type { Pool } from 'pg';

import type {
  EngineColumnDeclaration,
  ProvidedFigure,
} from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import { isAway } from '../../runtime/src/part-reads.js';
import { restsAsker, type RestsAsker } from '../../runtime/src/engine-rests.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { companyDays } from './condition-sql.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { columnText, engineRelationSql } from './engine-relation-sql.js';
import { personOf } from './engine-read-common.js';
import {
  engineSourceReader,
  shownFigureValues,
  type EngineReadAt,
  type EngineRow,
} from './engine-source-reads.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withoutReadSnapshot } from './request-context.js';

export interface FigureOfRecord {
  readonly figure: ProvidedFigure;
  /** `withheld`: a right is missing. `unread`: it could not be read now. */
  readonly state?: 'withheld' | 'unread';
  /** By the figure's ID, and by those of the values beside it. */
  readonly values: EngineRow;
}
export type FiguresOfRecord = (
  view: RequestRuntimeView,
  asked: {
    readonly company: string;
    readonly recordId: string;
    /** Asked by a figure known for shown records only; without it that one is
     * unread. A workflow, which is offered none of them, leaves it out. */
    readonly revision?: number;
    readonly figureIds: readonly string[];
  },
) => Promise<readonly FigureOfRecord[]>;

export function figuresOfRecord(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
  readonly mayDo?: RestsAsker['mayDo'];
}): FiguresOfRecord {
  const { pool, queryGateway: gateway, mayDo } = options;
  return async (view, { company, recordId, revision, figureIds }) => {
    const figures = (view.engines?.figures ?? []).filter(
      ({ figureId }) =>
        figureIds.includes(figureId) &&
        !isAway(view, 'reads', figureId, [company]),
    );
    if (!figures.length) return [];
    const ask = restsAsker(
      { gateway, policy: await options.policy(view), ...(mayDo && { mayDo }) },
      view,
      company,
    );
    const allowed: {
      readonly figure: ProvidedFigure;
      readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
      readonly hidden: ReadonlySet<string>;
    }[] = [];
    const unasked = new Set<ProvidedFigure>();
    for (const figure of figures) {
      const may = await ask(figure.rests);
      // Its currency or unit goes with it: an amount without one is half told.
      let whole = true;
      for (const { rests } of figure.beside ?? [])
        if (rests && !(await ask(rests))) whole = false;
      // RECORD-TREE-5: known for all records, and its engine judges who may
      // have it: asked before anything is read, as for a list.
      // One that cannot answer now leaves this figure unread, not the others.
      if (may && whole && figure.judged && figure.known === 'every')
        whole = await withoutReadSnapshot(async () =>
          Boolean(
            await engineSourceReader(figure.provider).mayFigure?.(
              { view, company, pool, queryGateway: gateway },
              figure.figureId,
            ),
          ),
        ).catch(() => {
          unasked.add(figure);
          return true;
        });
      if (may && whole) allowed.push({ figure, ...may });
    }
    const every = allowed.filter(
      ({ figure }) => figure.known !== 'shown' && !unasked.has(figure),
    );
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => Math.max(1, Math.floor(end - performance.now()));
    const storage = every.length
      ? await options.storage(view.release.releaseId)
      : null;
    const told = new Map<string, EngineRow>();
    if (storage)
      // The page may hold a connection of its own: it is given back first.
      await withoutReadSnapshot(() =>
        withReportReadSnapshot(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client, held) => {
            if (
              currentPolicyVersionOf(held.policyVersion) !==
              view.entryPolicyVersion
            )
              return;
            await client.query(
              "SELECT set_config('statement_timeout',$1,true)",
              [String(Math.min(REPORT_READER_POLICY.statementMs, remaining()))],
            );
            await withModuleRuntimeRole(client, async () => {
              const companies = await companyDays(client, [company]);
              const person = await personOf(client);
              for (const { figure, own, hidden } of every) {
                const at: EngineReadAt = {
                  client,
                  view,
                  storage,
                  companies,
                  person,
                  own,
                  hidden,
                  remaining,
                };
                const relation = await engineSourceReader(figure.provider)
                  .figure!(at, figure.figureId, [recordId]);
                // Told as not read, never as none.
                if (relation.kind === 'tooMany' || relation.kind === 'refused')
                  continue;
                const columns: readonly EngineColumnDeclaration[] = [
                  {
                    columnId: figure.figureId,
                    label: figure.label,
                    value: figure.value,
                  },
                  ...(figure.beside ?? []),
                ];
                const values: unknown[] = [];
                const { text, columnName } = engineRelationSql(
                  relation,
                  columns,
                  (value) => `$${String(values.push(value))}`,
                );
                const { rows } = await client.query<EngineRow>(
                  `SELECT ${columns.map((column) => `${columnText(`r.${columnName(column.columnId)}`, column)} AS ${columnName(column.columnId)}`).join(', ')} FROM (${text}) r WHERE r.row_id = $${String(values.push(recordId))}`,
                  values,
                );
                told.set(
                  figure.figureId,
                  Object.fromEntries(
                    columns.map(({ columnId }) => [
                      columnId,
                      rows[0]?.[columnName(columnId)] ?? null,
                    ]),
                  ),
                );
              }
            });
          },
        ),
      ).catch(() => told.clear());
    const at = { view, company, pool, queryGateway: gateway };
    const notTheirs = new Set<string>();
    for (const { figure } of allowed)
      if (figure.known === 'shown')
        await withoutReadSnapshot(async () => {
          if (revision === undefined) throw new Error('No revision to read');
          const reader = engineSourceReader(figure.provider);
          if (figure.judged && !(await reader.mayFigure?.(at, figure.figureId)))
            return notTheirs.add(figure.figureId);
          const found = await shownFigureValues(at, figure, [
            { recordId, revision },
          ]);
          return told.set(figure.figureId, found.get(recordId) ?? {});
        }).catch(() => undefined);
    return figures.map((figure) => {
      const values = told.get(figure.figureId);
      return values
        ? { figure, values }
        : {
            figure,
            values: {},
            state: allowed.some(
              (one) => one.figure === figure && !notTheirs.has(figure.figureId),
            )
              ? ('unread' as const)
              : ('withheld' as const),
          };
    });
  };
}
