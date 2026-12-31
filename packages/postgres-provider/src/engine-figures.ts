/**
 * SMART-LIST-1: figures of the catalogue beside the records of a List. Each is
 * one more joined relation of the List's own statement, so that a condition, an
 * order, a sum and the count of a tab go by the very value the page shows, and
 * the page is cut after them. The gateway has asked the rights; which engine
 * answers is known by its declaration alone.
 */
import type { PoolClient } from 'pg';

import type { EngineColumnDeclaration } from '../../canonical-model/src/engine-sources.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import type {
  AuthorizedSharedListRequest,
  SharedListTotal,
} from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { companyDays, type ConditionColumn } from './condition-sql.js';
import {
  columnText,
  conditionKind,
  engineRelationSql,
} from './engine-relation-sql.js';
import { personOf, SourceListRefusal } from './engine-read-common.js';
import {
  engineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';

type Bind = (value: unknown) => string;

export interface EngineFigurePlan {
  /** The joins, for rows whose own ID is `recordId`. */
  readonly from: (recordId: string, bind: Bind) => string;
  /** One value: its SQL, once the joins are in the statement. */
  readonly value: (
    valueId: string,
  ) => (ConditionColumn & { readonly unit: string | null }) | undefined;
  /** What a row of the page is given, by column alias and by value ID. */
  readonly selected: readonly {
    readonly as: string;
    readonly valueId: string;
    readonly sql: string;
  }[];
}

export async function engineFigurePlan(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  list: AuthorizedSharedListRequest,
  now: () => number = () => performance.now(),
): Promise<EngineFigurePlan | null> {
  const asked = (list.engine?.figures ?? []).filter(
    ({ figure }) => figure.known === 'every',
  );
  if (!list.engine || asked.length === 0) return null;
  const end = now() + REPORT_READER_POLICY.deadlineMs;
  const at: Omit<EngineReadAt, 'own' | 'hidden'> = {
    client,
    view,
    storage,
    companies: await companyDays(
      client,
      [list.engine.company],
      list.query.asOf ?? null,
    ),
    person: await personOf(client),
    remaining: () => Math.max(1, Math.floor(end - now())),
  };
  const read: {
    readonly as: string;
    readonly relation: Exclude<
      EngineRelation,
      { readonly kind: 'tooMany' | 'refused' }
    >;
    readonly columns: readonly EngineColumnDeclaration[];
  }[] = [];
  for (const [index, { figure, own, hidden }] of asked.entries()) {
    const relation = await engineSourceReader(figure.provider).figure!(
      { ...at, own, hidden },
      figure.figureId,
    );
    if (
      relation.kind === 'tooMany' ||
      (relation.kind === 'rows' && relation.rows.length > figure.limits.rows)
    )
      throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
    // Never an empty figure, which would say that there is none.
    if (relation.kind === 'refused')
      throw relation.why === undefined
        ? new SourceListRefusal('SOURCE_LIST_CHANGED')
        : new SourceListRefusal('SOURCE_LIST_REFUSED', relation.why);
    read.push({
      as: `nsm_engine_${String(index)}`,
      relation,
      columns: [
        {
          columnId: figure.figureId,
          label: figure.label,
          value: figure.value,
        },
        ...(figure.beside ?? []),
      ],
    });
  }
  // The names of the columns do not depend on where their values are bound.
  const named = read.map(({ as, relation, columns }) => {
    const { columnName } = engineRelationSql(relation, columns, () => '');
    return columns.map((column) => ({
      column,
      sql: `${as}.${columnName(column.columnId)}`,
    }));
  });
  const all = named.flat();
  const sqlOf = (columnId: string) =>
    all.find(({ column }) => column.columnId === columnId)?.sql;
  const unitOf = ({ value }: EngineColumnDeclaration): string | null => {
    const unit =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity' || value.kind === 'count'
          ? value.unit
          : undefined;
    return typeof unit === 'object'
      ? (sqlOf(unit.columnId) ?? null)
      : unit === undefined
        ? null
        : `'${unit.replaceAll("'", "''")}'::text`;
  };
  return {
    from: (recordId, bind) =>
      read
        .map(
          ({ as, relation, columns }) =>
            `LEFT JOIN (${engineRelationSql(relation, columns, bind).text}) AS ${as} ON ${as}.row_id = ${recordId}::text`,
        )
        .join('\n'),
    value: (valueId) => {
      const found = all.find(({ column }) => column.columnId === valueId);
      return found
        ? {
            sql: found.sql,
            as: conditionKind(found.column),
            unit: unitOf(found.column),
          }
        : undefined;
    },
    selected: all.map(({ column, sql }, index) => ({
      as: `nsm_engine_value_${String(index)}`,
      valueId: column.columnId,
      sql: columnText(sql, column),
    })),
  };
}

/** The sums under a list, each currency or unit on its own, over exactly the
 * rows the list counts. */
export async function engineTotals(
  client: PoolClient,
  plan: EngineFigurePlan | null,
  totals: readonly string[] | undefined,
  statement: {
    /** What stands ahead of it, with its `WITH`; empty where nothing does. */
    readonly ahead: string;
    readonly from: string;
    readonly where: string;
    readonly values: readonly unknown[];
  },
): Promise<readonly SharedListTotal[] | undefined> {
  if (!totals) return undefined;
  const found: SharedListTotal[] = [];
  for (const fieldId of totals) {
    const { sql, unit } = plan!.value(fieldId)!;
    const { rows } = await client.query<{ in: string | null; value: string }>(
      `${statement.ahead}SELECT ${unit ?? 'NULL::text'} AS "in", trim_scale(sum(${sql}))::text AS value
         ${statement.from} WHERE ${statement.where} AND ${sql} IS NOT NULL GROUP BY 1 ORDER BY 1`,
      [...statement.values],
    );
    found.push({ fieldId, sums: rows });
  }
  return found;
}
